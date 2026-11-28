import assert from "node:assert/strict";
import test from "node:test";
import { buildCalendarLinks, toICS } from "calendarizer/events";

const event = {
  title: "Charla", start: "2026-12-03T17:00", end: "2026-12-03T19:00",
  timeZone: "America/Tijuana", description: "Uno<br>Dos",
};
const param = (url, field) => new URL(url).searchParams.get(field);

test("a time in Tijuana represents the same instant in all outputs", () => {
  const urls = buildCalendarLinks(event);
  assert.equal(param(urls.google, "dates"), "20261204T010000Z/20261204T030000Z");
  assert.equal(param(urls.yahoo, "st"), "20261204T010000Z");
  assert.equal(param(urls.yahoo, "et"), "20261204T030000Z");
  assert.equal(param(urls.outlook, "startdt"), "2026-12-04T01:00:00Z");
  assert.equal(param(urls.outlook, "enddt"), "2026-12-04T03:00:00Z");
  assert.match(toICS(event), /DTSTART:20261204T010000Z\r\nDTEND:20261204T030000Z/);
});

test("all-day range preserves the dates and uses an exclusive end", () => {
  const festival = {title: "Festival", start: "2026-12-04", end: "2026-12-07"};
  const urls = buildCalendarLinks(festival);
  assert.equal(param(urls.google, "dates"), "20261204/20261207");
  assert.equal(param(urls.outlook, "allday"), "true");
  assert.equal(param(urls.outlook, "enddt"), "2026-12-07");
  assert.equal(param(urls.yahoo, "st"), "20261204");
  assert.equal(param(urls.yahoo, "et"), "20261207");
  assert.match(toICS(festival), /DTSTART;VALUE=DATE:20261204\r\nDTEND;VALUE=DATE:20261207/);
  assert.match(toICS({title: "31", start: "2026-12-31"}), /DTEND;VALUE=DATE:20270101/);
});

test("rejects invalid, nonexistent, ambiguous and inverted dates", () => {
  for (const start of ["2026-02-30T12:00", "2026-03-08T02:30", "2026-11-01T01:30"]) {
    assert.throws(() => buildCalendarLinks({...event, start}), RangeError);
  }
  assert.throws(() => toICS({...event, timeZone: "Mars/Olympus"}), RangeError);
  assert.throws(() => toICS({...event, end: event.start}), RangeError);
  assert.throws(() => toICS({...event, timeZone: ""}), RangeError);
  assert.throws(() => buildCalendarLinks({title: "X", start: "2026-12-04", end: event.end}), RangeError);
  assert.equal(param(buildCalendarLinks({...event, start: "2026-11-01T01:30-07:00"}).yahoo, "st"), "20261101T083000Z");
});

test("iCalendar text round-trips, folds UTF-8 and ends with CRLF", () => {
  const title = "ñ🚀".repeat(60);
  const out = toICS({...event, title, organizer: "host@example.com"}, {now: new Date("2026-11-28T00:00Z")});
  assert.ok(out.endsWith("END:VCALENDAR\r\n"));
  assert.ok(out.split("\r\n").every(line => Buffer.byteLength(line) <= 75));
  const unfolded = out.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("SUMMARY:" + title + "\r\n"));
  assert.ok(unfolded.includes("DESCRIPTION:Uno\\nDos\r\n"));
  assert.ok(unfolded.includes("ORGANIZER:mailto:host@example.com\r\n"));
  assert.ok(unfolded.includes("DTSTAMP:20261128T000000Z\r\n"));
  assert.equal(toICS(event).match(/^UID:.+$/m)[0], toICS(event).match(/^UID:.+$/m)[0]);
});

test("uses each bound's actual offset across a DST transition", () => {
  const urls = buildCalendarLinks({...event, start: "2026-03-08T01:30", end: "2026-03-08T03:30"});
  assert.equal(param(urls.google, "dates"), "20260308T093000Z/20260308T103000Z");
});

test("non-hour offset, query encoding and explicit event identity", () => {
  const sample = {...event, id: "a@example.org", title: "Combo & café #1",
    start: "2026-12-03T17:00", end: "2026-12-03T19:00", timeZone: "Asia/Kathmandu"};
  const urls = buildCalendarLinks(sample);
  assert.equal(param(urls.google, "dates"), "20261203T111500Z/20261203T131500Z");
  assert.equal(param(urls.google, "text"), sample.title);
  assert.match(toICS({...sample, title: "Renamed"}), /^UID:a@example.org\r$/m);
});
