const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CALENDARIZER_CHROMIUM || undefined});
  try {
    const page = await browser.newPage({timezoneId:"Asia/Tokyo"});
    const errors = [];
    const reads = [];
    const scriptUrls = [];
    page.on("pageerror", error => errors.push(error.message));
    let title = "Taller martes", start = "2026-12-01";
    let release;
    const gate = new Promise(resolve => {release=resolve;});
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith("/public/events/")) {
        reads.push(url.href);
        const headers = {"access-control-allow-origin":"*"};
        if (url.pathname.endsWith("evt_cancel")) return route.fulfill({headers,json:{status:"cancelled"}});
        if (url.pathname.endsWith("evt_unavailable")) return route.fulfill({headers,status:503});
        await gate;
        return route.fulfill({headers,json:{status:"active",title,start,theme:"light",providers:"outlook"}});
      }
      if (url.pathname === "/dist/calendarizer.embed.min.js") scriptUrls.push(url.href);
      const types={"/test/browser.html":"text/html","/dist/calendarizer.min.js":"text/javascript","/test/embed.html":"text/html","/test/embed-theme.css":"text/css","/dist/calendarizer.embed.min.js":"text/javascript"};
      return types[url.pathname] ? route.fulfill({path:"."+url.pathname,contentType:types[url.pathname]}).catch(() => route.abort()) : route.abort();
    });
    const param = (url, k) => new URL(url).searchParams.get(k);
    await page.goto("http://site.calendarizer.test/test/embed.html");
    const local=page.locator("#local calendarizer-io");
    const localButton=local.locator('button');
    await localButton.waitFor({timeout:2200});
    const from=await local.locator('a').getAttribute('href');
    assert.equal(param(from,"text"),"Café & código");
    assert.equal(param(from,"dates"),"20261204/20261205");
    assert.equal(await page.locator("#second calendarizer-io a").getAttribute("download"),"event.ics");
    assert.equal(reads.length,0);
    assert.ok(scriptUrls.length && scriptUrls.every(u=>!u.includes("#")));
    assert.equal(await localButton.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(12, 34, 56)");
    await page.waitForFunction(()=>getComputedStyle(document.querySelector("#local calendarizer-io").shadowRoot.querySelector("button")).fontSize==="21px");
    await localButton.click();
    assert.equal(await local.locator("a").evaluate(el=>getComputedStyle(el).color),"rgb(9, 88, 77)");
    assert.equal(await local.locator('[part=menu]').count(),1);
    assert.equal(await local.locator('[part=icon]').count(),1);

    await page.goto("http://site.calendarizer.test/test/embed.html?hosted=1");
    const host=page.locator("#remote calendarizer-io");
    await host.getByRole("status").waitFor();
    assert.match(await host.getByRole("status").textContent(),/Cargando/);
    assert.equal(await host.locator("a").count(),0);
    release();
    await host.locator("button").waitFor();
    assert.equal(param(await host.locator("a").getAttribute("href"),"text"),title);
    assert.equal(await host.getAttribute("theme"),"dark");
    assert.equal(await host.getAttribute("providers"),"google");
    const cancelled=page.locator("#cancelled calendarizer-io");
    assert.match(await cancelled.getByRole("status").textContent(),/cancelado/i);
    assert.equal(await cancelled.locator("a").count(),0);
    const unavailable=page.locator("#unavailable calendarizer-io");
    assert.match(await unavailable.getByRole("status").textContent(),/no disponible/i);
    assert.equal(await unavailable.locator("a").count(),0);
    assert.equal(reads.filter(u=>u==="https://cdn.calendarizer.test/public/events/evt_test").length,1);
    const script=await page.locator("#remote script").getAttribute("src");
    title="Taller jueves"; start="2026-12-03";
    await page.reload();
    assert.equal(await page.locator("#remote script").getAttribute("src"),script);
    assert.equal(param(await host.locator("a").getAttribute("href"),"dates"),"20261203/20261204");
    assert.equal(param(await host.locator("a").getAttribute("href"),"text"),title);
    await page.goto("http://site.calendarizer.test/test/browser.html");
    await page.waitForFunction(() => document.querySelector("#result").textContent !== "pending");
    assert.equal(await page.locator("#result").textContent(), "PASS");
    assert.deepEqual(errors,[]);
    console.log(await browser.version(), "PASS: offline, multiple fragments, CSS parts/external CSS, hosted load and edit, cancellation and outage");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
