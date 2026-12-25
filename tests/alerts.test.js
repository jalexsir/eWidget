"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/alerts");

// Послідовні перевірки тривоги зі спільними файлами.
function phone(settings = { alertsKey: "KEY" }) {
  const files = new Map();
  return async (clock, answer) => {
    const [hours, seconds = "00"] = clock.split("+");
    const now = at(hours) + Number(seconds) * 1000;
    const respond = () => (answer === "offline" ? { error: "offline" } : answer?.status ? answer : { body: answer });
    const { api, env } = await loadWidget({ now, files, respond });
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

test("запит: адреса, ключ у заголовку, тайм-аут 5 секунд", async () => {
  const { env } = await phone()("10:10", data.red);
  assert.equal(env.requests[0].url, "https://api.ukrainealarm.com/api/v3/alerts/632");
  assert.equal(env.requests[0].headers.Authorization, "KEY");
  assert.equal(env.requests[0].timeout, 5);
});

test("без ключа запиту немає", async () => {
  const { alert, env } = await phone({ alertsKey: "" })("10:10", data.red);
  assert.equal(alert.level, null);
  assert.equal(env.requests.length, 0);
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

test("після збою тривога лишається до 15 хвилин", async () => {
  for (const failure of ["offline", { status: 500, body: "" }, { status: 200, body: "<html>" }, { status: 200, body: "{}" }, data.tooMany]) {
    const run = phone();
    await run("10:05", data.red);
    const kept = await run("10:19", failure);
    assert.deepEqual([kept.level, kept.stale, kept.alert.checkedAt], ["red", true, at("10:05")]);
    assert.equal((await run("10:23", failure)).level, null);
  }
  const edge = phone();
  await edge("10:05", data.red);
  assert.equal((await edge("10:20", "offline")).level, "red");
  assert.equal((await edge("10:21+30", "offline")).level, null);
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
  const limited = await run("10:10", data.tooMany);
  assert.equal(limited.alert.nextRequestAt, at("10:10") + 92000);
  const waiting = await run("10:11+31", data.none);
  assert.deepEqual([waiting.env.requests.length, waiting.level, waiting.stale], [0, "red", true]);
  assert.equal((await run("10:11+32", data.none)).level, null);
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
