"use strict";
// Графік Києва: contracts/kyiv-api.md, research.md R6.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const kyiv = require("./fixtures/kyiv");
const alerts = require("./fixtures/alerts");

const { TODAY, TOMORROW, NEXT, applies, waiting, answer } = kyiv;
const run = (group, options = {}) => {
  const service = kyiv.service({ group, ...options.service });
  return runWidget({ now: at("10:10"), parameter: "Хрещатик 12", respond: service.respond, ...options }).then((result) => ({ ...result, calls: service.calls }));
};
const stateOf = ({ env }) => JSON.parse([...env.files.entries()].find(([name]) => /kyiv-[^-]+\.json$/.test(name))[1]);
const cellsOf = (result) => stateOf(result).today.cells;
const changes = ({ env }) => env.scheduled.filter((item) => !item.nextTriggerDate).map((item) => `${item.title}: ${item.body}`);

test("підписи, час і відлік як у специфікації", async () => {
  const { texts } = await run(answer(applies(TODAY, "06:00-10:00"), waiting(TOMORROW)), { now: at("05:10") });
  for (const text of ["Київ", "група 3", "Є світло", "06:00", "10:00", "(4г)", "~ через 50хв", "Всього:4г"]) assert.ok(texts.includes(text), `${text}: ${texts}`);
  assert.ok(!texts.some((text) => text.startsWith("Завтра")));
});

test("усі 48 клітинок: Definite, інші типи, без перезапису", async () => {
  const cells = cellsOf(await run(answer(applies(TODAY, "06:00-10:00", "09:30-11:00/Possible", "23:30-24:00/New"), null)));
  cells.forEach((cell, i) => assert.equal(cell, i >= 12 && i < 20 ? "off" : (i >= 20 && i < 22) || i === 47 ? "possible" : "on", String(i)));
});

test("порожній off чинного графіка означає день без відключень", async () => {
  const { texts } = await run(answer(applies(TODAY), applies(TOMORROW)));
  assert.ok(texts.includes("Без відкл.") && texts.includes("Сьогодні та завтра без відключень"));
});

test("хибні дані є помилкою, а не світлом", async () => {
  const day = (patch) => answer({ ...applies(TODAY, "06:00-10:00"), ...patch }, waiting(TOMORROW));
  const cases = [
    day({ status: "Unknown" }), day({ off: null }), day({ off: [[600, 360, "Definite"]] }), day({ off: [[0, 1500, "Definite"]] }),
    day({ off: [["06:00", "10:00", "Definite"]] }), day({ off: [null] }), {}, [], "текст", answer(null, null),
  ];
  for (const body of cases) {
    const { text } = await run(body);
    assert.match(text, /Не вдалося отримати дані/, JSON.stringify(body));
    assert.doesNotMatch(text, /Є світло/);
  }
});

test("застаріла дата: повтор із t у мілісекундах", async () => {
  const stale = answer(applies("2026-12-23", "01:00-02:00"), applies("2026-12-24", "01:00-02:00"));
  const fresh = answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW));
  const { calls, text } = await run(({ t }) => (Number(t) > 1e12 ? fresh : stale));
  assert.match(text, /17:00/);
  assert.equal(calls.groups[0].t, String(Math.floor(at("10:10") / 300000)));
  assert.ok(calls.groups.some(({ t }) => t === String(at("10:10"))));
  assert.match((await run(stale)).text, /Не вдалося отримати дані/);
});

test("після півночі потрібний день береться з tomorrow", async () => {
  const { text } = await run(answer(applies(TODAY, "01:00-02:00"), applies(TOMORROW, "17:00-20:30")), { now: at("00:10", TOMORROW) });
  assert.match(text, /17:00/);
});

test("графіка на сьогодні немає: жодного «Є світло» в усіх розмірах", async () => {
  for (const [family, expected] of [["medium", /Немає графіка на сьогодні.*Ще не опубліковано/], ["small", /Немає графіка на сьогодні/],
    ["accessoryRectangular", /Немає графіка/], ["accessoryCircular", /немає \| даних/]]) {
    const result = await run(answer(waiting(TODAY), applies(TOMORROW, "00:00-02:00")), { family });
    assert.match(result.text, expected);
    assert.doesNotMatch(result.text, /Є світло|без відключень/i);
    assert.equal(result.env.pending.length, 0);
  }
});

test("перша поява графіка на сьогодні не є зміною", async () => {
  const files = new Map();
  await run(answer(waiting(TODAY), waiting(TOMORROW)), { files });
  const next = await run(answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW)), { files, now: at("10:25") });
  assert.deepEqual(changes(next), []);
  assert.ok(next.texts.includes("Без змін"));
});

test("відомий графік зникає лише після двох відповідей", async () => {
  const files = new Map();
  const gone = answer(waiting(TODAY), waiting(TOMORROW));
  await run(answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW)), { files });
  assert.match((await run(gone, { files, now: at("10:20") })).text, /17:00/);
  const confirmed = await run(gone, { files, now: at("10:30") });
  assert.match(confirmed.text, /Немає графіка на сьогодні/);
  assert.deepEqual(changes(confirmed), []);
});

test("зміни й нагадування мають групу та посилання на сайт Києва", async () => {
  const files = new Map();
  await run(answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW)), { files });
  const next = await run(answer(applies(TODAY, "17:00-19:30"), applies(TOMORROW, "03:00-04:00")), { files, now: at("10:25") });
  assert.deepEqual(changes(next), ["Графік змінено · група 3: Було 3,5г, стало 2,5г", "Графік на завтра · група 3: Завтра 1г без світла"]);
  const reminder = next.env.pending.find((item) => item.identifier.includes("reminder"));
  assert.match(reminder.title, /за 15 хв · група 3$/);
  for (const item of next.env.scheduled) assert.match(item.openURL, /^https:\/\/pro\.kyiv\.ua\//);
});

test("без зв'язку діє кеш до 24 годин, опівночі завтра стає сьогодні", async () => {
  const files = new Map();
  await run(answer(applies(TODAY, "17:00-20:30"), applies(TOMORROW, "05:00-06:00")), { files });
  const offline = { files, respond: () => ({ error: "offline" }) };
  assert.match((await run(null, { ...offline, now: at("20:00") })).text, /група 3/);
  assert.match((await run(null, { ...offline, now: at("00:10", TOMORROW) })).text, /05:00/);
  assert.match((await run(null, { ...offline, now: at("10:11", TOMORROW) })).text, /Не вдалося отримати дані/);
  assert.equal(NEXT, "2026-12-27");
});

test("тривоги запитуються для Києва", async () => {
  const { calls, text } = await run(answer(applies(TODAY, "17:00-20:30"), null), { parameter: "Хрещатик 12;KEY", service: { alert: alerts.red } });
  assert.deepEqual(calls.alerts, ["https://api.ukrainealarm.com/api/v3/alerts/31"]);
  assert.match(text, /Ракетна небезпека!/);
});

test("чотири розміри показують київський графік", async () => {
  const body = answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW));
  assert.ok((await run(body, { family: "small" })).texts.includes("гр. 3"));
  assert.deepEqual((await run(body, { family: "accessoryRectangular" })).texts, ["Є світло", "17:00 – 20:30", "6г 50хв"]);
  assert.deepEqual((await run(body, { family: "accessoryCircular" })).texts, ["17:00"]);
});
