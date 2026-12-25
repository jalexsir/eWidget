"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

const run = (clock, body, options = {}) =>
  runWidget({ now: at(clock), parameter: "4.2", family: "accessoryCircular", respond: () => ({ body }), ...options });
const image = ({ widget }) => widget.children[0].image;
const shapesKey = (result, first = 0) => JSON.stringify(image(result).shapes.slice(first));

test("одне зображення потрібного розміру зі стандартним тлом", async () => {
  for (const [width, height, size] of [[375, 812, 72], [390, 844, 72], [402, 874, 72], [414, 896, 76], [430, 932, 76], [440, 956, 76]]) {
    const { widget } = await run("10:10", data.typical, { screen: { width, height } });
    assert.equal(widget.children.length, 1);
    assert.deepEqual([widget.children[0].imageSize.width, widget.children[0].imageSize.height], [size, size]);
    assert.equal(widget.addAccessoryWidgetBackground, true);
  }
});

test("C01, C02, C03: значок і час найближчої зміни", async () => {
  const on = await run("10:10", data.today("17:00-20:30"));
  const off = await run("10:10", data.today("09:00-11:30"));
  const clear = await run("10:10", data.empty);
  assert.deepEqual([on.texts, off.texts, clear.texts], [["17:00"], ["11:30"], []]);
  // Після 48 поділок і позначки часу йде значок.
  assert.equal(image(on).shapes.length, 50);
  assert.equal(image(off).shapes.length, 52); // дві частини блискавки та риска
  assert.equal(image(clear).shapes.length, 50);
});

test("C04 і C05: «зараз» і знак питання", async () => {
  const files = new Map();
  await run("15:10", data.today("15:00-18:00"), { files });
  assert.deepEqual((await run("16:59", data.today("15:00-17:00"), { files })).texts, ["зараз"]);
  assert.deepEqual((await run("10:10", data.today("10:00-12:00/2"))).texts, ["?", "12:00"]);
});

test("C06 і C07: значки тривоги різні за формою", async () => {
  const body = data.today("17:00-20:30");
  const [plain, red, yellow] = await Promise.all([null, "red", "yellow"].map((level) => run("10:10", body, { config: { ALERT_PREVIEW: level } })));
  for (const result of [red, yellow]) assert.deepEqual(result.texts, ["17:00"]);
  assert.equal(new Set([plain, red, yellow].map((result) => shapesKey(result, 49))).size, 3);
});

test("C08 і C09: повідомлення без кільця", async () => {
  const noQueue = await run("10:10", null, { parameter: "" });
  const offline = await run("10:10", null, { respond: () => ({ error: "offline" }) });
  assert.deepEqual([noQueue.texts, offline.texts], [["черга", "?"], ["немає", "даних"]]);
  assert.equal(image(offline).shapes.length, 0);
  const alarm = await run("10:10", null, { respond: () => ({ error: "offline" }), config: { ALERT_PREVIEW: "red" } });
  assert.deepEqual(alarm.texts, ["—:—"]);
  assert.equal(image(alarm).shapes.length, 1);
  const { env, widget } = await run("10:10", data.typical, { config: { ALERT_PREVIEW: "невідома" } });
  assert.ok(widget && env.completed);
});

test("кільце: 48 поділок, стилі й кути", async () => {
  const { api } = await loadWidget();
  const { today } = api.parseSchedule(data.today("00:30-01:00", "12:00-12:30", "13:00-13:30", "20:00-21:00/2"), "4.2", "2026-12-25");
  const ring = api.ringSegments(today.cells);
  assert.equal(ring.length, 48);
  assert.deepEqual(ring.map((item) => item.angle).slice(0, 3), [0, 7.5, 15]);
  assert.deepEqual(ring.filter((item) => item.state === "off").map((item) => item.slot), [1, 24, 26]);
  assert.deepEqual(ring.filter((item) => item.state === "possible").map((item) => item.slot), [40, 41]);
  const [on, off] = [ring[0], ring[1]];
  assert.ok(off.outer - off.inner > on.outer - on.inner);
  assert.notEqual(off.hex, on.hex);
});

test("позначка часу: північ угорі, далі за годинниковою стрілкою", async () => {
  const direction = async (clock) => {
    const { points } = image(await run(clock, data.empty)).shapes[48];
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length - 36;
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length - 36;
    return [Math.abs(x) < 0.1 ? 0 : Math.sign(x), Math.abs(y) < 0.1 ? 0 : Math.sign(y)];
  };
  assert.deepEqual(await direction("00:00"), [0, -1]);
  assert.deepEqual(await direction("06:00"), [1, 0]);
  assert.deepEqual(await direction("12:00"), [0, 1]);
  assert.deepEqual(await direction("18:00"), [-1, 0]);
});

test("усе в межах круга й непрозорими відтінками сірого", async () => {
  for (const [width, height, size] of [[375, 812, 72], [440, 956, 76]]) {
    for (const level of [null, "red", "yellow"]) {
      const { shapes } = image(await run("10:10", data.typical, { screen: { width, height }, config: { ALERT_PREVIEW: level } }));
      for (const { points, hex, alpha } of shapes) {
        assert.equal(alpha, 1);
        assert.match(hex, /^(..)\1\1$/);
        for (const { x, y } of points) assert.ok(Math.hypot(x - size / 2, y - size / 2) <= size / 2 - 0.9);
      }
    }
  }
});

test("стан такий самий, як у середньому", async () => {
  for (const clock of ["08:15", "10:10", "12:10", "19:10"]) {
    const circular = (await run(clock, data.typical)).texts;
    const { texts } = await run(clock, data.typical, { family: "medium" });
    const [from, to] = texts.filter((text) => /^\d\d:00$|^\d\d:30$/.test(text));
    assert.deepEqual(circular, [texts.includes("Відсутнє") ? to : from]);
  }
});
