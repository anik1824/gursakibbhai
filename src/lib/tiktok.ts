/* eslint-disable @typescript-eslint/no-explicit-any */

declare global {
  interface Window {
    ttq?: any;
    TiktokAnalyticsObject?: string;
  }
}

const PIXEL_ID = /^[A-Z0-9]{15,30}$/i;

/**
 * Reads the pixel ID(s) out of whatever the admin pasted: the full TikTok base code or just the ID.
 * Only the IDs are ever used, so pasted code is never executed on the storefront.
 */
export function parseTiktokPixelIds(input: string): string[] {
  const text = input.trim();
  if (PIXEL_ID.test(text)) return [text.toUpperCase()];
  const ids = [...text.matchAll(/ttq\s*\.\s*load\s*\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1].trim());
  return [...new Set(ids.filter((id) => PIXEL_ID.test(id)))];
}

type QueuedEvent = [name: string, params: object, options?: object];

// Events fired before the site settings have loaded wait here until the pixel is ready
let pending: QueuedEvent[] = [];
let started = false;

/** TikTok's official base code: puts the pixel script in <head>, then sends a page view. */
export function injectTiktok(ids: string[]) {
  if (!ids.length || started) return;
  started = true;

  const w = window;
  w.TiktokAnalyticsObject = 'ttq';
  const ttq: any = (w.ttq = w.ttq || []);
  ttq.methods = [
    'page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group',
    'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent',
  ];
  ttq.setAndDefer = (target: any, method: string) => {
    target[method] = (...args: unknown[]) => {
      target.push([method, ...args]);
    };
  };
  ttq.methods.forEach((m: string) => ttq.setAndDefer(ttq, m));
  ttq.instance = (id: string) => {
    const inst = ttq._i[id] || [];
    ttq.methods.forEach((m: string) => ttq.setAndDefer(inst, m));
    return inst;
  };
  ttq.load = (id: string, options?: object) => {
    const url = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    ttq._i = ttq._i || {};
    ttq._i[id] = [];
    ttq._i[id]._u = url;
    ttq._t = ttq._t || {};
    ttq._t[id] = Date.now();
    ttq._o = ttq._o || {};
    ttq._o[id] = options || {};
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.async = true;
    script.src = `${url}?sdkid=${encodeURIComponent(id)}&lib=ttq`;
    document.head.appendChild(script);
  };

  ids.forEach((id) => ttq.load(id));
  ttq.page();
  pending.forEach((e) => ttq.track(...e));
  pending = [];
}

export function trackTiktok(...event: QueuedEvent) {
  if (started) window.ttq.track(...event);
  else pending.push(event);
}
