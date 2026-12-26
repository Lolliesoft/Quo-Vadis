// Capture real prototype screens in the desktop phone surround.
// Usage: node tests/screens.cjs [scale] [output directory]
const { chromium } = require("playwright-core");
const { resolve, join } = require("node:path");
const { pathToFileURL } = require("node:url");

const html = pathToFileURL(resolve(__dirname, "../Planner-2027.html"));
const scale = Number(process.argv[2] || 2);
const output = resolve(__dirname, "..", process.argv[3] || "mockups");

async function capture(browser, name, views) {
  const portrait = views.length > 1;
  const width = portrait ? 1040 : 1500;
  const height = portrait ? 1060 : 820;
  const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor:scale});
  const gallery = [];
  for (const [hash, edit] of views) {
    // A fresh load ensures each capture has its own session.
    await page.goto("about:blank");
    await page.goto(html.href + "#" + hash);
    await page.addStyleTag({content: `
      .viewer{display:none}
      body{display:flex;gap:55px;justify-content:center;align-items:center}
      :root{--size:${portrait ? 938 : 1360}px}
    `});
    await page.evaluate(() => dispatchEvent(new Event("resize")));
    if (edit) {
      await page.locator('[data-action="edit/' + edit + '"]').click();
      await page.locator("#sheet h2 button").focus();
      await page.evaluate(() => {
        document.activeElement.blur();
        // The current value is a property. Preserve it when serializing both screens.
        for (const field of document.querySelectorAll("#sheet input, #sheet textarea")) {
          field.defaultValue = field.value;
        }
      });
    }
    await page.evaluate(() => document.fonts.ready);
    gallery.push(await page.locator("#device").evaluate(el => el.outerHTML));
  }
  if (portrait) await page.evaluate(pair => {
    // Use separate shadow roots so each snapshot keeps its own IDs.
    const css = document.querySelector("style").textContent;
    const icons = document.querySelector(".symbols").outerHTML;
    document.querySelector("#device").remove();
    for (const markup of pair) {
      const host = document.createElement("div");
      host.className = "portrait";
      host.style.setProperty("--size", "938px");
      const shadow = host.attachShadow({mode:"open"});
      shadow.innerHTML = "<style>" + css + "</style>" + icons + '<div class="portrait" style="--size:938px">' + markup + "</div>";
      document.body.append(host);
    }
  }, gallery);
  await page.screenshot({path: join(output, name + ".png"), animations:"disabled"});
  await page.close();
  console.log("Captured " + name);
}

(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || "chrome"});
  try {
    await capture(browser, "week", [[""]]);
    await capture(browser, "week-with-entries", [["ink"]]);
    await capture(browser, "anno-planning", [["year"]]);
    await capture(browser, "portrait", [["portrait&ink"], ["portrait&ink&right"]]);
    await capture(browser, "year-portrait", [["portrait&year"], ["portrait&year&second"]]);
    await capture(browser, "writing", [["portrait&ink","2027-11-10/10:30"], ["portrait&ink&right","2027-11-08/note2"]]);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
