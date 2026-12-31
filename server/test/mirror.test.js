"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createMirror, parseAlert, parseRegions } = require("../src/mirror");
const { START, createWorld, makeConfig } = require("../testing/world");

const vectors = JSON.parse(readFileSync(join(__dirname, "../../android/core/src/test/resources/vectors/alert.json"), "utf8"));
const mirrorOf = (world, changes) => createMirror({ config: makeConfig(changes), fetch: world.fetch, now: () => world.now });

for (const { name, input, expected } of vectors.cases) {
  test(`рівень як в eWidget.js: ${name}`, () => {
    const age = Number(Object.entries(input.headers).find(([key]) => key.toLowerCase() === "x-snapshot-age")?.[1] ?? 0);
    const parse = () => parseAlert({ status: input.status, age, body: input.body });
    if (expected.error) assert.throws(parse);
    else assert.deepEqual(parse(), { level: expected.level ?? "none", announcedAt: expected.announcedAt });
  });
}

test("час перевірки враховує вік знімка", async () => {
  const world = createWorld();
  world.age = 4;
  const reading = await mirrorOf(world).read("kyiv");
  assert.equal(reading.checkedAt, START - 4000);
  assert.equal(reading.index, 1);
  assert.equal(world.requests[0].url, "https://mirror.test/31");
});

test("події не забирають частку планових перевірок", async () => {
  const world = createWorld();
  const mirror = mirrorOf(world, { mirrorBudget: 40 });
  for (let i = 0; i < 100; i++) await mirror.read("if", "event");
  assert.equal(world.requests.length, 28);
  for (let i = 0; i < 20; i++) await mirror.read("if", "planned");
  assert.equal(world.requests.length, 40);
  world.now += 60_000;
  assert.ok(await mirror.read("if", "event"));
});

test("429: пауза за відповіддю, щонайменше хвилина", async () => {
  const world = createWorld();
  const mirror = mirrorOf(world);
  world.mirrorStatus = 429;
  world.mirrorBody = "retry in 90 seconds";
  await assert.rejects(mirror.read("if"), /429/);
  world.mirrorStatus = 200;
  world.now += 89_000;
  assert.equal(await mirror.read("if"), null);
  world.now += 1000;
  assert.ok(await mirror.read("if"));
});

test("запасне джерело: лише з ключем, після хвилини мовчання й раз на хвилину", async () => {
  const world = createWorld();
  world.mirrorStatus = 503;
  const mirror = mirrorOf(world, { alarmKey: "key" });
  await assert.rejects(mirror.read("kyiv"), /503/);
  world.now += 61_000;
  assert.equal((await mirror.read("kyiv")).source, "official");
  assert.equal(world.requests.at(-1).options.headers.Authorization, "key");
  world.now += 10_000;
  await assert.rejects(mirror.read("kyiv"), /503/);
  world.now += 55_000;
  assert.equal((await mirror.read("kyiv")).source, "official");
  // Дзеркалу ключ не надсилається ніколи.
  assert.ok(world.requests.filter(({ url }) => url.includes("mirror.test")).every(({ options }) => !options.headers.Authorization));

  const withoutKey = mirrorOf(world);
  world.now += 120_000;
  await assert.rejects(withoutKey.read("kyiv"), /503/);
});

test("рівень кожного регіону: район і область у відповіді для громади", async () => {
  const world = createWorld();
  world.set("68", "yellow", START - 2000);
  world.set("13", "red", START - 1000);
  const { level, announcedAt, regions } = await mirrorOf(world).read("if");
  assert.deepEqual([level, announcedAt], ["red", START - 1000]);
  assert.deepEqual(regions, {
    632: { level: "none", announcedAt: null }, 68: { level: "yellow", announcedAt: START - 2000 }, 13: { level: "red", announcedAt: START - 1000 },
  });
});

test("тривогу з невідомим регіоном зараховано громаді", () => {
  const alert = (regionId) => ({ regionId, type: "AIR", activeAlertLevels: [{ alertLevel: "Red", createdAt: "2026-12-25T08:00:00Z" }] });
  for (const id of [undefined, "777"]) {
    const { regions } = parseRegions({ status: 200, body: JSON.stringify([{ regionId: "632", activeAlerts: [alert(id)] }]), city: "if", list: false });
    assert.deepEqual(Object.values(regions).map(({ level }) => level).sort(), ["none", "none", "red"]);
    assert.equal(regions[632].level, "red");
  }
});

const officialOf = (world) => world.requests.filter(({ url }) => url.includes("ukrainealarm"));

test("офіційний API: не частіше одного запиту за 65 с на обидва міста", async () => {
  const world = createWorld();
  world.mirrorStatus = 503;
  const mirror = mirrorOf(world, { alarmKey: "key" });
  const times = [];
  const read = { if: 0, kyiv: 0 };
  for (let i = 0; i < 120; i++) {
    const city = i % 2 ? "kyiv" : "if";
    const before = officialOf(world).length;
    const reading = await mirror.read(city).catch(() => null);
    if (reading) read[city]++;
    if (officialOf(world).length > before) times.push(world.now);
    world.now += 5000;
  }
  assert.ok(times.length >= 7);
  assert.ok(times.every((at, i) => !i || at - times[i - 1] >= 65_000));
  assert.deepEqual(read, { if: times.length, kyiv: times.length });
  assert.ok(officialOf(world).every(({ url }) => url === "https://api.ukrainealarm.com/api/v3/alerts"));
});

test("офіційний API: тривога громади, району й області, але не чужа", async () => {
  for (const [region, city, other] of [["632", "if", "kyiv"], ["68", "if", "kyiv"], ["13", "if", "kyiv"], ["31", "kyiv", "if"]]) {
    const world = createWorld();
    world.mirrorStatus = 503;
    world.set(region, "yellow");
    const mirror = mirrorOf(world, { alarmKey: "key" });
    world.now += 61_000;
    const [mine, foreign] = await Promise.all([mirror.read(city), mirror.read(other)]);
    assert.deepEqual([mine.level, mine.announcedAt, foreign.level], ["yellow", START, "none"], region);
    assert.equal(mine.regions[region].level, "yellow");
    assert.equal(Object.values(mine.regions).filter(({ level }) => level !== "none").length, 1);
    assert.equal(officialOf(world).length, 1);
  }
});

test("офіційний API: 429 і порожній список — збій для обох міст, а не відбій", async () => {
  for (const change of [{ officialStatus: 429 }, { officialBody: "[]" }]) {
    const world = Object.assign(createWorld(), { mirrorStatus: 503 }, change);
    const mirror = mirrorOf(world, { alarmKey: "key" });
    world.now += 61_000;
    await assert.rejects(mirror.read("kyiv"), /429|порожній/);
    await assert.rejects(mirror.read("if"), /429|порожній/);
    assert.equal(officialOf(world).length, 1);
  }
});
