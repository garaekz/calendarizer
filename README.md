# 📅 Calendarizer

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Build](https://img.shields.io/badge/build-passing-brightgreen.svg)](#)
[![Calendar Support](https://img.shields.io/badge/calendar-Google%20%7C%20Outlook%20%7C%20ICS-blue)](#)
[![Web Component](https://img.shields.io/badge/web--component-native-orange)](https://developer.mozilla.org/en-US/docs/Web/Web_Components)
[![Themes](https://img.shields.io/badge/themes-6%20built--in-purple)](#)
[![Minified Size](https://img.shields.io/bundlephobia/minzip/calendarizer?label=min%20size)](https://bundlephobia.com/package/calendarizer)
[![Made by David Garay](https://img.shields.io/badge/made%20by-David%20Garay-%23e91e63)](https://dagacoding.com)

**Calendarizer** is a lightweight, zero-dependency Web Component (`<calendarizer-io>`) that lets users instantly add events to their favorite calendar apps: **Google**, **Outlook**, **Yahoo**, or download a universal `.ics` file compatible with **Apple Calendar**, **Outlook Desktop**, and more.

Fully customizable. Themed or theme-free. Plug & play.

📘 También disponible en: [Español 🇲🇽](./README.es.md)

## 🚀 Quick Start

### 1. Include the script

Embed it locally:

```html
<script src="dist/calendarizer.full.js" type="module"></script>
```

Or use a minified version (e.g. CDN):

```html
<script src="dist/calendarizer.min.js" type="module"></script>
```

### 2. Add the component

```html
<calendarizer-io
  title="Product Launch"
  date-start="2025-08-01T09:00"
  date-end="2025-08-01T10:30"
  timezone="America/Mexico_City"
  location="Mexico City"
  organizer="mailto:host@example.com"
  content="Join us for the new product release.<br>Live demo and Q&A included."
  button="Add to calendar"
  theme="dark"
  theme-url="https://yoursite.com/custom-calendar-theme.css"
></calendarizer-io>
```

## One-line embed

Paste this classic script in the body where you want the button. The same
bundle can be served from your site or a CDN; the fragment is read in the browser
and is not sent when downloading the script. No account, tracking or event API
request is required for a standalone embed.

```html
<script defer src="/dist/calendarizer.embed.min.js#title=Winter%20festival&amp;start=2026-12-04&amp;end=2026-12-07&amp;lang=en&amp;theme=dark&amp;providers=google%2Cics"></script>
```

The fragment accepts `title`, `start`, `end`, `tz`, `location`, `description`,
`organizer` and `id` for the ICS UID. Presentation options are `theme`,
`themeUrl`, `lang`, `layout`, `providers`, `button` and `label-<provider>`.
Encode values as with `URLSearchParams`; use `&amp;` between parameters in HTML.
Without `eventId`, edit the URL to change the event.

For a hosted integration, `#eventId=evt_123&amp;theme=dark` reads
`GET /public/events/evt_123` from the **script's origin** on initialization.
The public, credential-free endpoint must allow the embedding origin via CORS
for a cross-origin embed. It returns, for example,
`{"status":"active","title":"Winter festival","start":"2026-12-04","end":"2026-12-07"}`.
Optional event values are `timeZone`, `location`, `description` and `organizer`.
Server data wins for the event; the fragment still controls presentation.
Cancelled events (`status: "cancelled"` or HTTP 410), timeouts, malformed
responses and failed reads never fall back to old calendar links.
The event endpoint and CDN cache policy are provided by the host; this package
implements the browser integration, not the hosting service.

### Style from the page's CSS

```css
calendarizer-io::part(button) {
  background: #6633cc;
  color: white;
  border-radius: 999px;
}
```

The styling API also exposes `menu` (the list), `option` (each provider link)
and `icon` (the dropdown arrow). `layout="inline"` has no dropdown button or arrow.
Use `theme-url` on the element or `themeUrl` in the embed to load a complete
stylesheet into the shadow root.

## 📌 Attributes

| Attribute    | Type                 | Required | Description                                         |
| ------------ | -------------------- | -------- | --------------------------------------------------- |
| `title`      | `string`             | ✅       | Event title                                         |
| `date-start` | `ISO string` | ✅ | `YYYY-MM-DD` or ISO date and time |
| `date-end` | `ISO string` | — | Required for timed events; exclusive for all-day ranges |
| `timezone` | `IANA string` | — | Required when a timed value has no Z or offset |
| `location` | `string` | — | Event location |
| `content` | `string` | — | Description text; supports `<br>` |
| `organizer` | `string` | — | Email or `mailto:` for .ics |
| `button`     | `string`             | ❌       | Button label (default: `"Add to calendar"`)         |
| `theme`      | `string`             | ❌       | Built-in theme: `light`, `dark`, `neon`, etc.       |
| `theme-url`  | `URL`                | ❌       | Optional custom CSS URL — overrides built-in themes |


### All-day events and direct links

Keep the npm package name `calendarizer`; the browser tag is `<calendarizer-io>`.
Use the same date-only format for both bounds. The end is exclusive, so this example
covers Friday through Sunday. With no end, a date-only event lasts one day.

```html
<calendarizer-io title="Winter festival" date-start="2026-12-04"
  date-end="2026-12-07" providers="google,ics" layout="inline"
  lang="es-MX" label-ics="Descargar evento"></calendarizer-io>
```

- `providers`: comma-separated `google,outlook,yahoo,ics`, displayed in that order by default.
- `layout`: `menu` (default) or `inline`. `lang`: English (default) or Spanish (`es`/`es-MX`).
- `label-google`, `label-outlook`, `label-yahoo`, `label-ics` override link labels;
  `button` overrides the disclosure label. `event-id` supplies a stable iCalendar UID.
- For timed events, provide an IANA zone with local times or an ISO offset on each bound.
  An explicit offset determines the instant. Skipped times are rejected; ambiguous local
  times require an explicit offset. Invalid events expose no calendar links.

### Use without a component

```js
import { buildCalendarLinks, toICS } from "calendarizer/events";

const event = {
  id: "winter-festival@example.org",
  title: "Winter festival",
  start: "2026-12-04",
  end: "2026-12-07",
};
const { google, outlook, yahoo } = buildCalendarLinks(event);
const fileContents = toICS(event);
```

The entry point has no DOM side effects. For a timed event use `timeZone`,
and supply `description`, `location` or `organizer` as needed. Both functions
throw for invalid dates; `toICS(event, { now })` accepts a Date for a reproducible stamp.
To check locally, run `pnpm test`, build with `pnpm run build`, and serve the checkout
over HTTP to open `test/browser.html` and `demo/`. For the automated browser checks (including a simulated cross-origin event API), run `node scripts/browser-check.cjs` with Playwright and Chromium available. `PLAYWRIGHT_MODULE` and `CALENDARIZER_CHROMIUM` can point to an existing installation.

## 📆 Calendar Support

- ✅ Google Calendar
- ✅ Outlook (Web & Desktop)
- ✅ Yahoo Calendar
- ✅ Apple Calendar (`.ics`)
- ✅ Thunderbird & all `.ics`-compatible clients

## 🎨 Theming & Styling

- Use `theme="light"` or `theme="dark"` for built-in styles.
- Use `theme-url="..."` to override styles with custom CSS.
- `theme-url` **always takes precedence** over `theme`.
- Encapsulated via **Shadow DOM** for full style isolation.

### Built-in themes:

- `light` _(default)_
- `dark`
- `warm`
- `smoke`
- `neon`
- `soft`

## 🔧 Build System

Calendarizer ships with a flexible CLI build tool.

### 🛠 CLI Flags

| Flag             | Description                                         |
| ---------------- | --------------------------------------------------- |
| `--theme=name`   | Build a single theme (e.g. `neon`, `smoke`)         |
| `--default=name` | Set the default theme in full/all builds            |
| `--core`         | Build only the core module (no themes included)     |
| `--mode=type`    | Choose: `all` (default), `full`, `theme`, or `core` |
| `--no-minify`    | Skip `.min.js` output                               |
| `--help`         | Show help text                                      |

### 🧪 Build Examples

```bash
pnpm run build --theme=neon
pnpm run build --default=dark --mode=full
pnpm run build --core
pnpm run build --all --no-minify
```

## 📦 Output Bundles

| File                       | Description                             |
| -------------------------- | --------------------------------------- |
| `calendarizer.full.js`     | All themes embedded, default is `light` |
| `calendarizer.min.js`      | Minified version of full build          |
| `calendarizer.core.js`     | Core only, requires `theme-url`         |
| `calendarizer.core.min.js` | Minified core build                     |
| `calendarizer.dark.js`     | Single-theme bundle (e.g. dark only)    |
| `calendarizer.dark.min.js` | Minified single-theme version           |
| ... and others per theme   | Based on `src/themes/*.css`             |

## ⚙️ Framework Support

Works seamlessly in any modern frontend stack:

```jsx
<calendarizer-io
  title="Launch Meeting"
  date-start="2025-08-01T15:00"
  date-end="2025-08-01T16:00"
  timezone="America/Los_Angeles"
  content="Live Zoom event with our team"
  button="Add it"
></calendarizer-io>
```

- ✅ React
- ✅ Vue
- ✅ Svelte
- ✅ Astro
- ✅ Vanilla HTML

## 📁 `.ics` File Structure

Generated `.ics` files follow RFC 5545 spec and include:

- `DTSTART` / `DTEND` with UTC or date-only values
- `UID`, `DTSTAMP`, `ORGANIZER`, and `DESCRIPTION`
- Proper line folding, escaping, and timezone handling

## 🛡 Security Notes

- Uses `rel="noopener"` to prevent window hijacking
- IANA time zones via the host’s Intl data

## 🧪 Dev Scripts

```json
"scripts": {
  "build": "node scripts/build.js",
  "build:help": "node scripts/build.js --help",
  "build:core": "node scripts/build.js --core",
  "build:all": "node scripts/build.js --all --default=dark",
  "build:theme": "node scripts/build.js --theme=warm",
  "build:theme:neon": "node scripts/build.js --theme=neon",
  "build:theme:dark": "node scripts/build.js --theme=dark",
  "build:theme:smoke": "node scripts/build.js --theme=smoke",
  "build:full": "node scripts/build.js --mode=full",
  "build:full:dark": "node scripts/build.js --default=dark --mode=full",
  "build:full:neon": "node scripts/build.js --default=neon --mode=full",
  "build:dev": "node scripts/build.js --all --no-minify",
  "dev": "npm run build:dev"
}
```

## 📄 License

[MIT](./LICENSE) © 2025 David Garay

Made with ❤️ by [David Garay](https://dagacoding.com)
