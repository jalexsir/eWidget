"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHealth } = require("../src/health");
const { createWorld, makeConfig } = require("../testing/world");

const MINUTE = 60_000;
function make(changes) {
  const time = { now: 1_000_000 };
  return { time, health: createHealth({ cities: ["if", "kyiv"], webhookExpected: true, fcmEnabled: true, now: () => time.now, ...changes }) };
}
const alive = (health) => { health.checked("if", "mirror"); health.checked("kyiv", "mirror"); };

test("усе працює", () => {
  const { time, health } = make();
  alive(health);
  health.event();
  time.now += 4000;
  assert.deepEqual(health.report(), { status: "ok", mirror: { if: 4, kyiv: 4 }, source: { if: "mirror", kyiv: "mirror" }, webhook: { lastEvent: 4, missed: 0, trusted: false, corrected: 0 }, fcm: "ok" });
});

test("місто не підтверджено понад 2 хвилини або FCM не приймає — down", () => {
  const { time, health } = make();
  assert.equal(health.report().status, "ok", "щойно запущено");
  time.now += 2 * MINUTE + 1;
  health.checked("if", "mirror");
  assert.equal(health.report().status, "down");
  health.checked("kyiv", "mirror");
  assert.equal(health.report().status, "ok");
  health.fcm(false);
  assert.equal(health.report().status, "down");
  health.fcm(true);
  assert.equal(health.report().status, "ok");
});

test("три зміни поспіль без події — degraded; подія до або після зміни скидає лік", () => {
  const { time, health } = make();
  const changeAlone = () => { health.changed(); time.now += 3 * MINUTE; alive(health); };
  changeAlone();
  changeAlone();
  assert.deepEqual([health.report().status, health.report().webhook.missed], ["ok", 2]);
  changeAlone();
  assert.equal(health.report().status, "degraded");
  health.changed();
  time.now += MINUTE;
  health.event();
  alive(health);
  assert.deepEqual([health.report().status, health.report().webhook.missed], ["ok", 0]);
});

test("без підписки пропущені події не є збоєм", () => {
  const { time, health } = make({ webhookExpected: false });
  for (let i = 0; i < 4; i++) { health.changed(); time.now += 3 * MINUTE; }
  alive(health);
  assert.equal(health.report().status, "ok");
});

test("діє запасне джерело — degraded", async () => {
  const world = createWorld(makeConfig({ alarmKey: "key" }));
  world.mirrorStatus = 503;
  world.now += 61_000;
  await world.service.check("if", "planned");
  assert.equal(world.service.health.report().status, "degraded");
  assert.deepEqual(world.service.health.report().source, { if: "official", kyiv: null });
  world.mirrorStatus = 200;
  await world.service.check("if", "planned");
  assert.equal(world.service.health.report().status, "ok");
});

test("журнал показує подію webhook і те, що виявило зміну", async () => {
  const world = createWorld();
  await world.service.check("kyiv", "planned");
  world.now += 10_000;
  world.set("31", "red");
  await world.service.onEvent(["kyiv"]);
  world.now += 10_000;
  world.set("31", "none");
  await world.service.check("kyiv", "planned");
  assert.ok(world.logs.includes("webhook: подія для kyiv"));
  assert.ok(world.logs.some((line) => /^kyiv: red .*джерело mirror, виявлено через webhook$/.test(line)));
  assert.ok(world.logs.some((line) => /^kyiv: none .*джерело mirror, виявлено плановою перевіркою$/.test(line)));
});
