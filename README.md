# @lovigin/next

First-party, privacy-minimising page analytics for server-capable Next.js 16 sites. It does not use or change `proxy.ts` or its `config.matcher`.

If upgrading from 0.1, remove the old Lovigin import, `createLoviginAnalytics` setup, and `analytics.proxy(request, event)` call from your existing proxy. Keep your original proxy logic and matcher; the old proxy API is no longer exported.

## Optional UTM aggregation

SDK 0.5.0 supports `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `utm_term`. Each field is disabled by default; enable only the required switches in the project's dashboard settings. No route-handler or layout changes are needed when upgrading from 0.4.x.

The browser first asks your existing same-origin handler for the enabled field names, without sending UTM values. Only enabled, validated values are then submitted with one page view. Your server and the Lovigin API both filter them again. Configuration is cached on your server for up to one minute; the API's current selection remains authoritative. Configuration failures omit UTM but still count the page view. No token is sent to the browser.

UTM is counted separately per UTC day, parameter, and normalized value, not as a visitor profile or multi-touch attribution. Campaign values are not saved in cookies or local storage, and later page views are not attributed to them. The campaign is held in page memory only for the conversion events described below. Reports show groups after at least five tagged page views. Disabling a field stops new aggregation but does not erase existing data; retention and Delete all data also apply to UTM.

Values are lowercased, limited to 96 characters, and restricted to letters, numbers, spaces, dots, hyphens and underscores. Obvious email/URL/numeric-identifier formats and duplicate parameters are discarded. This filtering cannot detect every personal identifier: **never place personal or sensitive data in UTM values**. Click IDs, arbitrary URL parameters, and complete URLs are not collected. Optional campaign measurement is not a blanket guarantee of exemption from consent requirements.

## Web conversion events

SDK 0.6.0 adds aggregate event counters. Each site chooses its own names. List them in your route handler (up to 50; lowercase letters, digits and underscores, starting with a letter, at most 40 characters):

```ts
export const POST = createLoviginHandler({
  token: process.env.LOVIGIN_TOKEN!,
  events: ['cta_click', 'register_open', 'register_done', 'checkout_open'],
});
```

Then call them from client components:

```tsx
import { trackEvent } from '@lovigin/next/client';

<button onClick={() => trackEvent('cta_click')}>Get the web version</button>

// When the sign-up form opens:
trackEvent('register_open');
// After the server confirms that the account was created:
trackEvent('register_done');
// When checkout opens, before any redirect:
trackEvent('checkout_open');
```

`trackEvent` returns immediately, never throws, and respects the opt-out and Global Privacy Control. Names missing from `events` are rejected with status 400. Use static names only, never user IDs or other personal data. Call it from an event handler or a guarded effect: every call counts, including repeated renders and React Strict Mode's double effects in development. Events work inside sections listed in `exclude`, because no page address is sent; only the event name, day, bot flag and campaign reach Lovigin.

`utm_campaign` is attached automatically when that switch is enabled in the project's settings. It comes from the current URL or, after client-side navigation, from the latest tagged URL held in page memory. Nothing is written to cookies or storage, so a full page load (including an OAuth or email-confirmation redirect) clears it. In that case keep `utm_campaign` in the link or pass it yourself: `trackEvent('register_done', { campaign: 'summer-sale' })`. Unlike page views, an event sends the campaign to your own server in the same request, and your server drops it if the switch is off. Campaign groups appear after at least five events of the same type. If you use a custom handler address, pass `{ endpoint }`.

## Installation

```sh
npm install @lovigin/next@^0.6.0
```

Put the complete one-time token from your Lovigin dashboard in your site's **server** environment (not `NEXT_PUBLIC_`):

```dotenv
LOVIGIN_TOKEN=<site-id>.<ingest-key>
```

Create `app/api/lovigin/route.ts` (or `src/app/api/lovigin/route.ts` if you use `src/`):

```ts
import { createLoviginHandler } from '@lovigin/next';

export const POST = createLoviginHandler({
  token: process.env.LOVIGIN_TOKEN!,
  exclude: ['/account/**', '/reset-password', '/verify-email'],
});
```

Add the client component inside `<body>` in your existing root `app/layout.tsx`:

```tsx
import { LoviginAnalytics } from '@lovigin/next/client';

