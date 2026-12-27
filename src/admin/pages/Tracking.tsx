import React, { useState } from 'react';
import { Eye, EyeOff, Send } from 'lucide-react';
import { parseTiktokPixelIds } from '../../lib/tiktok';
import { errorMessage } from '../../lib/format';
import { metaRequest } from '../orderTools';
import { useSetting } from '../useSetting';
import { Button, Card, Field, Input, PageTitle, Spinner, Textarea, useToast } from '../ui';

function ConversionsApiCard() {
  const s = useSetting('pixel', { access_token: '', test_event_code: '' }, 'private_settings');
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  if (s.loading) return <Spinner />;

  const save = () => {
    const access_token = s.value.access_token.trim();
    const test_event_code = s.value.test_event_code.trim().toUpperCase();
    if (access_token && !/^[A-Za-z0-9_-]{50,}$/.test(access_token)) {
      toast('error', 'Access Token সঠিক নয়। Events Manager থেকে পুরো টোকেন কপি করে দিন।');
      return false;
    }
    if (test_event_code && !/^TEST[A-Z0-9]+$/.test(test_event_code)) {
      toast('error', 'Test Event Code এভাবে হবে: TEST12345');
      return false;
    }
    s.patch({ access_token, test_event_code });
    return s.save({ access_token, test_event_code });
  };

  const test = async () => {
    setTesting(true);
    try {
      if (await save()) {
        const r = await metaRequest({ action: 'test', url: window.location.origin });
        setServerReady(!!r.server_ready);
        toast('success', 'টেস্ট ইভেন্ট পাঠানো হয়েছে ✓ Events Manager → Test Events এ দেখুন');
      }
    } catch (e) {
      toast('error', errorMessage(e));
    }
    setTesting(false);
  };

  return (
    <Card className="p-5 space-y-4">
      <div>
        <p className="font-semibold text-gray-900">Conversions API (সার্ভার ট্র্যাকিং)</p>
        <p className="text-sm text-gray-600 mt-1">ব্রাউজারে Pixel ব্লক থাকলেও Purchase ইভেন্ট সার্ভার থেকে Meta-তে যাবে। একই অর্ডার দুইবার গোনা হবে না।</p>
      </div>
      <Field label="Access Token" hint="Events Manager → আপনার Pixel → Settings → Conversions API → Generate access token। খালি রাখলে সার্ভার ট্র্যাকিং বন্ধ থাকবে।">
        <Input type={show ? 'text' : 'password'} value={s.value.access_token} onChange={(e) => s.patch({ access_token: e.target.value })} placeholder="EAAB..." autoComplete="new-password" />
      </Field>
      <button type="button" onClick={() => setShow(!show)} className="text-xs text-gray-600 flex items-center gap-1 cursor-pointer">
        {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} {show ? 'লুকান' : 'দেখান'}
      </button>
      <Field label="Test Event Code" hint="Events Manager → Test Events ট্যাব থেকে পাবেন। শুধু পরীক্ষার সময় দিন, পরীক্ষা শেষে খালি করে সেভ করুন।">
        <Input value={s.value.test_event_code} onChange={(e) => s.patch({ test_event_code: e.target.value })} placeholder="TEST12345" autoComplete="off" />
      </Field>
      {s.value.test_event_code.trim() && (
        <p className="text-sm text-amber-700">⚠ Test Event Code সেভ থাকলে আসল অর্ডারের সার্ভার ইভেন্টও টেস্ট হিসেবে যাবে।</p>
      )}
      <div className="flex gap-2 flex-wrap">
        <Button loading={s.saving} onClick={save}>
          সেভ করুন
        </Button>
        <Button variant="secondary" loading={testing} onClick={test}>
          <Send className="w-4 h-4" /> টেস্ট ইভেন্ট পাঠান
        </Button>
      </div>
      {serverReady === false && (
        <p className="text-sm text-red-600">
          টোকেন ঠিক আছে, কিন্তু আসল অর্ডারের Purchase পাঠাতে Vercel → Settings → Environment Variables এ SUPABASE_SERVICE_ROLE_KEY যোগ করে আবার deploy করতে হবে।
        </p>
      )}
      {serverReady && <p className="text-sm text-green-700">✓ সার্ভার ট্র্যাকিং প্রস্তুত</p>}
    </Card>
  );
}

