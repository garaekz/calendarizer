# 📅 Calendarizer (Español)

**Calendarizer** es un Web Component ligero y sin dependencias (`<calendarizer-io>`) que permite a los usuarios agregar eventos a su calendario favorito: **Google**, **Outlook**, **Yahoo** o descargar un archivo `.ics` compatible con **Apple Calendar**, Outlook de escritorio y otros.

Totalmente personalizable. Con temas integrados o sin estilos. Listo para usarse.

## 🚀 Inicio Rápido

### 1. Incluye el script

Inclúyelo localmente:

```html
<script src="dist/calendarizer.full.js" type="module"></script>
```

O usa la versión minificada (CDN o local):

```html
<script src="dist/calendarizer.min.js" type="module"></script>
```

### 2. Usa el componente

```html
<calendarizer-io
  title="Lanzamiento de Producto"
  date-start="2025-08-01T09:00"
  date-end="2025-08-01T10:30"
  timezone="America/Mexico_City"
  location="Ciudad de México"
  organizer="mailto:host@example.com"
  content="Acompáñanos en el lanzamiento del nuevo producto.<br>Incluye demo en vivo y sesión de preguntas."
  button="Agregar al calendario"
  theme="dark"
  theme-url="https://tusitio.com/estilos-personalizados.css"
></calendarizer-io>
```

## Embed de una línea

Pega el script clásico en el cuerpo de la página, donde quieres el botón.
Puedes servir el mismo archivo desde tu sitio o desde un CDN: los parámetros
después de `#` se leen en el navegador y no se envían al descargar el script.
El modo independiente no necesita cuenta, seguimiento ni consultas de eventos.

```html
<script defer src="/dist/calendarizer.embed.min.js#title=Festival&amp;start=2026-12-04&amp;end=2026-12-07&amp;lang=es&amp;theme=dark&amp;providers=google%2Cics"></script>
```

Parámetros de evento: `title`, `start`, `end`, `tz`, `location`, `description`,
`organizer` e `id` (UID de ICS). Presentación: `theme`, `themeUrl`, `lang`,
`layout`, `providers`, `button` y `label-<proveedor>`. Codifica los valores como
`URLSearchParams` y separa con `&amp;` en HTML. Sin `eventId` puedes editar la URL.

Con `#eventId=evt_123&amp;theme=dark`, al iniciar se lee
`GET /public/events/evt_123` desde el **origen del script**. El endpoint público,
sin credenciales, debe permitir mediante CORS el origen de la página cuando sea
distinto. Ejemplo: `{"status":"active","title":"Festival","start":"2026-12-04"}`.
También acepta `end`, `timeZone`, `location`, `description` y `organizer`.
El servidor controla los datos, no la presentación. Una cancelación
(`status: "cancelled"` o HTTP 410), una respuesta inválida o una lectura fallida
no muestra enlaces viejos. El servicio y el caché CDN los configura el anfitrión;
el paquete solo implementa el embed de navegador.

### Estiliza desde el CSS de tu página

```css
calendarizer-io::part(button) {
  background: #6633cc;
  color: white;
  border-radius: 999px;
}
```

También puedes estilizar `menu` (lista), `option` (enlace) e `icon` (flecha del
menú). El modo `inline` no tiene botón ni flecha de desplegable. Para una hoja
de estilos entera conserva `theme-url` o pasa `themeUrl` en el embed.

## 📌 Atributos Soportados

| Atributo     | Tipo                 | Requerido | Descripción                                                |
| ------------ | -------------------- | --------- | ---------------------------------------------------------- |
| `title`      | `string`             | ✅        | Título del evento                                          |
| `date-start` | `ISO string` | ✅ | `YYYY-MM-DD` o fecha y hora ISO |
| `date-end` | `ISO string` | — | Obligatorio con hora; exclusivo para día completo |
| `timezone` | `IANA string` | — | Obligatoria si la hora no indica Z ni offset |
| `location` | `string` | — | Ubicación |
| `content` | `string` | — | Descripción de texto; acepta `<br>` |
| `organizer` | `string` | — | Correo o `mailto:` para .ics |
| `button`     | `string`             | ❌        | Texto del botón (por defecto: `"Add to calendar"`)         |
| `theme`      | `string`             | ❌        | Tema visual: `light`, `dark`, etc.                         |
| `theme-url`  | `URL`                | ❌        | URL de tu CSS personalizado (anula `theme`)                |


### Día completo y enlaces directos

El paquete de npm se llama `calendarizer`; la etiqueta del navegador es `<calendarizer-io>`.
Usa solo fechas en ambos extremos. El fin es exclusivo: este ejemplo cubre de viernes a domingo.
Sin fecha de fin, un evento de día completo dura un día.

```html
<calendarizer-io title="Festival de invierno" date-start="2026-12-04"
  date-end="2026-12-07" providers="google,ics" layout="inline"
  lang="es-MX" label-ics="Descargar evento"></calendarizer-io>
```

