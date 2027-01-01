"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { writeFileSync } = require("node:fs");
const { applyEvent, applySnapshot, createStore } = require("../src/state");
const { START, createWorld, makeConfig, makeCredentials } = require("../testing/world");

const reading = (level, checkedAt, { announcedAt = null, index = null } = {}) => ({ index, checkedAt, regions: { 31: { level, announcedAt } } });
const next = (saved, value) => applySnapshot(saved, value, ["31"])?.state ?? null;
const online = (changes) => makeConfig({ credentials: makeCredentials(), ...changes });
const levels = ({ sent }) => sent.map(({ data }) => data.level);

test("час оголошення й відбою", () => {
  const none = next(null, reading("none", 100));
  assert.equal(none.since, 100);
  const still = next(none, reading("none", 200));
  assert.equal(still.since, 100);
  const red = next(still, reading("red", 300, { announcedAt: 250 }));
  assert.equal(red.since, 250);
  assert.equal(next(red, reading("red", 400, { announcedAt: 260 })).since, 250);
  assert.equal(next(red, reading("red", 400, { announcedAt: 390 })).since, 390, "пропущений відбій");
  assert.equal(next(red, reading("none", 500)).since, 500);
});

test("старіша відповідь не змінює стану", () => {
  const saved = next(null, reading("red", 1000, { index: 7 }));
  assert.equal(next(saved, reading("none", 999, { index: 8 })), null);
  assert.equal(next(saved, reading("none", 1500, { index: 6 })), null);
  assert.equal(next(saved, reading("none", 61_000, { index: 1 })).level, "none", "дзеркало перезапустилося");
});

// Події: час у секундах від початку.
const S = 1000;
const IF = ["632", "68", "13"];
const calm = () => applySnapshot(null, snapshot({}, 100 * S), IF).state;
const snapshot = (alerts, at) => ({
  index: null, checkedAt: at, regions: Object.fromEntries(IF.map((id) => [id, alerts[id] ? { level: alerts[id][0], announcedAt: alerts[id][1] } : { level: "none", announcedAt: null }])),
});
const event = (saved, region, level, at, now = at) => applyEvent(saved, { region, level, at }, now, IF);

test("час відбою — час події, а не її отримання", () => {
  const red = event(calm(), "632", "red", 110 * S).state;
  const clear = event(red, "632", "none", 140 * S, 148 * S).state;
  assert.deepEqual([clear.level, clear.since, clear.checkedAt], ["none", 140 * S, 148 * S]);
  assert.equal(applySnapshot(clear, snapshot({}, 210 * S), IF).state.since, 140 * S, "звірка не змінює часу");

  let { state } = event(red, "68", "yellow", 120 * S);
  state = event(state, "68", "none", 150 * S, 151 * S).state;
  state = event(state, "632", "none", 140 * S, 152 * S).state;
  assert.deepEqual([state.level, state.since], ["none", 150 * S], "події прийшли не по черзі");

  const unknownStart = applySnapshot(calm(), snapshot({ 632: ["red", null] }, 145 * S), IF).state;
  assert.equal(event(unknownStart, "632", "none", 140 * S, 148 * S).state.since, 145 * S, "відбій не раніше за тривогу");
});

test("подія: відбій одного регіону не скасовує тривоги іншого", () => {
  let { state } = event(calm(), "632", "red", 110 * S);
  state = event(state, "68", "yellow", 120 * S).state;
  assert.deepEqual([state.level, state.since], ["red", 110 * S]);
  state = event(state, "68", "none", 130 * S).state;
  assert.deepEqual([state.level, state.since], ["red", 110 * S]);
  state = event(state, "632", "none", 140 * S).state;
  assert.deepEqual([state.level, state.since], ["none", 140 * S]);
});

test("подія: рівень міста знижується до рівня, що лишився", () => {
  let { state } = event(calm(), "68", "yellow", 110 * S);
  state = event(state, "632", "red", 120 * S).state;
  assert.deepEqual([state.level, state.since], ["red", 120 * S]);
  state = event(state, "632", "none", 130 * S).state;
  assert.equal(state.level, "yellow");
});

