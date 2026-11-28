import "./calendarizer.js";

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
