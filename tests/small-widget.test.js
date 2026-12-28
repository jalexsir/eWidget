"use strict";
// Квадратний віджет: стани Q01–Q09 із specs/002-compact-widgets/contracts/widget-sizes.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const run = (clock, body, options = {}) =>
  runWidget({ now: at(clock), parameter: "4.2", family: "small", respond: () => ({ body }), ...options });
const canvas = ({ widget }) => widget.children[0];
const corners = (result) => {
  const rows = canvas(result).children;
  return [rows[0], rows.at(-1)].map((row) => row.children.filter((child) => child.type !== "spacer").map((child) => (child.text ? child.text.replace(/^v\d+\.\d\d$/, "версія") : "значок")));
};

function findText(node, text) {
  if (node.type === "text" && node.text === text) return node;
  for (const child of node.children ?? []) {
    const found = findText(child, text);
    if (found) return found;
  }
  return null;
}

test("Q01 і Q02: центр і кути", async () => {
  const on = await run("10:10", data.today("17:00-20:30"));
  assert.deepEqual(on.texts, ["4.2", "Є світло", "17:00–20:30", "через 6г 50хв", "10:10"]);
  assert.deepEqual(corners(on), [["значок", "4.2"], ["версія", "10:10"]]);
  assert.deepEqual((await run("10:10", data.typical)).texts, ["4.2", "Відсутнє", "09:00–11:30", "ще 1г 20хв", "10:10"]);
});

test("Q03: без відключень", async () => {
  assert.deepEqual((await run("10:10", data.empty)).texts, ["4.2", "Є світло", "до кінця дня", "без відключень", "10:10"]);
});

test("Q04: «Зараз буде» та «Можливо»", async () => {
  const files = new Map();
  await run("15:10", data.today("15:00-18:00"), { files });
  assert.deepEqual((await run("16:59", data.today("15:00-17:00"), { files })).texts, ["4.2", "Зараз буде", "15:00–17:00", "ще 1хв", "16:59"]);
  assert.ok((await run("10:10", data.today("10:00-12:00/2"))).texts.includes("Можливо"));
});

test("Q05 і Q06: значок тривоги в куті, решта лишається", async () => {
  for (const level of ["red", "yellow"]) {
    const result = await run("10:10", data.typical, { config: { ALERT_PREVIEW: level } });
    assert.deepEqual(corners(result), [["значок", "4.2"], ["значок", "10:10"]]);
    assert.ok(result.texts.includes("Відсутнє"));
    const { textColor } = findText(result.widget, "09:00–11:30");
    if (level === "red") assert.equal(textColor.hex, "FF3B30");
    else assert.deepEqual([textColor.light.hex, textColor.dark.hex], ["000000", "FFD60A"]);
  }
});

test("Q07: зміна завтра", async () => {
  assert.deepEqual((await run("16:41", data.twoDays([], ["05:30-07:00"]))).texts, ["4.2", "Є світло", "05:30–07:00", "через 12г 49хв", "завтра", "16:41"]);
  assert.ok((await run("22:10", data.twoDays(["22:00-24:00"], ["00:00-02:00"]))).texts.includes("до завтра"));
});

test("Q08 і Q09: повідомлення без кільця", async () => {
  const noQueue = await run("10:10", null, { parameter: "" });
  assert.ok(noQueue.texts.includes("Вкажіть чергу або адресу"));
  const offline = await run("10:10", null, { respond: () => ({ error: "offline" }) });
  assert.ok(offline.texts.includes("Не вдалося отримати дані") && offline.texts.includes("4.2"));
  assert.ok(!offline.texts.includes("Є світло"));
  const alarm = await run("10:10", null, { respond: () => ({ error: "offline" }), config: { ALERT_PREVIEW: "red" } });
  assert.equal(corners(alarm)[1][0], "значок");
  for (const result of [noQueue, offline, alarm]) assert.equal(canvas(result).backgroundImage, undefined);
});