export function PixelPage() {
  const s = useSetting('pixel', { pixel_id: '' });
  const toast = useToast();
  if (s.loading) return <Spinner />;
  const save = () => {
    const id = s.value.pixel_id.trim();
    if (id && !/^\d{5,20}$/.test(id)) return toast('error', 'Pixel ID শুধু সংখ্যা হবে (যেমন 1234567890123456)');
    s.save({ pixel_id: id });
  };
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle title="Facebook Pixel" subtitle="বিজ্ঞাপনের কনভার্শন ট্র্যাক করতে Meta Pixel যুক্ত করুন" />
      <Card className="p-5 space-y-3">
        <Field label="Pixel ID" hint="Meta Events Manager → Data Sources থেকে পাবেন। খালি রাখলে Pixel বন্ধ থাকবে।">
          <Input value={s.value.pixel_id} onChange={(e) => s.patch({ pixel_id: e.target.value })} placeholder="1234567890123456" inputMode="numeric" />
        </Field>
        <Button loading={s.saving} onClick={save}>
          সেভ করুন
        </Button>
      </Card>
      <ConversionsApiCard />
      <Card className="p-5 text-sm text-gray-600 space-y-1">
        <p className="font-semibold text-gray-900">যে ইভেন্টগুলো স্বয়ংক্রিয়ভাবে পাঠানো হয়</p>
        <p>• <b>PageView</b> — সাইট খুললে</p>
        <p>• <b>InitiateCheckout</b> — অর্ডার ফর্মে লেখা শুরু করলে</p>
        <p>• <b>Purchase</b> — অর্ডার সফল হলে (মোট টাকা, BDT ও পণ্যের আইডিসহ)</p>
      </Card>
    </div>
  );
}

export function TiktokPage() {
  const s = useSetting('tiktok', { base_code: '' });
  const toast = useToast();
  if (s.loading) return <Spinner />;
  const code = s.value.base_code.trim();
  const ids = parseTiktokPixelIds(code);
  const save = () => {
    if (code && !ids.length) return toast('error', 'কোডে TikTok Pixel ID পাওয়া যায়নি। TikTok থেকে পুরো Base Code কপি করে দিন।');
    s.save({ base_code: code });
  };
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle title="TikTok Pixel" subtitle="TikTok বিজ্ঞাপনের কনভার্শন ট্র্যাক করতে Base Code যুক্ত করুন" />
      <Card className="p-5 space-y-3">
        <Field label="TikTok Base Code" hint="TikTok Ads Manager → Tools → Events থেকে পুরো কোড কপি করে পেস্ট করুন। শুধু Pixel ID দিলেও হবে। খালি রেখে সেভ করলে Pixel বন্ধ থাকবে।">
          <Textarea
            rows={12}
            spellCheck={false}
            value={s.value.base_code}
            onChange={(e) => s.patch({ base_code: e.target.value })}
            className="font-mono text-xs"
            placeholder={"<!-- TikTok Pixel Code Start -->\n<script>\n...\n  ttq.load('XXXXXXXXXXXXXXXXXXXX');\n  ttq.page();\n...\n</script>\n<!-- TikTok Pixel Code End -->"}
          />
        </Field>
        {code &&
          (ids.length ? (
            <p className="text-sm text-green-700">
              ✓ Pixel ID পাওয়া গেছে: <b className="font-mono break-all">{ids.join(', ')}</b>
            </p>
          ) : (
            <p className="text-sm text-red-600">এই কোডে TikTok Pixel ID পাওয়া যায়নি</p>
          ))}
        <Button loading={s.saving} onClick={save}>
          সেভ করুন
        </Button>
      </Card>
      <Card className="p-5 text-sm text-gray-600 space-y-1">
        <p className="font-semibold text-gray-900">যে ইভেন্টগুলো স্বয়ংক্রিয়ভাবে পাঠানো হয়</p>
        <p>• <b>Page View</b> — সাইট খুললে</p>
        <p>• <b>InitiateCheckout</b> — অর্ডার ফর্মে লেখা শুরু করলে</p>
        <p>• <b>Purchase</b> — অর্ডার সফল হলে (মোট টাকা, BDT ও পণ্যের তথ্যসহ)</p>
        <p className="pt-2">
          কোডের Pixel ID নিয়ে TikTok-এর স্ক্রিপ্ট সাইটের head অংশে বসানো হয়। আলাদা করে ইভেন্ট কোড দিতে হবে না। একই Pixel GTM দিয়েও বসালে ইভেন্ট দুইবার গোনা হতে পারে।
        </p>
      </Card>
    </div>
  );
}

export function GtmPage() {
  const s = useSetting('gtm', { container_id: '' });
  const toast = useToast();
  if (s.loading) return <Spinner />;
  const save = () => {
    const id = s.value.container_id.trim().toUpperCase();
    if (id && !/^GTM-[A-Z0-9]+$/.test(id)) return toast('error', 'Container ID এভাবে হবে: GTM-XXXXXXX');
    s.save({ container_id: id });
  };
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle title="Google Tag Manager" subtitle="Google Analytics, Ads সহ যেকোনো ট্যাগ GTM দিয়ে যুক্ত করুন" />
      <Card className="p-5 space-y-3">
        <Field label="Container ID" hint="খালি রাখলে GTM বন্ধ থাকবে">
          <Input value={s.value.container_id} onChange={(e) => s.patch({ container_id: e.target.value })} placeholder="GTM-XXXXXXX" />
        </Field>
        <Button loading={s.saving} onClick={save}>
          সেভ করুন
        </Button>
      </Card>
      <Card className="p-5 text-sm text-gray-600 space-y-1">
        <p className="font-semibold text-gray-900">dataLayer ইভেন্ট</p>
        <p>• <b>begin_checkout</b> — অর্ডার ফর্মে লেখা শুরু করলে</p>
        <p>• <b>purchase</b> — অর্ডার সফল হলে (transaction_id, value, currency)</p>
      </Card>
    </div>
  );
}