- `providers` acepta `google,outlook,yahoo,ics`, en ese orden por defecto.
- `layout` acepta `menu` (por defecto) o `inline`. `lang` acepta inglés (por defecto) y español (`es`/`es-MX`).
- `label-google`, `label-outlook`, `label-yahoo`, `label-ics` personalizan enlaces;
  `button` cambia el texto del botón. `event-id` proporciona un UID estable para el .ics.
- Para eventos con hora usa zona IANA o indica el offset ISO en ambos extremos.
  El offset explícito determina el instante. Se rechazan las horas inexistentes; las
  ambiguas requieren offset. Un evento inválido no muestra enlaces.

### Uso sin componente

```js
import { buildCalendarLinks, toICS } from "calendarizer/events";

const event = {
  id: "festival-invierno@example.org",
  title: "Festival de invierno",
  start: "2026-12-04",
  end: "2026-12-07",
};
const { google, outlook, yahoo } = buildCalendarLinks(event);
const archivo = toICS(event);
```

Este punto de entrada no usa DOM. Para eventos con hora usa `timeZone`, y agrega
`description`, `location` u `organizer` según necesites. Ambas funciones reportan fechas
inválidas con una excepción; `toICS(event, { now })` acepta un Date para hacer reproducible la marca de tiempo.
Para verificar en local, ejecuta `pnpm test` y `pnpm run build`, sirve el repo por HTTP
y abre `test/browser.html` y `demo/`. Para la prueba automatizada de navegador, ejecuta `node scripts/browser-check.cjs` con Playwright y Chromium disponibles. Puedes indicar una instalación existente con `PLAYWRIGHT_MODULE` y `CALENDARIZER_CHROMIUM`.

## 📆 Compatibilidad de Calendarios

- ✅ Google Calendar
- ✅ Outlook (web y escritorio)
- ✅ Yahoo Calendar
- ✅ Apple Calendar (`.ics`)
- ✅ Thunderbird y otros clientes `.ics`

## 🎨 Temas y Estilos

- Usa `theme="light"` o `theme="dark"` para temas integrados.
- Usa `theme-url="..."` para cargar tu propio CSS.
- `theme-url` **tiene prioridad** sobre `theme`.
- Shadow DOM asegura encapsulamiento de estilos.

### Temas integrados:

- `light` _(por defecto)_
- `dark`
- `warm`
- `smoke`
- `neon`
- `soft`

## 🔧 Sistema de Build

Calendarizer incluye un sistema de build flexible desde CLI.

### 🛠 Opciones

| Flag             | Descripción                                            |
| ---------------- | ------------------------------------------------------ |
| `--theme=name`   | Compila solo el tema seleccionado (ej: `neon`, `dark`) |
| `--default=name` | Define el tema por defecto en compiles `full` o `all`  |
| `--core`         | Compila solo el módulo base (sin temas)                |
| `--mode=tipo`    | `all` (default), `full`, `theme`, o `core`             |
| `--no-minify`    | Omite la generación de versiones `.min.js`             |
| `--help`         | Muestra ayuda de uso                                   |

### 🧪 Ejemplos de build

```bash
pnpm run build --theme=neon
pnpm run build --default=dark --mode=full
pnpm run build --core
pnpm run build --all --no-minify
```

## 📦 Archivos generados

| Archivo                                     | Descripción                                          |
| ------------------------------------------- | ---------------------------------------------------- |
| `calendarizer.full.js`                      | Todos los temas integrados (`light` por defecto)     |
| `calendarizer.min.js`                       | Versión minificada del build completo                |
| `calendarizer.core.js`                      | Sin temas, solo funcionalidad (requiere `theme-url`) |
| `calendarizer.core.min.js`                  | Versión minificada de core                           |
| `calendarizer.dark.js`                      | Solo el tema `dark`                                  |
| `calendarizer.dark.min.js`                  | Versión minificada del tema `dark`                   |
| ... y más dependiendo de `src/themes/*.css` |                                                      |

## ⚙️ Uso en Frameworks

Se puede usar en React, Vue, Svelte, Astro y cualquier framework moderno:

```jsx
<calendarizer-io
  title="Reunión de Lanzamiento"
  date-start="2025-08-01T15:00"
  date-end="2025-08-01T16:00"
  timezone="America/Los_Angeles"
  content="Evento en vivo por Zoom"
  button="Agendar"
></calendarizer-io>
```

## 📁 Archivos `.ics`

Calendarizer genera `.ics` válidos y bien formateados con:

- `DTSTART`, `DTEND` (UTC o fechas sin hora)
- `UID`, `DTSTAMP`, `ORGANIZER`
- Descripciones escapadas y con saltos de línea
- Compatibilidad RFC 5545

## 🛡 Seguridad

- Uso de `rel="noopener"` para evitar hijacking de ventanas
- Zonas horarias IANA a través de Intl

## 📄 Licencia

[MIT](./LICENSE) © 2025 David Garay

Hecho con ❤️ por [David Garay](https://dagacoding.com)