// Inside the existing root layout's <body>:
<LoviginAnalytics />
{children}
```

All rendered pages are counted by default. `exclude` can contain exact pages or whole sections ending in `/**`; the example excludes `/account` and every page below it. Always exclude sections with financial, account, recovery, or other sensitive content. The SDK never needs a list of included pages.

The browser converts the pathname to a route template using Next.js dynamic route parameters, then sends that template and any explicitly enabled, validated UTM categories to `/api/lovigin` on **your own domain**, without credentials or referrer. `/contacts` remains `/contacts`; `/blog/worthy` becomes `/blog/:slug`. If the SDK cannot safely determine a template, it sends `/other` instead of the raw address. Complete query strings, dynamic path values, IP addresses, cookies, and referrers do not reach Lovigin. An initial rendered page and subsequent client-side navigations are counted; prefetches are not. The client does not set tracking identifiers or analytics storage.

Version 0.3 removes the required `routes` list from 0.2. Replace it with site-specific `exclude` entries when upgrading. `exclude` matches the route template, so exclude whole sensitive sections (for example `/account/**`) rather than one dynamic URL.

## Country totals

In your existing `next.config.ts`, add `geoip-country` to `serverExternalPackages`, preserving any existing entries:

```ts
const nextConfig = {
  // Keep your other Next.js settings here.
  serverExternalPackages: ['geoip-country'],
};
export default nextConfig;
```

Rebuild and restart the site after changing this setting. Without it, Next.js bundling can break the database file paths and all views are recorded with country `ZZ`. This setting also lets Next.js include the GeoIP database in standalone deployment output. It works with SDK 0.4.0 too; upgrading to 0.4.1 adds an explicit warning for failed database loading.

The server-side SDK reads Vercel's country header on Vercel, or performs an offline country-only GeoIP lookup using the rightmost IP appended by a reverse proxy such as Nginx. It never calls an external IP lookup API. If the host provides no usable visitor IP, the result is `ZZ` (unknown), not the server's country. Only the two-letter country code reaches Lovigin; the visitor IP is neither sent nor stored by Lovigin. The dashboard displays a country only once it has at least five views in the selected period; smaller groups are folded into unknown. Earlier `ZZ` records cannot be reconstructed as countries because no IPs were retained.

The SDK cannot authenticate arbitrary forwarding headers on every possible host. Keep the Next.js server behind a trusted reverse proxy that appends the connecting IP to `X-Forwarded-For` and do not expose its application port publicly. If a hosting platform does not provide a trustworthy client address, country detection remains unavailable rather than guessing. The offline lookup uses GeoLite2 data distributed by `geoip-country`; keep dependencies current. This product includes GeoLite2 data created by MaxMind, available from [maxmind.com](https://www.maxmind.com).

On a privacy page, explain this limited audience measurement and offer an objection control:

```tsx
import { LoviginOptOut } from '@lovigin/next/client';

<LoviginOptOut />
```

The control stores only a first-party opt-out preference cookie after a visitor clicks it. The client also honors Global Privacy Control when available. This preference is not used to identify visitors. No visitor IP address, user agent, cookies, full URL, or referrer is forwarded to Lovigin. The API receives a day, safe route template, count, optional country code, and optional enabled UTM categories; source and device remain unspecified defaults. The server logs failed delivery, but a failed or invalid analytics configuration does not break website pages. Counts can be lost when delivery fails.

No automatic scrubber can recognize every possible sensitive static path, rewrite, or custom URL scheme. Review your routes and use `exclude` for those sections. The safe `/other` fallback limits exposure but also combines those page counts in the dashboard.

This package does not certify that an entire site is legally banner-free. Review any other analytics, advertising, embeds, cookies, and applicable local rules. This version needs a Next.js server or serverless route handler; `output: 'export'` on a static-only host cannot run it. A site's existing CSP must allow same-origin requests (`connect-src 'self'` normally does).

## Publish to npm

The publishing account must own or have access to the `@lovigin` scope. From this `sdk/` directory:

```sh
npm login
npm whoami
npm test
npm pack --dry-run
npm publish --access public
```

For login use:

```sh
npm login --registry=https://registry.npmjs.org/
npm whoami
npm publish --access public
```

After publishing, verify `npm view @lovigin/next version`. Do not paste npm passwords, one-time codes, or access tokens into this project. A published name and version cannot be reused.
