"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createMirror, parseAlert } = require("../src/mirror");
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
  world.now += 50_000;
  assert.equal((await mirror.read("kyiv")).source, "official");
  // Дзеркалу ключ не надсилається ніколи.
  assert.ok(world.requests.filter(({ url }) => url.includes("mirror.test")).every(({ options }) => !options.headers.Authorization));

  const withoutKey = mirrorOf(world);
  world.now += 120_000;
  await assert.rejects(withoutKey.read("kyiv"), /503/);
});
