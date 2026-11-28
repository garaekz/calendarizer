import { buildCalendarLinks, toICS } from "./events.js";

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
    const map = typeof __THEME_LIST__ === "undefined" ? {} : __THEME_LIST__;
    const fallback = typeof __DEFAULT_THEME_CSS__ === "undefined" ? "" : __DEFAULT_THEME_CSS__;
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
