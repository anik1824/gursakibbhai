/// <reference types="node" />
// Vercel Serverless Function: Meta Conversions API (server-side Purchase events + admin test event)
import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const GRAPH = 'https://graph.facebook.com/v27.0';
const DEFAULT_SUPABASE_URL = 'https://aflbrgilchpmwshbmsvv.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFmbGJyZ2lsY2hwbXdzaGJtc3Z2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ1ODUzMDYsImV4cCI6MjExMDE2MTMwNn0.s62plXYWlhzOKb6Qh-SOXBh2D_ec-c1vAqYqftBig7g';
const ORDER_MAX_AGE_MS = 30 * 60 * 1000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { status: (c: number) => Res; json: (b: unknown) => void };

interface OrderRow {
  order_number: string;
  customer_phone: string;
  items: { id: string; quantity: number; price: number }[];
  total: number;
  source: string;
  created_at: string;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const header = (req: Req, name: string) => String(req.headers[name] ?? '');
const text = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);

async function loadConfig(sb: SupabaseClient) {
  const [pub, priv] = await Promise.all([
    sb.from('settings').select('value').eq('key', 'pixel').maybeSingle(),
    sb.from('private_settings').select('value').eq('key', 'pixel').maybeSingle(),
  ]);
  const error = pub.error || priv.error;
  if (error) throw new Error(error.message);
  return {
    pixelId: String(pub.data?.value?.pixel_id ?? '').trim(),
    token: String(priv.data?.value?.access_token ?? '').trim(),
    testCode: String(priv.data?.value?.test_event_code ?? '').trim(),
  };
}

async function sendEvent(cfg: { pixelId: string; token: string; testCode: string }, event: Record<string, unknown>) {
  const r = await fetch(`${GRAPH}/${encodeURIComponent(cfg.pixelId)}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: [event],
      access_token: cfg.token,
      ...(cfg.testCode ? { test_event_code: cfg.testCode } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  const data = (await r.json().catch(() => ({}))) as { error?: { message?: string; error_user_msg?: string } };
  if (!r.ok || data.error) throw new Error(data.error?.error_user_msg || data.error?.message || `Meta error ${r.status}`);
}

export default async function handler(req: Req, res: Res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const url = process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  let body: Record<string, unknown>;
  try {
    body = ((typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) || {}) as Record<string, unknown>;
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }

  const base = {
    event_time: Math.floor(Date.now() / 1000),
    action_source: 'website',
    event_source_url: text(body.url, 1000),
  };
  const browser = {
    client_ip_address: header(req, 'x-forwarded-for').split(',')[0].trim() || undefined,
    client_user_agent: header(req, 'user-agent') || undefined,
    fbp: text(body.fbp, 200),
    fbc: text(body.fbc, 600),
  };

  // Admin only: the caller's own login decides whether the token can be read (RLS)
  if (body.action === 'test') {
    const auth = header(req, 'authorization');
    if (!auth.startsWith('Bearer ') || auth.length < 20) return res.status(401).json({ error: 'লগইন করুন' });
    try {
      const sb = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      const cfg = await loadConfig(sb);
      if (!cfg.pixelId) return res.status(400).json({ error: 'প্রথমে Pixel ID সেভ করুন' });
      if (!cfg.token) return res.status(400).json({ error: 'প্রথমে Access Token সেভ করুন' });
      if (!cfg.testCode) return res.status(400).json({ error: 'প্রথমে Test Event Code সেভ করুন' });
      await sendEvent(cfg, { ...base, event_name: 'PageView', event_id: `test-${Date.now()}`, user_data: browser });
      return res.status(200).json({ ok: true, server_ready: !!serviceKey });
    } catch (e) {
      return res.status(502).json({ error: e instanceof Error ? e.message : 'Unknown error' });
    }
  }

  // Public: amounts and phone come from the saved order, never from the request
  if (body.action === 'purchase') {
    const orderId = String(body.order_id ?? '');
    if (!UUID.test(orderId)) return res.status(400).json({ error: 'Invalid order' });
    if (!serviceKey) return res.status(200).json({ ok: false });
    try {
      const sb = createClient(url, serviceKey, { auth: { persistSession: false } });
      const cfg = await loadConfig(sb);
      if (!cfg.pixelId || !cfg.token) return res.status(200).json({ ok: false });
      const { data, error } = await sb
        .from('orders')
        .select('order_number,customer_phone,items,total,source,created_at')
        .eq('id', orderId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const order = data as OrderRow | null;
      if (!order || order.source !== 'web' || Date.now() - Date.parse(order.created_at) > ORDER_MAX_AGE_MS) {
        return res.status(200).json({ ok: false });
      }
      await sendEvent(cfg, {
        ...base,
        event_name: 'Purchase',
        event_id: order.order_number, // same as the browser pixel's eventID, so Meta counts it once
        user_data: { ...browser, ph: [sha256(`88${order.customer_phone}`)], country: [sha256('bd')] },
        custom_data: {
          currency: 'BDT',
          value: Number(order.total),
          order_id: order.order_number,
          content_type: 'product',
          content_ids: order.items.map((i) => i.id),
          contents: order.items.map((i) => ({ id: i.id, quantity: i.quantity, item_price: Number(i.price) })),
          num_items: order.items.reduce((s, i) => s + i.quantity, 0),
        },
      });
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error('Meta Conversions API:', e instanceof Error ? e.message : e);
      return res.status(200).json({ ok: false });
    }
  }

  return res.status(400).json({ error: 'Unknown action' });
}
