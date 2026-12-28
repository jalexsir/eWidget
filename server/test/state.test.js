"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { writeFileSync } = require("node:fs");
const { nextState } = require("../src/state");
const { START, createWorld, makeConfig, makeCredentials } = require("../testing/world");

const reading = (level, checkedAt, changes) => ({ level, announcedAt: null, index: null, checkedAt, ...changes });
const online = (changes) => makeConfig({ credentials: makeCredentials(), ...changes });
const levels = ({ sent }) => sent.map(({ data }) => data.level);

test("час оголошення й відбою", () => {
  const none = nextState(null, reading("none", 100));
  assert.equal(none.since, 100);
  const still = nextState(none, reading("none", 200));
  assert.equal(still.since, 100);
  const red = nextState(still, reading("red", 300, { announcedAt: 250 }));
  assert.equal(red.since, 250);
  assert.equal(nextState(red, reading("red", 400, { announcedAt: 260 })).since, 250);
  assert.equal(nextState(red, reading("red", 400, { announcedAt: 390 })).since, 390, "пропущений відбій");
  assert.equal(nextState(red, reading("none", 500)).since, 500);
});

test("старіша відповідь не змінює стану", () => {
  const saved = nextState(null, reading("red", 1000, { index: 7 }));
  assert.equal(nextState(saved, reading("none", 999, { index: 8 })), null);
  assert.equal(nextState(saved, reading("none", 1500, { index: 6 })), null);
  assert.equal(nextState(saved, reading("none", 61_000, { index: 1 })).level, "none", "дзеркало перезапустилося");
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
