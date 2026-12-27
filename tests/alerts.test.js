"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/alerts");

// Послідовні перевірки тривоги зі спільними файлами.
function phone(settings = { alertsKey: "" }) {
  const files = new Map();
  return async (clock, answer, options = {}) => {
    const [hours, seconds = "00"] = clock.split("+");
    const now = at(hours) + Number(seconds) * 1000;
    const reply = (value) => (value === "offline" ? { error: "offline" } : value?.status ? value : { body: value });
    // { mirror, official } задає різні відповіді двох джерел.
    const respond = (url) => reply(answer?.mirror ? answer[url.includes("siren.pp.ua") ? "mirror" : "official"] : answer);
    const { api, env } = await loadWidget({ now, files, respond, ...options });
    const alert = await api.loadAlert({ place: api.placeOf("4.2"), ...settings }, now);
    return { alert, env, files, level: alert.level, stale: alert.stale };
  };
}

test("рівні тривоги та пріоритет ракетної", async () => {
  const level = async (body) => (await phone()("10:10", body)).level;
  assert.equal(await level(data.red), "red");
  assert.equal(await level(data.yellow), "yellow");
  assert.equal(await level(data.both), "red");
  assert.equal(await level(data.noLevels), "red");
  assert.equal(await level(data.none), null);
  assert.equal(await level([]), null);
  assert.equal(await level(data.otherType), null);
  assert.equal(await level(data.region(data.air(data.level("Purple")))), "red");
});

test("час оголошення: найраніший для показаного рівня", async () => {
  const { alert } = await phone()("10:10", data.both);
  assert.equal(new Date(alert.announcedAt).toISOString(), "2026-12-25T08:00:00.000Z");
  const unknown = await phone()("10:10", data.region(data.air(data.level("Red", "колись"))));
  assert.equal(unknown.level, "red");
});

const hosts = (env) => env.requests.map(({ url }) => new URL(url).host);
const MIRROR = "siren.pp.ua";
const OFFICIAL = "api.ukrainealarm.com";

test("запит іде на дзеркало без ключа, тайм-аут 3 секунди", async () => {
  for (const alertsKey of ["", "KEY"]) {
    const { level, env } = await phone({ alertsKey })("10:10", data.red);
    assert.equal(level, "red");
    assert.deepEqual(env.requests, [{ url: "https://siren.pp.ua/api/v3/alerts/632", headers: { Accept: "application/json" }, timeout: 3 }]);
  }
});

const FAILURES = ["offline", { status: 500, body: "" }, { status: 200, body: "<html>" }];
const old = { status: 200, headers: { "X-Snapshot-Age": "121" }, body: data.none };

test("дзеркало не відповіло понад 3 рази: ключ дає офіційне джерело", async () => {
  for (const mirror of FAILURES) {
    const { alert, env } = await phone({ alertsKey: "KEY" })("10:10", { mirror, official: data.red });
    assert.deepEqual([alert.level, alert.stale, alert.nextRequestAt], ["red", false, at("10:11")]);
    assert.deepEqual(hosts(env), [MIRROR, MIRROR, MIRROR, MIRROR, OFFICIAL]);
    const { url, headers, timeout } = env.requests.at(-1);
    assert.deepEqual([url, headers.Authorization, timeout], ["https://api.ukrainealarm.com/api/v3/alerts/632", "KEY", 5]);
    assert.ok(env.requests.slice(0, -1).every((request) => !request.headers.Authorization));
  }
});

test("дзеркало відповіло після трьох збоїв: офіційний API не потрібен", async () => {
  let left = 3;
  const respond = () => (left-- > 0 ? { error: "offline" } : { body: data.red });
  const { level, env } = await phone({ alertsKey: "KEY" })("10:10", null, { respond });
  assert.deepEqual([level, hosts(env)], ["red", [MIRROR, MIRROR, MIRROR, MIRROR]]);
});

test("обмеження й застарілі дані дзеркала не повторюються", async () => {
  for (const mirror of [data.tooMany, old]) {
    const { level, env } = await phone({ alertsKey: "KEY" })("10:10", { mirror, official: data.red });
    assert.deepEqual([level, hosts(env)], ["red", [MIRROR, OFFICIAL]]);
  }
});

test("без ключа збій дзеркала не веде до офіційного API", async () => {
  const { alert, env } = await phone()("10:10", { mirror: "offline", official: data.red });
  assert.deepEqual([alert.level, alert.stale, alert.nextRequestAt], [null, true, at("10:11")]);
  assert.deepEqual(hosts(env), [MIRROR, MIRROR, MIRROR, MIRROR]);
});

