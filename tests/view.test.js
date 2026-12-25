"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");

async function view(clock, json, extra = {}) {
  const { api } = await loadWidget();
  const parsed = api.parseSchedule(json, "4.2", "2026-12-25");
  const model = api.buildView({ ...parsed, checkedAt: at(clock), change: null, shortening: null, ...extra }, at(clock));
  return { ...model, title: model.headline.map((part) => part.text).join("") };
}

test("світло є, попереду відключення", async () => {
  const model = await view("10:10", data.today("17:00-20:30"));
  assert.equal(model.status.text, "Є світло");
  assert.equal(model.status.color, "34D058");
  assert.equal(model.title, "Наступне відключення ~ через 6г 50хв");
  assert.deepEqual(model.range, { from: "17:00", to: "20:30", length: "(3,5г)" });
  assert.equal(model.then, "Потім 20:30 – 00:00 · заживлення");
});

test("відключення триває", async () => {
  const model = await view("10:10", data.typical);
  assert.equal(model.status.text, "Відсутнє");
  assert.equal(model.status.color, "E5484D");
  assert.equal(model.title, "Відключення триває (залишилось ~ 1г 20хв)");
  assert.deepEqual(model.headline.map((part) => part.bold), [false, true, false]);
  assert.deepEqual(model.range, { from: "09:00", to: "11:30", length: "(2,5г)" });
  assert.equal(model.then, "Потім 11:30 – 17:00 · заживлення");
});

test("без відключень до кінця дня: орнамент", async () => {
  for (const model of [await view("21:00", data.typical), await view("10:10", data.empty)]) {
    assert.equal(model.title, "До кінця дня без відключень");
    assert.equal(model.range, null);
    assert.equal(model.status.text, "Є світло");
  }
});

test("«Зараз буде» лише в межах 15 хвилин від нового кінця", async () => {
  const shortening = { date: "2026-12-25", oldEnd: 1080, newEnd: 1020, detectedAt: at("16:30") };
  const status = async (clock) => (await view(clock, data.today("15:00-17:00"), { shortening })).status;
  assert.equal((await status("16:44")).text, "Відсутнє");
  for (const clock of ["16:45", "16:59", "17:05", "17:15"]) {
    assert.deepEqual([(await status(clock)).text, (await status(clock)).color], ["Зараз буде", "E5484D"], clock);
  }
  assert.equal((await status("17:16")).text, "Є світло");
  assert.equal((await view("16:59", data.today("15:00-17:00"))).status.text, "Відсутнє");
});

test("можливе відключення", async () => {
  const now = await view("10:10", data.today("10:00-12:00/2"));
  assert.equal(now.status.text, "Можливо");
  assert.equal(now.title, "Можливе відключення (залишилось ~ 1г 50хв)");
  const later = await view("08:00", data.today("10:00-12:00/2"));
  assert.equal(later.title, "Можливе відключення ~ через 2г");
});

test("період через північ і період завтра", async () => {
  const crossing = await view("22:10", data.twoDays(["22:00-24:00"], ["00:00-02:00"]));
  assert.equal(crossing.title, "Відключення триває до завтра (залишилось ~ 3г 50хв)");
  assert.deepEqual(crossing.range, { from: "22:00", to: "02:00", length: "(4г)" });
  const tomorrow = await view("22:10", data.twoDays([], ["05:30-07:00"]));
  assert.equal(tomorrow.title, "Наступне відключення завтра ~ через 7г 20хв");
});

test("відключення до кінця доби без графіка на завтра не обіцяє світла", async () => {
  const model = await view("22:10", data.today("22:00-24:00"));
  assert.equal(model.title, "Відключення триває");
  assert.equal(model.then, null);
});

test("підписи тривалостей не накладаються й не виходять за межі", async () => {
  const { api } = await loadWidget();
  const check = (items) => {
    const placed = api.placeLabels(items, 0, 300);
    placed.forEach((label, i) => {
      assert.ok(label.x >= 0 && label.x + label.width <= 300.01);
      if (i) assert.ok(label.x >= placed[i - 1].x + placed[i - 1].width);
    });
    return placed.length;
  };
  const item = (center, width = 20) => ({ center, width, text: "3,5г" });
  assert.equal(check([item(2), item(12), item(290), item(298)]), 4);
  check(Array.from({ length: 24 }, (_, i) => item(i * 12.5)));
});

test("поля для малих розмірів", async () => {
  const fields = async (clock, json, extra) => {
    const { api } = await loadWidget();
    const parsed = api.parseSchedule(json, "4.2", "2026-12-25");
    const { title, countdown, nextChange, soon } = api.buildView({ ...parsed, checkedAt: at(clock), change: null, shortening: null, ...extra }, at(clock));
    return [title, countdown, nextChange, soon];
  };
  assert.deepEqual(await fields("10:10", data.today("17:00-20:30")), ["Наступне відключення", "~ через 6г 50хв", "17:00", false]);
  assert.deepEqual(await fields("10:10", data.typical), ["Відключення триває", "залишилось ~ 1г 20хв", "11:30", false]);
  assert.deepEqual(await fields("10:10", data.empty), ["До кінця дня без відключень", null, null, false]);
  assert.deepEqual(await fields("22:41", data.twoDays([], ["05:30-07:00"])), ["Наступне відключення завтра", "~ через 6г 49хв", "05:30", false]);
  assert.deepEqual(await fields("22:10", data.twoDays(["22:00-24:00"], ["00:00-02:00"])), ["Відключення триває до завтра", "залишилось ~ 3г 50хв", "02:00", false]);
  assert.deepEqual(await fields("22:10", data.today("22:00-24:00")), ["Відключення триває", null, "00:00", false]);
  const shortening = { date: "2026-12-25", oldEnd: 1080, newEnd: 1020, detectedAt: at("16:59") };
  assert.deepEqual(await fields("16:59", data.today("15:00-17:00"), { shortening }), ["Відключення триває", "залишилось ~ 1хв", "17:00", true]);
});

test("скорочений відлік і познака завтрашнього дня", async () => {
  const fields = async (clock, json) => {
    const { api } = await loadWidget();
    const parsed = api.parseSchedule(json, "4.2", "2026-12-25");
    const { timeLeft, running, tomorrow } = api.buildView({ ...parsed, checkedAt: at(clock), change: null, shortening: null }, at(clock));
    return [timeLeft, running, tomorrow];
  };
  assert.deepEqual(await fields("10:10", data.today("17:00-20:30")), ["6г 50хв", false, false]);
  assert.deepEqual(await fields("10:10", data.typical), ["1г 20хв", true, false]);
  assert.deepEqual(await fields("10:10", data.empty), [null, false, false]);
  assert.deepEqual(await fields("22:41", data.twoDays([], ["05:30-07:00"])), ["6г 49хв", false, true]);
  assert.deepEqual(await fields("22:10", data.twoDays(["22:00-24:00"], ["00:00-02:00"])), ["3г 50хв", true, true]);
  assert.deepEqual(await fields("22:10", data.today("22:00-24:00")), [null, true, false]);
});