test("шапки, смуги й зайвих текстів немає", async () => {
  const files = new Map();
  await run("09:00", data.today("17:00-20:30"), { files });
  const { widget, text } = await run("10:10", data.typical, { files });
  assert.doesNotMatch(text, /Всього|Змінено|З \d|Сьогодні|черга|—/);
  assert.equal(widget.children.length, 1);
  assert.equal(canvas({ widget }).backgroundGradient, undefined);
});

test("кільце: 48 рисочок, кольори й кути", async () => {
  const { api } = await loadWidget();
  const { today } = api.parseSchedule(data.today("00:30-01:00", "12:00-12:30", "13:00-13:30", "20:00-21:00/2"), "4.2", "2026-12-25");
  const ring = api.ringSegments({ rows: [today] });
  assert.equal(ring.length, 48);
  assert.deepEqual(ring.map((item) => item.angle).slice(0, 3), [0, 7.5, 15]);
  assert.deepEqual(ring.filter((item) => item.hex === "000000").map((item) => item.slot), [1, 24, 26]);
  assert.deepEqual(ring.filter((item) => item.hex === "FFB020").map((item) => item.slot), [40, 41]);
});

const ringOf = async (clock, body = data.empty) => canvas(await run(clock, body)).backgroundImage;
// Середина фігури відносно центру кільця, у частках сторони.
const middleOf = ({ points }, { size }) => ["x", "y"].map((axis) => {
  const values = points.map((point) => point[axis]);
  return (Math.min(...values) + Math.max(...values)) / 2 / size.width - 0.5;
});

test("довгі рисочки 00, 06, 12 і 18 годин стоять рівно й подовжені всередину", async () => {
  const image = await ringOf("10:10");
  const radii = ({ points }) => points.map(({ x, y }) => Math.hypot(x - image.size.width / 2, y - image.size.width / 2) * 155 / image.size.width);
  const ticks = image.shapes.slice(0, 48);
  assert.deepEqual(ticks.flatMap((tick, slot) => (Math.min(...radii(tick)) < 54 ? [slot] : [])), [0, 12, 24, 36]);
  for (const tick of ticks) assert.ok(Math.max(...radii(tick)) < 65.5);
  [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach((expected, i) => {
    const middle = middleOf(ticks[i * 12], image);
    assert.deepEqual(middle.map((value) => (Math.abs(value) < 1e-9 ? 0 : Math.sign(value))), expected);
  });
});

test("на довгій рисочці вказівником стає вона сама", async () => {
  for (const [clock, slot] of [["00:00", 0], ["00:20", 0], ["06:10", 12], ["12:15", 24], ["18:29", 36], ["23:59", 0]]) {
    const { shapes } = await ringOf(clock);
    assert.equal(shapes.length, 48, clock);
    assert.deepEqual(shapes.flatMap(({ hex }, i) => (hex === "34D058" ? [i] : [])), [slot], clock);
  }
});

test("між довгими рисочками вказує видовжений трикутник", async () => {
  for (const [clock, expected] of [["03:15", [1, -1]], ["08:09", [1, 1]], ["11:50", [1, 1]], ["16:00", [-1, 1]], ["21:30", [-1, -1]]]) {
    const image = await ringOf(clock);
    assert.equal(image.shapes.length, 49, clock);
    const { points, hex } = image.shapes.at(-1);
    assert.equal(hex, "34D058");
    assert.deepEqual(middleOf({ points }, image).map(Math.sign), expected, clock);
    const [tip, a, b] = points;
    const length = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    assert.ok(length(tip, a) > 1.4 * length(a, b), clock);
  }
});

test("стан і час зміни такі самі, як у середньому", async () => {
  for (const body of [data.typical, data.empty, data.today("17:00-20:30"), data.today("10:00-12:00/2")]) {
    for (const clock of ["08:15", "10:10", "19:10", "22:40"]) {
      const small = (await run(clock, body)).texts;
      const medium = (await run(clock, body, { family: "medium" })).texts;
      assert.ok(medium.includes(small[1]), small[1]);
      if (small.length === 5 && /:/.test(small[2])) for (const time of small[2].split("–")) assert.ok(medium.includes(time), time);
    }
  }
});
