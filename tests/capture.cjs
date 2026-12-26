// node tests/capture.cjs preview.png [width] [height] [scale] ['#hash']
// Requires playwright-core and Chrome. Set BROWSER_CHANNEL=chromium for Playwright's Chromium.
const { chromium } = require("playwright-core");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

async function capture(args) {
  const [path, w = 390, h = 844, scale = 2] = args.filter(arg => !arg.startsWith("#"));
  if (!path) throw new Error("Provide a screenshot output path, e.g. preview.png");
  const url = pathToFileURL(resolve(__dirname, "../index.html"));
  url.hash = args.find(arg => arg.startsWith("#")) || "";
  const channel = process.env.BROWSER_CHANNEL || "chrome";
  const browser = await chromium.launch({ headless: true, channel });
  try {
    const page = await browser.newPage({
      viewport: { width: Number(w), height: Number(h) },
      deviceScaleFactor: Number(scale),
      reducedMotion: "reduce"
    });
    function report(message) {
      console.error(message);
      process.exitCode = 1;
    }
    page.on("pageerror", report);
    page.on("console", msg => {
      if (msg.type() === "error") report(msg.text());
    });
    page.on("requestfailed", req => report(req.url() + " " + req.failure()?.errorText));
    await page.goto(url.href);
    await page.evaluate(async () => {
      await document.fonts.ready;
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    });
    await page.screenshot({ path, animations: "disabled" });
    console.log(`Saved ${path} (${w} x ${h} at ${scale}x)`);
  } finally {
    await browser.close();
  }
}

capture(process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