test("без тривоги перевірка раз на 5 хвилин, під час тривоги раз на хвилину", async () => {
  const run = phone();
  const count = async (clock, body) => (await run(clock, body)).env.requests.length;
  assert.equal(await count("10:00", data.none), 1);
  assert.equal(await count("10:04+59", data.red), 0);
  assert.equal(await count("10:05", data.red), 1);
  assert.equal(await count("10:05+59", data.none), 0);
  assert.equal(await count("10:06", data.none), 1);
  assert.equal(await count("10:10", data.red), 0);
});

test("дотик перевіряє одразу, але не частіше ніж раз на секунду", async () => {
  const tap = { inWidget: false };
  for (const first of [data.none, data.red, "offline"]) {
    const run = phone();
    await run("10:00", first);
    assert.equal((await run("10:00+0.9", data.yellow, tap)).env.requests.length, 0);
    assert.equal((await run("10:00+01", data.yellow, tap)).level, "yellow");
  }
});

test("дотик не обходить обмежень: 429 і офіційний API", async () => {
  const tap = { inWidget: false };
  const limited = phone();
  await limited("10:00", data.tooMany);
  assert.equal((await limited("10:01+31", data.red, tap)).env.requests.length, 0);
  assert.equal((await limited("10:01+32", data.red, tap)).level, "red");
  const official = phone({ alertsKey: "KEY" });
  await official("10:00", { mirror: "offline", official: data.none });
  assert.equal((await official("10:00+59", data.red, tap)).env.requests.length, 0);
  assert.equal((await official("10:01", data.red, tap)).level, "red");
});

test("застарілий знімок дзеркала не скасовує тривогу", async () => {
  const run = phone();
  await run("10:10", data.red);
  const old = await run("10:12", { status: 200, headers: { "x-snapshot-age": "300.5" }, body: data.none });
  assert.deepEqual([old.level, old.stale], ["red", true]);
  const fresh = await run("10:13", { status: 200, headers: { "x-snapshot-age": "3.5" }, body: data.none });
  assert.deepEqual([fresh.level, fresh.stale], [null, false]);
});

test("скасування тривоги", async () => {
  const run = phone();
  await run("10:10", data.red);
  assert.equal((await run("10:12", data.none)).level, null);
});

test("не частіше ніж раз на хвилину, між запитами стан без позначки", async () => {
  const run = phone();
  await run("10:10", data.red);
  const early = await run("10:10+59", data.none);
  assert.deepEqual([early.level, early.stale, early.env.requests.length], ["red", false, 0]);
  assert.equal((await run("10:11", data.none)).env.requests.length, 1);
});

test("після збою тривога лишається до 3 хвилин", async () => {
  for (const failure of ["offline", { status: 500, body: "" }, { status: 200, body: "<html>" }, { status: 200, body: "{}" }, data.tooMany]) {
    const run = phone();
    await run("10:05", data.red);
    const kept = await run("10:07", failure);
    assert.deepEqual([kept.level, kept.stale, kept.alert.checkedAt], ["red", true, at("10:05")]);
    assert.equal((await run("10:09", failure)).level, null);
  }
  const edge = phone();
  await edge("10:05", data.red);
  assert.equal((await edge("10:08", "offline")).level, "red");
  assert.equal((await edge("10:09+30", "offline")).level, null);
});

test("збій без попередньої тривоги нічого не показує", async () => {
  const run = phone();
  await run("10:05", data.none);
  assert.equal((await run("10:10", "offline")).level, null);
  assert.equal((await phone()("10:10", "offline")).level, null);
});

test("429: очікування з відповіді плюс 2 секунди", async () => {
  const run = phone();
  await run("10:05", data.red);
  const limited = await run("10:06", data.tooMany);
  assert.equal(limited.alert.nextRequestAt, at("10:06") + 92000);
  const waiting = await run("10:07+31", data.none);
  assert.deepEqual([waiting.env.requests.length, waiting.level, waiting.stale], [0, "red", true]);
  assert.equal((await run("10:07+32", data.none)).level, null);
  const silent = await phone()("10:10", { status: 429, body: "" });
  assert.equal(silent.alert.nextRequestAt, at("10:11"));
});

test("ключ не потрапляє в журнал і файли", async () => {
  const run = phone({ alertsKey: "SECRETKEY" });
  for (const answer of [data.red, "offline", data.tooMany]) {
    const { env, files } = await run("10:10", answer);
    assert.ok(!JSON.stringify([env.logs, [...files]]).includes("SECRETKEY"));
  }
});
