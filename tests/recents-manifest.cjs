// Run after the Android Release build with node tests/recents-manifest.cjs.
// Check MAUI's merged manifest, including attributes inherited by task activities.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");

const obj = join(__dirname, "../src/QuoVadis/obj/Release/net11.0-android");
const manifest = readFileSync(join(obj, "android/AndroidManifest.xml"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
const pkg = "com.lolliesoft.quovadis";
const schemes = [
  "ocean_blue", "dark_plum", "soft_blush", "deep_teal", "midnight_blue", "royal_purple",
  "forest_green", "sage_cream", "charcoal_gold", "terracotta", "cyber_yellow", "neon_synth"
];
const attrs = tag => Object.fromEntries([...tag.matchAll(/android:(\w+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const app = attrs(manifest.match(/<application\s[^>]*>/)[0]);

test("Weekly lists registers one private home-screen receiver and all four list controls", () => {
  const widgets = [...manifest.matchAll(/<receiver\s([^>]+)>([\s\S]*?)<\/receiver>/g)]
    .filter(m => attrs(m[1]).name === pkg + ".WeeklyListsWidget");
  assert.equal(widgets.length, 1);
  assert.equal(attrs(widgets[0][1]).exported, "false");
  assert.match(widgets[0][2], /android\.appwidget\.action\.APPWIDGET_UPDATE/);
  assert.match(widgets[0][2], /@xml\/weekly_lists14_info/);
  const resources = readFileSync(join(obj, "R.txt"), "utf8");
  for (const id of ["weekly_lists14", "list14_phone", "list14_email", "list14_tasks", "list14_notes"])
    assert.ok(resources.includes("int id " + id + " "), "Missing widget control " + id);
  assert.ok(resources.includes("int xml weekly_lists14_info "));
});
// In the generated XML, activity and alias elements are siblings and may be self-closing.
const components = [...manifest.matchAll(/<(activity-alias|activity)\s([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g)]
  .map(([, kind, tag, body = ""]) => ({
    kind, ...attrs(tag), filters: body.match(/<intent-filter\b[^>]*>[\s\S]*?<\/intent-filter>/g) || []
  }));
const filters = components.flatMap(component => component.filters.map(xml => ({ component, xml })));

test("only the twelve colour aliases launch the app, with Ocean Blue enabled by default", () => {
  const launchers = filters.filter(f => f.xml.includes('"android.intent.category.LAUNCHER"'));
  assert.equal(launchers.length, schemes.length);
  assert.equal(launchers.filter(f => f.component.enabled !== "false").length, 1);
  for (const scheme of schemes) {
    const alias = scheme === "ocean_blue" ? "crc643a3dd15664f70c6c.MainActivity" : pkg + ".launcher." + scheme;
    const match = launchers.find(f => f.component.name === alias);
    assert.ok(match, "Missing launcher " + alias);
    assert.match(match.xml, /"android\.intent\.action\.MAIN"/);
    assert.equal(match.component.kind, "activity-alias");
    assert.equal(match.component.exported, "true", alias);
    assert.equal(match.component.enabled !== "false", scheme === "ocean_blue", alias);
    assert.equal(match.component.targetActivity, pkg + ".LauncherActivity", alias);
    assert.equal(match.component.icon, "@drawable/launcher_" + scheme, alias);
  }
});

test("Recents uses matching task icons and each colour has its own compiled artwork", () => {
  const resources = readFileSync(join(obj, "R.txt"), "utf8");
  const drawables = new Set([...resources.matchAll(/^int drawable (\w+) /gm)].map(m => m[1]));
  const images = new Set();
  const activities = components.filter(c => c.kind === "activity");
  assert.equal(activities.filter(c => c.name.startsWith(pkg + ".task.")).length, schemes.length - 1);
  for (const scheme of schemes) {
    const defaultRoot = scheme === "ocean_blue";
    const suffix = scheme.replace(/(?:^|_)([a-z])/g, (_, first) => first.toUpperCase());
    const name = pkg + (defaultRoot ? ".MainActivity" : ".task." + suffix);
    const roots = activities.filter(c => c.name === name);
    assert.equal(roots.length, 1, name);
    const [root] = roots;
    if (!defaultRoot) assert.equal(root.exported, "false", name);
    const drawable = "launcher_" + scheme;
    assert.equal(root.icon ?? app.icon, "@drawable/" + drawable, name);
    assert.equal(root.roundIcon ?? app.roundIcon, "@drawable/" + drawable, name);
    assert.ok(drawables.has(drawable), "Missing resource " + drawable);
    const png = readFileSync(join(obj, "res/drawable-xxxhdpi", drawable + ".png"));
    images.add(createHash("sha256").update(png).digest("hex"));
  }
  assert.equal(images.size, schemes.length, "Each colour needs distinct artwork");
});

test("Android sharing offers one PlanMyWeek destination", () => {
  const shares = filters.filter(f => f.xml.includes('"android.intent.action.SEND"'));
  assert.equal(shares.length, 1, "Duplicate or missing SEND filter");
  assert.equal(shares[0].component.exported, "true");
  assert.match(shares[0].xml, /android:mimeType="text\/plain"/);
});