test("подія: старіша, повторна й давно відома дзеркалу не діють", () => {
  const { state } = event(calm(), "632", "red", 110 * S);
  assert.equal(event(state, "632", "none", 110 * S, 112 * S), null);
  assert.equal(event(state, "632", "none", 105 * S, 112 * S), null);
  assert.equal(event(state, "632", "red", 115 * S).state.since, 110 * S, "той самий рівень — та сама тривога");
  assert.equal(event(calm(), "632", "red", 40 * S, 101 * S), null, "знімок, зроблений через хвилину після події, точніший");
});

test("звірка: відсталий знімок не скасовує події 60 с, далі діє дзеркало", () => {
  const { state } = event(calm(), "632", "red", 110 * S);
  for (const at of [105, 120, 169]) {
    const held = applySnapshot(state, snapshot({}, at * S), IF);
    assert.deepEqual([held.state.level, held.corrected], ["red", []], String(at));
  }
  const over = applySnapshot(state, snapshot({}, 170 * S), IF);
  assert.equal(over.state.level, "none");
  assert.deepEqual(over.corrected, [{ region: "632", from: "red", to: "none" }]);
});

test("звірка: після підтвердження події звичайний відбій не є виправленням", () => {
  let { state } = event(calm(), "632", "red", 110 * S);
  state = applySnapshot(state, snapshot({ 632: ["red", 110 * S + 400] }, 175 * S), IF).state;
  assert.equal(state.since, 110 * S);
  assert.deepEqual(applySnapshot(state, snapshot({}, 900 * S), IF).corrected, []);
});

test("звірка: трохи інший час оголошення в дзеркалі — не нова тривога", () => {
  const { state } = event(calm(), "632", "red", 110 * S);
  assert.equal(applySnapshot(state, snapshot({ 632: ["red", 111 * S] }, 112 * S), IF).state.since, 110 * S);
});

test("звірка: тривога, оголошена після події, діє одразу; тривога до відбою — ні", () => {
  const cleared = event(event(calm(), "632", "yellow", 110 * S).state, "632", "none", 120 * S).state;
  assert.equal(applySnapshot(cleared, snapshot({ 632: ["yellow", 110 * S] }, 130 * S), IF).state.level, "none");
  assert.equal(applySnapshot(cleared, snapshot({ 632: ["red", 125 * S] }, 130 * S), IF).state.level, "red");
});

test("невідомі регіони: тривога діє, відбій чекає на звірку", () => {
  assert.equal(event(null, "68", "yellow", 110 * S).state.level, "yellow");
  const first = event(null, "68", "red", 110 * S);
  assert.equal(first.state.level, "red");
  const waiting = event(first.state, "68", "none", 120 * S);
  assert.deepEqual([waiting.state.level, waiting.uncertain], ["red", true]);
  assert.equal(applySnapshot(waiting.state, snapshot({}, 121 * S), IF).state.level, "none");
  assert.equal(event(null, "68", "none", 110 * S), null, "без жодної звірки стан невідомий");
});

test("час підтвердження завжди зростає, коли стан змінюється", () => {
  const { state } = event(calm(), "68", "yellow", 110 * S);
  const next_ = applySnapshot(state, snapshot({ 68: ["yellow", 110 * S], 632: ["red", 108 * S] }, 109 * S), IF).state;
  assert.equal(next_.level, "red");
  assert.ok(next_.checkedAt > state.checkedAt);
});

