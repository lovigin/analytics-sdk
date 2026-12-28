import { optedOut } from './opt-out.js';
import { sanitizeUtm, utmFromSearch } from './utm.js';

/** Static, developer-defined names such as cta_click. page_view is reserved. */
export function isEventName(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(value) && value !== 'page_view';
}

// Lives only in this page's memory: a full page load or closing the tab clears it.
let campaign: string | undefined;

/** Remember the campaign of the latest tagged URL across client-side navigation. */
export function rememberCampaign(search: string): void {
  campaign = utmFromSearch(search, ['utm_campaign']).utm_campaign ?? campaign;
}

/** Count one event listed in the route handler's `events`. Never throws and never delays the page. */
export function trackEvent(event: string, options: { campaign?: string; endpoint?: string } = {}): void {
  try {
    if (typeof window === 'undefined' || !isEventName(event) || optedOut()) return;
    rememberCampaign(location.search);
    const utm = options.campaign === undefined
      ? (campaign ? { utm_campaign: campaign } : {})
      : sanitizeUtm({ utm_campaign: options.campaign }, ['utm_campaign']);
    // One keepalive request, so a click that leaves the page is still counted.
    void fetch(options.endpoint ?? '/api/lovigin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ event, ...(navigator.webdriver ? { automated: true } : {}), ...(Object.keys(utm).length ? { utm } : {}) }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true
    }).catch(() => { /* Analytics never affects the page. */ });
  } catch { /* Analytics never affects the page. */ }
}
