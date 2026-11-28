/*!
 * calendarizer v1.0.3
 * (c) 2026 David Garay
 * Released under the MIT License
 */
(function () {
  'use strict';

  const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
  const timePattern = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)(?::(\d\d))?(Z|[+-]\d\d:\d\d)?$/;
  const day = 86_400_000;
  const encoder = new TextEncoder();
  const formatters = new Map();

  function utcDate(value) {
    if (!datePattern.test(value) || value.startsWith("0000")) throw new RangeError("Expected YYYY-MM-DD");
    const stamp = Date.parse(value + "T00:00:00Z");
    if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) {
      throw new RangeError("Invalid calendar date: " + value);
    }
    return stamp;
  }

  function formatter(zone) {
    if (!zone) throw new RangeError("A time zone or explicit UTC offset is required");
    if (!formatters.has(zone)) {
      const result = new Intl.DateTimeFormat("en", {
        timeZone: zone, calendar: "iso8601", numberingSystem: "latn",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
      });
      if (formatters.size >= 32) formatters.delete(formatters.keys().next().value);
      formatters.set(zone, result);
    }
    return formatters.get(zone);
  }

  function wallStamp(stamp, fmt) {
    const p = Object.fromEntries(fmt.formatToParts(stamp).map(({ type, value }) => [type, value]));
    return Date.parse(p.year.padStart(4, "0") + "-" + p.month + "-" + p.day +
      "T" + p.hour + ":" + p.minute + ":" + p.second + "Z");
  }

  function instant(value, fmt) {
    const match = timePattern.exec(value);
    if (!match) throw new RangeError("Expected an ISO date and time: " + value);
    const [, date, hour, minute, second = "00", offset] = match;
    const wall = utcDate(date) + (+hour * 3600 + +minute * 60 + +second) * 1000;
    if (+hour > 23 || +minute > 59 || +second > 59) throw new RangeError("Invalid time: " + value);
    if (offset) {
      const stamp = Date.parse(value);
      if (!Number.isFinite(stamp)) throw new RangeError("Invalid UTC offset: " + value);
      return stamp;
    }
    if (!fmt) throw new RangeError("A time zone or explicit UTC offset is required");
    // Sample offsets on both sides of a transition, then verify each candidate
    // against the requested wall time. Never silently guess in a gap or fold.
    const offsets = new Set([-day, 0, day].map(delta => wallStamp(wall + delta, fmt) - wall - delta));
    const matches = [...offsets].map(offset => wall - offset).filter(stamp => wallStamp(stamp, fmt) === wall);
    if (matches.length !== 1) {
      throw new RangeError(matches.length ? "Ambiguous local time; supply a UTC offset" : "Nonexistent local time");
    }
    return matches[0];
  }

  const iso = stamp => new Date(stamp).toISOString().replace(/\.000Z$/, "Z");
  const basic = stamp => iso(stamp).replace(/[-:]/g, "");
  const descriptionText = s => String(s ?? "").replace(/<br\s*\/?>(?:\r\n|\r|\n)?/gi, "\n");
  const escapeText = s => String(s ?? "").replace(/[\\,;]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");

  function normalize(event) {
    const title = String(event.title ?? "");
    if (!title.trim()) throw new TypeError("An event title is required");
    const { start, end, timeZone, organizer, id } = event;
    const allDay = datePattern.test(start);
    const fmt = !allDay && timeZone ? formatter(timeZone) : undefined;
    const from = allDay ? utcDate(start) : instant(start, fmt);
    const until = allDay ? (end ? utcDate(end) : from + day) : instant(end, fmt);
    if (until <= from) throw new RangeError("Event end must be after its start");
    if (new Date(until).getUTCFullYear() > 9999 || new Date(from).getUTCFullYear() < 1) {
      throw new RangeError("Event dates are outside the supported years");
    }
    return { title, from, until, allDay, timeZone, organizer, id,
      location: String(event.location ?? ""), description: descriptionText(event.description) };
  }

  function makeLink(base, params) {
    return base + "?" + new URLSearchParams(params).toString();
  }

  function buildCalendarLinks(event) {
    const e = normalize(event);
    const format = e.allDay ? stamp => iso(stamp).slice(0, 10) : iso;
    const compact = e.allDay ? stamp => format(stamp).replace(/-/g, "") : basic;
    return {
      google: makeLink("https://calendar.google.com/calendar/render", {
        action: "TEMPLATE", text: e.title, dates: compact(e.from) + "/" + compact(e.until),
        ...(e.timeZone && !e.allDay ? { ctz: e.timeZone } : {}),
        details: e.description, location: e.location,
      }),
      outlook: makeLink("https://outlook.live.com/calendar/0/deeplink/compose", {
        rru: "addevent", path: "/calendar/action/compose", startdt: format(e.from), enddt: format(e.until),
        subject: e.title, body: e.description, location: e.location, allday: String(e.allDay),
      }),
      yahoo: makeLink("https://calendar.yahoo.com/", {
        v: "60", title: e.title, desc: e.description, in_loc: e.location, st: compact(e.from), et: compact(e.until),
        ...(e.allDay ? { dur: "allday" } : {}),
      }),
    };
  }

  function fold(line) {
    let result = "", bytes = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (bytes + size > 75) {
        result += "\r\n ";
        bytes = 1;
      }
      result += char;
      bytes += size;
    }
    return result;
  }

  function fallbackId(e) {
    const key = JSON.stringify([e.title, e.from, e.until, e.allDay, e.location]);
    // A stable fallback for repeated downloads. Supply an explicit id for distinct,
    // coincident events or when an edited event must retain its identity.
    let hash = 0xcbf29ce484222325n;
    for (const byte of encoder.encode(key)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
    return hash.toString(16) + "@calendarizer";
  }

  function toICS(event, { now = new Date() } = {}) {
    const e = normalize(event);
    const format = e.allDay ? stamp => iso(stamp).slice(0, 10).replace(/-/g, "") : basic;
    const type = e.allDay ? ";VALUE=DATE" : "";
    const address = String(e.organizer ?? "").replace(/^mailto:/i, "");
    const organizer = /^[^\s;,:"<>@]+@[^\s;,:"<>@]+$/.test(address) ? "ORGANIZER:mailto:" + address : "";
    return [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Calendarizer//EN", "BEGIN:VEVENT",
      "UID:" + escapeText(e.id || fallbackId(e)), "DTSTAMP:" + basic(Math.floor(now.getTime() / 1000) * 1000),
      "DTSTART" + type + ":" + format(e.from), "DTEND" + type + ":" + format(e.until),
      "SUMMARY:" + escapeText(e.title), "DESCRIPTION:" + escapeText(e.description), "LOCATION:" + escapeText(e.location),
      ...(organizer ? [organizer] : []), "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR", "",
    ].map(fold).join("\r\n");
  }

  const tag = "calendarizer-io";
  const providers = ["google", "outlook", "yahoo", "ics"];
  const labels = {
    en: { button: "Add to Calendar", google: "Google Calendar", outlook: "Outlook Calendar",
      yahoo: "Yahoo Calendar", ics: "Apple / ICS File", invalid: "Calendar event unavailable.", loading: "Loading event…", cancelled: "Event cancelled." },
    es: { button: "Agregar al calendario", google: "Google Calendar", outlook: "Calendario de Outlook",
      yahoo: "Calendario de Yahoo", ics: "Apple / Archivo ICS", invalid: "Evento de calendario no disponible.", loading: "Cargando evento…", cancelled: "Evento cancelado." },
  };
  const attributes = {
    button: "button", title: "title", dateStart: "date-start", dateEnd: "date-end",
    timezone: "timezone", location: "location", organizer: "organizer",
    content: "content", theme: "theme", themeUrl: "theme-url",
  };
  const defaults = { button: "Add to Calendar", theme: "light" };

  class Calendarizer extends HTMLElement {
    static observedAttributes = [...Object.values(attributes), "event-id", "lang", "layout", "providers", "data-calendarizer-state",
      ...providers.map(provider => "label-" + provider)];

    #abort;
    #blobUrl;
    #toggle;
    #list;

    connectedCallback() {
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this.#render();
      this.#abort = new AbortController();
      const { signal } = this.#abort;
      this.ownerDocument.addEventListener("click", event => {
        if (!event.composedPath().includes(this)) this.#setOpen(false);
      }, { signal });
      this.shadowRoot.addEventListener("keydown", event => {
        if (event.key !== "Escape" || this.#toggle?.getAttribute("aria-expanded") !== "true") return;
        event.preventDefault();
        this.#setOpen(false);
        this.#toggle.focus();
      }, { signal });
    }

    disconnectedCallback() {
      this.#abort?.abort();
      this.#releaseBlob();
    }

    attributeChangedCallback(name, before, after) {
      if (name !== "data-calendarizer-state" && this.getAttribute("data-calendarizer-state") === "loading") return;
      if (before !== after && this.isConnected && this.shadowRoot) this.#render();
    }

    #releaseBlob() {
      if (this.#blobUrl) URL.revokeObjectURL(this.#blobUrl);
      this.#blobUrl = undefined;
    }

    #setOpen(open) {
      if (!this.#toggle) return;
      this.#toggle.setAttribute("aria-expanded", String(open));
      this.#list.hidden = !open;
      this.#list.classList.toggle("show", open);
    }

    #render() {
      this.#releaseBlob();
      this.#toggle = this.#list = undefined;
      const root = this.shadowRoot;
      const make = name => this.ownerDocument.createElement(name);
      root.replaceChildren();
      const css = make("style");
      const theme = this.getAttribute("theme")?.trim();
      const map = typeof {} === "undefined" ? {} : {"light":".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;margin:0;padding:0;transition:background-color .15s ease}.dropdown-cal-menu a{display:block;padding:10px 16px;text-decoration:none;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{background:#fff;border:1px solid #6e6cfb;color:#111}.btn-cal-dropdown:hover{background:#6e6cfb;color:#fff}.btn-arrow{border-top:6px solid #111}.dropdown-cal-menu{background-color:#fff;border:1px solid #ccc;box-shadow:0 12px 24px rgba(0,0,0,.15)}.dropdown-cal-menu a{color:#1a1a1a}.dropdown-cal-menu li:hover{background-color:#f0f8ff}","dark":".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;margin:0;padding:0;transition:background-color .15s ease}.dropdown-cal-menu a{display:block;padding:10px 16px;text-decoration:none;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{background:#1c1c1f;border:1px solid #6e6cfb;color:#f5f5f5}.btn-cal-dropdown:hover{background:#6e6cfb;color:#fff}.dropdown-cal-menu{background-color:#1c1c1f;border:1px solid #2e2e32;box-shadow:0 12px 24px rgba(0,0,0,.5)}.dropdown-cal-menu a{color:#c3c7ff}.dropdown-cal-menu li:hover{background-color:#2c2e36}","warm":".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;padding:0;transition:background-color .15s ease}.dropdown-cal-menu a{padding:10px 16px;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{background-color:#f3b27a;border:none;color:#fff}.btn-cal-dropdown:hover{background-color:#e29e5d;color:#fff}.dropdown-cal-menu{background-color:#fffaf5;border:1px solid #f3b27a;box-shadow:0 12px 24px rgba(100,50,0,.1)}.dropdown-cal-menu li{color:#4b2e1f;font-family:Georgia,serif;margin:0}.dropdown-cal-menu a{color:inherit;display:block;padding:.75em 1.25em;text-decoration:none}.dropdown-cal-menu a:hover{background-color:#fce3c5;text-decoration:underline;text-decoration-thickness:.05em;text-underline-offset:.15em}","smoke":".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;transition:background-color .15s ease}.dropdown-cal-menu a{padding:10px 16px;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{backdrop-filter:blur(.5em);background-color:rgba(40,40,40,.8);border:.0625em solid hsla(0,0%,100%,.08);color:#eee;font-family:Inter,sans-serif}.btn-cal-dropdown:hover{background-color:rgba(60,60,60,.85);box-shadow:0 0 .5em hsla(0,0%,100%,.08)}.dropdown-cal-menu{backdrop-filter:blur(.75em);background-color:hsla(0,0%,8%,.95);border:.0625em solid hsla(0,0%,100%,.08);border-radius:.75em;box-shadow:0 1em 2em rgba(0,0,0,.6);color:#eee}.dropdown-cal-menu li{color:#ddd;font-family:Inter,sans-serif;font-size:.9375em;margin:0;padding:0}.dropdown-cal-menu a{border-radius:.5em;color:#ccc;display:block;padding:.75em 1.25em;text-decoration:none;transition:background .2s ease,box-shadow .2s ease}.dropdown-cal-menu a:hover{background-color:rgba(80,80,80,.4);box-shadow:0 0 .5em hsla(0,0%,100%,.05);text-decoration:none}","neon":".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;transition:background-color .15s ease}.dropdown-cal-menu a{padding:10px 16px;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{background-color:#6366f1;border:none;color:#fff;font-family:Inter,sans-serif}.btn-cal-dropdown:hover{background-color:#818cf8;box-shadow:0 0 .5em #c4b5fd;opacity:1}.dropdown-cal-menu{background:#fff;border:.0625em solid #c7d2fe;border-radius:.75em;box-shadow:0 .75em 2em rgba(99,102,241,.25)}.dropdown-cal-menu li{color:#1e1b4b;font-family:Inter,sans-serif;font-size:.9375em;margin:0;padding:0}.dropdown-cal-menu a{border-radius:.5em;color:inherit;display:block;padding:.75em 1.25em;text-decoration:none;transition:background .2s ease,box-shadow .2s ease}.dropdown-cal-menu a:hover{background-color:#eef2ff;box-shadow:0 0 .5em #c7d2fe;text-decoration:none}","soft":".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;transition:background-color .15s ease}.dropdown-cal-menu a{padding:10px 16px;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{background-color:#fff;border:.0625em solid #ddd;color:#333}.btn-cal-dropdown:hover{background-color:#f0f0f0}.dropdown-cal-menu{background-color:#fff;border:.0625em solid #ddd;border-radius:.5em;box-shadow:0 .5em 1em rgba(0,0,0,.05);color:#222}.dropdown-cal-menu li{color:#222;font-family:Inter,sans-serif;font-size:1em;margin:0;padding:0}.dropdown-cal-menu a{color:inherit;display:block;padding:.75em 1.25em;text-decoration:none;transition:background .2s ease}.dropdown-cal-menu a:hover{background-color:#f5f5f5}.btn-arrow{border-top:6px solid #6f6f6f}"};
      const fallback = ".btn-cal-dropdown{align-items:center;border-radius:6px;cursor:pointer;display:inline-flex;font-family:Poppins,Helvetica,sans-serif;font-size:14px;font-weight:600;margin:2px;padding:10px 16px;position:relative;transition:background .3s ease,transform .2s ease}.btn-cal-dropdown:active{transform:scale(.98)}.btn-arrow{border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid #f5f5f5;height:0;margin-left:10px;transition:transform .3s ease;width:0}.btn-cal-dropdown[aria-expanded=true] .btn-arrow{transform:rotate(180deg)}.dropdown-cal-menu{border-radius:8px;display:block;list-style:none;min-width:200px;opacity:0;padding:5px 0;pointer-events:none;position:absolute;transform:scale(.95) translateY(-10px);transform-origin:top;transition:all .25s ease;z-index:1000}.dropdown-cal-menu.show{opacity:1;pointer-events:auto;transform:scale(1) translateY(0)}.dropdown-cal-menu li{font-family:Arial,sans-serif;font-size:13px;margin:0;padding:0;transition:background-color .15s ease}.dropdown-cal-menu a{display:block;padding:10px 16px;text-decoration:none;transition:background-color .15s ease,color .2s ease}.dropdown-cal-menu li:first-child{border-radius:8px 8px 0 0}.dropdown-cal-menu li:last-child{border-radius:0 0 8px 8px}.btn-cal-dropdown{background:#1c1c1f;border:1px solid #6e6cfb;color:#f5f5f5}.btn-cal-dropdown:hover{background:#6e6cfb;color:#fff}.dropdown-cal-menu{background-color:#1c1c1f;border:1px solid #2e2e32;box-shadow:0 12px 24px rgba(0,0,0,.5)}.dropdown-cal-menu a{color:#c3c7ff}.dropdown-cal-menu li:hover{background-color:#2c2e36}";
      const selected = theme && Object.hasOwn(map, theme) ? map[theme] : fallback;
      css.textContent = selected + `
      [hidden] { display: none !important }
      .container { display: inline-block; position: relative }
      .dropdown-cal-menu.inline { display: flex; flex-wrap: wrap; align-items: center;
        position: static; margin: 0; padding: 0; list-style: none; min-width: 0;
        transform: none; opacity: 1; pointer-events: auto; gap: .25em }
      .inline a { display: inline-block; padding: .4em .65em }
    `;
      root.append(css);
      if (this.themeUrl) {
        const styleLink = make("link");
        styleLink.rel = "stylesheet";
        styleLink.href = this.themeUrl;
        root.append(styleLink);
      }

      const lang = this.getAttribute("lang")?.toLowerCase().split("-")[0];
      const local = lang === "es" ? labels.es : labels.en;
      const requested = this.getAttribute("providers");
      const selectedProviders = requested === null ? providers :
        [...new Set(requested.split(",").map(value => value.trim().toLowerCase()))].filter(value => providers.includes(value));
      const container = make("div");
      container.className = "container";
      root.append(container);
      const showStatus = message => {
        const status = make("span");
        status.setAttribute("role", "status");
        status.textContent = message;
        container.append(status);
      };
      const remoteState = this.getAttribute("data-calendarizer-state");
      if (remoteState === "loading" || remoteState === "cancelled" || remoteState === "unavailable") {
        showStatus(remoteState === "unavailable" ? local.invalid : local[remoteState]);
        return;
      }
      if (!selectedProviders.length) return;
      const event = {
        title: this.title, start: this.dateStart, end: this.dateEnd, timeZone: this.timezone,
        location: this.location, description: this.content, organizer: this.organizer, id: this.getAttribute("event-id"),
      };
      let links;
      try {
        links = buildCalendarLinks(event);
        if (selectedProviders.includes("ics")) {
          this.#blobUrl = URL.createObjectURL(new Blob([toICS(event)], { type: "text/calendar;charset=utf-8" }));
        }
      } catch (error) {
        if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
        showStatus(local.invalid);
        return;
      }

      const inline = this.getAttribute("layout") === "inline";
      const list = make("ul");
      list.className = "dropdown-cal-menu" + (inline ? " inline show" : "");
      list.id = "calendarizer-links";
      list.setAttribute("part", "menu");
      if (!inline) {
        const button = make("button");
        button.type = "button";
        button.setAttribute("part", "button");
        button.className = "btn-cal-dropdown";
        button.textContent = this.getAttribute("button") || local.button;
        button.setAttribute("aria-controls", list.id);
        const arrow = make("span");
        arrow.className = "btn-arrow";
        arrow.setAttribute("part", "icon");
        arrow.setAttribute("aria-hidden", "true");
        button.append(" ", arrow);
        button.addEventListener("click", () => this.#setOpen(list.hidden));
        this.#toggle = button;
        this.#list = list;
        this.#setOpen(false);
        container.append(button);
      }
      for (const provider of selectedProviders) {
        const item = make("li");
        const link = make("a");
        link.setAttribute("part", "option");
        link.href = provider === "ics" ? this.#blobUrl : links[provider];
        link.textContent = this.getAttribute("label-" + provider) || local[provider];
        if (provider === "ics") {
          link.download = "event.ics";
        } else {
          link.target = "_blank";
          link.rel = "noopener";
        }
        item.append(link);
        list.append(item);
      }
      container.append(list);
    }
  }

  for (const [property, attribute] of Object.entries(attributes)) {
    Object.defineProperty(Calendarizer.prototype, property, {
      configurable: true,
      get() { return this.getAttribute(attribute) || defaults[property] || ""; },
      set(value) {
        if (value != null) this.setAttribute(attribute, value);
        else this.removeAttribute(attribute);
      },
    });
  }

  if (!customElements.get(tag)) customElements.define(tag, Calendarizer);

  const eventFields = {
    title: "title", start: "date-start", end: "date-end", timeZone: "timezone",
    location: "location", description: "content", organizer: "organizer", id: "event-id",
  };
  const presentationFields = {
    theme: "theme", themeUrl: "theme-url", lang: "lang", layout: "layout", providers: "providers",
    button: "button", "label-google": "label-google", "label-outlook": "label-outlook",
    "label-yahoo": "label-yahoo", "label-ics": "label-ics",
  };

  async function hydrate(element, assetUrl, id) {
    try {
      const endpoint = new URL("/public/events/" + encodeURIComponent(id), assetUrl);
      const response = await fetch(endpoint, {
        credentials: "omit", redirect: "error", signal: AbortSignal.timeout(5000),
      });
      if (response.status === 410) {
        element.setAttribute("data-calendarizer-state", "cancelled");
        return;
      }
      if (!response.ok) throw new Error("Event is unavailable");
      const event = await response.json();
      if (event?.status === "cancelled") {
        element.setAttribute("data-calendarizer-state", "cancelled");
        return;
      }
      if (event?.status !== "active") throw new Error("Invalid event status");
      for (const [key, attribute] of Object.entries(eventFields)) {
        if (key !== "id" && typeof event[key] === "string") element.setAttribute(attribute, event[key]);
      }
      element.setAttribute("event-id", id);
      element.removeAttribute("data-calendarizer-state");
    } catch {
      element.setAttribute("data-calendarizer-state", "unavailable");
    }
  }

  const script = document.currentScript;
  if (script?.src && script.parentNode) {
    const source = new URL(script.src);
    // Each classic script execution has its own fragment; the HTTP asset is
    // identical regardless of the event. No request is made in standalone mode.
    const params = new URLSearchParams(source.hash.slice(1));
    const element = document.createElement("calendarizer-io");
    for (const [key, attribute] of Object.entries(presentationFields)) {
      if (!params.has(key)) continue;
      if (key === "themeUrl") {
        if (!params.get(key)?.trim()) continue;
        try {
          const css = new URL(params.get(key), document.baseURI);
          if (css.protocol === "https:" || css.protocol === "http:") element.setAttribute(attribute, css.href);
        } catch { /* Ignore invalid stylesheet URLs. */ }
      } else {
        element.setAttribute(attribute, params.get(key));
      }
    }

    if (params.has("eventId")) {
      const id = params.get("eventId");
      const valid = /^[a-zA-Z0-9_-]{1,128}$/.test(id);
      element.setAttribute("data-calendarizer-state", valid ? "loading" : "unavailable");
      script.after(element);
      if (valid) void hydrate(element, source, id);
    } else {
      for (const [key, attribute] of Object.entries(eventFields)) {
        const param = key === "timeZone" ? "tz" : key;
        if (params.has(param)) element.setAttribute(attribute, params.get(param));
      }
      script.after(element);
    }
  }

})();
