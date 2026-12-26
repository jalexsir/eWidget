"use strict";
// Номер версії: research.md, R11.
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { runWidget, at } = require("./helpers/load-widget");
const { textsOf } = require("./helpers/scriptable-mock");
const { realModule } = require("./helpers/load-loader");
const states = require("../tools/preview-states");
const schedule = require("./fixtures/schedule");

const plain = (text) => text.replace(/\r\n/g, "\n");
const source = plain(realModule());
const numberOf = (text) => /^\/\/ eWidget module api=\d+ version=(\d+\.\d\d)\n/.exec(text)?.[1] ?? null;
const VERSION = /^const VERSION = "([^"]+)";$/m.exec(source)?.[1];

test("номер у першому рядку дорівнює VERSION", () => {
  assert.match(VERSION, /^\d+\.\d\d$/);
  assert.equal(numberOf(source), VERSION);
});

test("змінений модуль має більший номер, ніж у main", (t) => {
  let published;
  try {
    published = plain(execFileSync("git", ["show", "origin/main:eWidget.js"], {
      cwd: path.join(__dirname, ".."), encoding: "utf8", maxBuffer: 1 << 24, stdio: ["ignore", "pipe", "ignore"],
    }));
  } catch (error) {
    return t.skip("немає origin/main");
  }
  const before = numberOf(published);
  if (!before) return t.skip("у main ще немає номера версії");
  if (published === source) return undefined;
  assert.ok(Number(VERSION) > Number(before),
    `eWidget.js змінено, а номер лишився ${VERSION} (у main ${before}). Збільште його на 0.01 у першому рядку та у VERSION.`);
  return undefined;
});

// ---------- Номер на віджеті ----------

const label = ` (v${VERSION})`;
const respond = () => ({ body: schedule.typical });
const show = (options) => runWidget({ now: at("10:10"), parameter: "4.2", respond, ...options });
const mentions = ({ widget }) => textsOf(widget).filter((text) => text.includes(VERSION));

test("середній: після черги або групи", async () => {
  // Номер стоїть у тому самому рядку, але дрібніший за підпис.
  const caption = ({ widget }) => widget.children[0].children[1].children[1].children.filter((item) => item.type === "text");
  for (const options of [{}, { respond: () => ({ error: "offline" }) }]) {
    const result = await show(options);
    assert.deepEqual(mentions(result), [label]);
    const [place, version] = caption(result);
    assert.deepEqual([place.text, version.text], ["черга 4.2", label]);
    assert.ok(version.font.size < place.font.size);
  }
  let kyiv = 0;
  for (const [, build] of states.kyiv({ at })) {
    const result = await build((options) => runWidget(options));
    if (!mentions(result).length) continue; // тривога або немає місця
    const [place, version] = caption(result);
    assert.match(place.text, /^група /);
    assert.equal(version.text, label);
    kyiv += 1;
  }
  assert.ok(kyiv);
});

test("квадратний: лівий нижній кут", async () => {
  for (const options of [{}, { respond: () => ({ error: "offline" }) }]) {
    const result = await show({ family: "small", ...options });
    assert.deepEqual(mentions(result), [`v${VERSION}`]);
    const bottom = result.widget.children[0].children.at(-1);
    assert.equal(bottom.children[0].text, `v${VERSION}`);
  }
});

test("номера немає під час тривоги, без місця та на екрані блокування", async () => {
  for (const family of ["medium", "small"]) {
    assert.deepEqual(mentions(await show({ family, config: { ALERT_PREVIEW: "red" } })), []);
    assert.deepEqual(mentions(await show({ family, parameter: "" })), []);
  }
  for (const family of ["accessoryCircular", "accessoryRectangular"]) assert.deepEqual(mentions(await show({ family })), []);
});