test("файл попередньої версії та давній файл: регіони невідомі до звірки", () => {
  const { stateFile } = makeConfig();
  const old = { level: "red", since: START, snapshotIndex: 5, checkedAt: START, published: `red:${START}` };
  writeFileSync(stateFile, JSON.stringify({ version: 1, cities: { if: old } }));
  const store = createStore({ file: stateFile, log: () => {}, now: () => START + 10_000 });
  const result = store.apply("if", { region: "632", level: "none", at: START + 9000 });
  assert.deepEqual([result.changed, result.uncertain, store.get("if").level], [false, true, "red"]);

  const known = { ...calm(), level: "red", checkedAt: START, snapshotAt: START, regions: { 632: { level: "red", since: START, eventAt: START, heldFrom: START }, 68: { level: "none", since: 0, eventAt: null, heldFrom: null }, 13: { level: "none", since: 0, eventAt: null, heldFrom: null } } };
  for (const [age, uncertain] of [[100_000, false], [130_000, true]]) {
    writeFileSync(stateFile, JSON.stringify({ version: 1, cities: { if: known } }));
    const reopened = createStore({ file: stateFile, log: () => {}, now: () => START + age });
    assert.equal(reopened.apply("if", { region: "632", level: "none", at: START + age }).uncertain, uncertain, String(age));
  }
});

test("тривога, зміна рівня й відбій надсилаються по одному разу", async () => {
  const world = createWorld(online());
  const { service } = world;
  for (const level of ["none", "yellow", "yellow", "red", "red", "none", "none"]) {
    world.now += 10_000;
    if (level !== world.levels[632][0]) world.set(632, level);
    await service.check("if", "planned");
    await world.settle("if");
  }
  assert.deepEqual(levels(world), ["yellow", "red", "none"]);
  assert.ok(world.sent.every(({ data }) => data.city === "if"));
});

test("збій або старий знімок не є відбоєм", async () => {
  const world = createWorld(online());
  world.set(31, "red");
  await world.service.check("kyiv", "planned");
  await world.settle("kyiv");
  world.set(31, "none");
  for (const break_ of [() => { world.mirrorStatus = 503; }, () => { world.mirrorStatus = "offline"; }, () => { world.mirrorStatus = 200; world.age = 121; }]) {
    break_();
    world.now += 5000;
    assert.equal(await world.service.check("kyiv", "planned"), false);
    assert.equal(world.service.store.get("kyiv").level, "red");
  }
  assert.deepEqual(levels(world), ["red"]);
});

test("після перезапуску надсилається лише різниця", async () => {
  const config = online();
  const world = createWorld(config);
  world.set(31, "red");
  await world.service.check("kyiv", "planned");
  await world.settle("kyiv");
  world.now += 60_000;
  world.service = world.create();
  await world.service.check("kyiv", "planned");
  await world.settle("kyiv");
  assert.deepEqual(levels(world), ["red"]);
  world.set(31, "none");
  world.now += 60_000;
  world.service = world.create();
  await world.service.check("kyiv", "planned");
  await world.settle("kyiv");
  assert.deepEqual(levels(world), ["red", "none"]);
});

test("без файлу або з пошкодженим файлом надсилається лише активна тривога", async () => {
  for (const damage of [false, true]) {
    const config = online();
    if (damage) writeFileSync(config.stateFile, "{\"cities\":{\"if\":{\"level\":\"blue\"");
    const world = createWorld(config);
    world.set(632, "yellow");
    await world.service.check("if", "planned");
    await world.service.check("kyiv", "planned");
    await world.settle("if");
    await world.settle("kyiv");
    assert.deepEqual(world.sent.map(({ data }) => `${data.city}:${data.level}`), ["if:yellow"]);
  }
});

test("після збою FCM надсилається найновіший стан", async () => {
  const world = createWorld(online());
  world.fcmStatus = 503;
  world.set(632, "red");
  world.onPause = async () => {
    if (world.pauses.length !== 3) return;
    world.set(632, "none");
    await world.service.check("if", "planned");
    world.fcmStatus = 200;
  };
  await world.service.check("if", "planned");
  await world.settle("if");
  assert.deepEqual(world.pauses, [1000, 2000, 4000]);
  assert.deepEqual(levels(world), ["none"]);
  assert.equal(world.service.health.report().fcm, "ok");
});
