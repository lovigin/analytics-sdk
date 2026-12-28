import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rememberCampaign, trackEvent } from '../src/events.js';
import { createLoviginHandler } from '../src/index.js';

const EVENTS = ['cta_click', 'register_open', 'video_play'];
const token = 'cm12345678901234567890.' + 'a'.repeat(43);
const request = (body: unknown) => new Request('https://example.com/api/lovigin', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://example.com', 'x-forwarded-for': '8.8.8.8' }, body: JSON.stringify(body) });

function collect(utmKeys: string[], events: string[] | undefined = EVENTS) {
  const batches: any[] = [];
  const handler = createLoviginHandler({ token, events, exclude: ['/other'] }, (async (url, init) => {
    if (String(url).includes('/v1/config')) return Response.json({ utmKeys });
    batches.push(JSON.parse(String(init?.body)));
    return Response.json({ accepted: 1 });
  }) as typeof fetch);
  return { batches, handler };
}

test('server forwards configured events with only utm_campaign, page and country omitted', async () => {
  const { batches, handler } = collect(['utm_source', 'utm_campaign']);
  for (const event of EVENTS) {
    assert.equal((await handler(request({ event, path: '/secret', utm: { utm_campaign: 'Summer', utm_source: 'google' } }))).status, 204);
  }
  assert.deepEqual(batches.map(batch => batch.rows[0].label), EVENTS);
  for (const batch of batches) {
    const { day, label, ...row } = batch.rows[0];
    assert.deepEqual(row, { event: 'custom', path: '/other', source: 'direct', country: 'ZZ', device: 'unknown', count: 1, utm: { utm_campaign: 'summer' } });
  }
});

test('server rejects unlisted events and drops a disabled campaign', async () => {
  const { batches, handler } = collect([]);
  for (const event of ['page_view', 'user_42', 'checkout_open', '', null, ['cta_click']]) assert.equal((await handler(request({ event, path: '/' }))).status, 400);
  assert.equal(batches.length, 0);
  await handler(request({ event: 'cta_click', utm: { utm_campaign: 'summer' } }));
  assert.equal(batches[0].rows[0].utm, undefined);
});

test('each site has its own list; invalid configured names disable the handler', async () => {
  const other = collect([], ['download_open']);
  assert.equal((await other.handler(request({ event: 'download_open' }))).status, 204);
  assert.equal((await other.handler(request({ event: 'cta_click' }))).status, 400);
  assert.equal((await createLoviginHandler({ token })(request({ event: 'cta_click' }))).status, 400);
  const original = console.error; console.error = () => {};
  try {
    for (const name of ['page_view', 'Bad Name']) assert.equal((await createLoviginHandler({ token, events: [name] })(request({ path: '/' }))).status, 503);
  } finally { console.error = original; }
});

test('browser keeps the campaign in memory, respects opt-out and never throws', () => {
  const sent: any[] = [];
  const page = { search: '' };
  const doc = { cookie: '' };
  const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const originalFetch = globalThis.fetch;
  const originalNavigator = globalThis.navigator;
  define('window', globalThis); define('location', page); define('document', doc); define('navigator', {});
  define('fetch', async (_url: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(); });
  try {
    trackEvent('cta_click');
    rememberCampaign('?utm_campaign=Summer&utm_source=google');
    trackEvent('register_open');
    trackEvent('register_done', { campaign: 'winter' });
    page.search = '?utm_campaign=spring';
    trackEvent('checkout_open');
    trackEvent('Not A Name');
    trackEvent('page_view');
    doc.cookie = 'lovigin_analytics_opt_out=1';
    trackEvent('cta_click');
    doc.cookie = '';
    define('fetch', () => { throw new Error('blocked'); });
    trackEvent('cta_click');
  } finally {
    define('fetch', originalFetch); define('navigator', originalNavigator);
    for (const name of ['window', 'location', 'document']) delete (globalThis as any)[name];
  }
  assert.deepEqual(sent, [
    { event: 'cta_click' },
    { event: 'register_open', utm: { utm_campaign: 'summer' } },
    { event: 'register_done', utm: { utm_campaign: 'winter' } },
    { event: 'checkout_open', utm: { utm_campaign: 'spring' } }
  ]);
});
