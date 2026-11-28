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

export function buildCalendarLinks(event) {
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

export function toICS(event, { now = new Date() } = {}) {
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
