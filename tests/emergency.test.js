"use strict";
// Екстрені відключення в Києві: research.md R7, contracts/widget-behavior.md E01–E06.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const kyiv = require("./fixtures/kyiv");

const { TODAY, TOMORROW, NEXT, applies, waiting, emergency, answer } = kyiv;
const FAMILIES = ["medium", "small", "accessoryRectangular", "accessoryCircular"];
const both = answer(emergency(TODAY), emergency(TOMORROW));
const normal = answer(applies(TODAY, "13:30-17:00", "20:30-24:00"), waiting(TOMORROW));

// Телефон зі спільними файлами та сповіщеннями.
function phone(defaults = {}) {
  const shared = { files: new Map(), phone: { pending: [] } };
  const run = async (clock, group, { date, ...options } = {}) => {
    const respond = group === "offline" ? () => ({ error: "offline" }) : kyiv.service({ group }).respond;
    const result = await runWidget({ now: at(clock, date), parameter: "Хрещатик 12", respond, ...shared, ...defaults, ...options });
    const pushes = result.env.scheduled.filter((item) => !item.nextTriggerDate);
    return { ...result, pushes, messages: pushes.map((item) => `${item.title}: ${item.body}`) };
  };
  return { run, ...shared };
}
const START = "⚡❌ Екстрені відключення: Графіки не діють (група 3)";
const END = "⚡ Графіки знову діють · група 3: Сьогодні 7г без світла";
const reminders = ({ env }) => env.pending.filter((item) => item.identifier.includes("reminder")).length;

// ---------- Стан ----------

test("режим вмикається з першої відповіді, навіть якщо графік уже був", async () => {
  const { run } = phone();
  await run("10:00", answer(applies(TODAY, "13:30-17:00"), applies(TOMORROW, "03:00-04:00")));
  const { text } = await run("10:15", both);
  assert.match(text, /Екстрені відключення/);
  assert.doesNotMatch(text, /Завтра|13:30/);
});

test("режим лише сьогодні: відоме завтра відкидається без сповіщень", async () => {
  const { run } = phone();
  await run("10:00", answer(applies(TODAY, "13:30-17:00"), applies(TOMORROW, "03:00-04:00")));
  const { text, messages } = await run("10:15", answer(emergency(TODAY), applies(TOMORROW, "05:00-08:00")));
  assert.doesNotMatch(text, /Завтра/);
  assert.deepEqual(messages, [START]);
});

test("режим лише завтра: сьогодні за графіком, завтра немає, сповіщення немає", async () => {
  const { run } = phone();
  await run("10:00", answer(applies(TODAY, "13:30-17:00"), applies(TOMORROW, "03:00-04:00")));
  const tomorrow = await run("10:15", answer(applies(TODAY, "13:30-17:00"), emergency(TOMORROW)));
  assert.match(tomorrow.text, /13:30/);
  assert.doesNotMatch(tomorrow.text, /Завтра|Екстрені/);
  assert.deepEqual(tomorrow.messages, []);
  const next = await run("00:10", answer(emergency(TOMORROW), waiting(NEXT)), { date: TOMORROW });
  assert.deepEqual(next.messages, [START]);
});

test("після виходу немає ні «Графік змінено», ні закресленої суми", async () => {
  const { run } = phone();
  await run("10:00", answer(applies(TODAY, "13:30-17:00"), waiting(TOMORROW)));
  await run("10:15", both);
  const { text, texts, messages } = await run("10:30", normal);
  assert.deepEqual(messages, [END]);
  assert.ok(texts.includes("Без змін") && texts.includes("Всього:7г"));
  assert.doesNotMatch(text, /\u0336|Змінено|Екстрені/);
});

test("без зв'язку режим береться з кешу", async () => {
  const { run } = phone();
  await run("10:00", both);
  const { text, messages } = await run("12:00", "offline");
  assert.match(text, /Екстрені відключення/);
  assert.deepEqual(messages, []);
  assert.match((await run("00:10", "offline", { date: TOMORROW })).text, /Немає графіка на сьогодні/);
});

// ---------- Сповіщення ----------

test("10 оновлень чотирьох розмірів дають одне сповіщення, повернення ще одне", async () => {
  const { run } = phone();
  const all = [];
  for (let i = 0; i < 10; i++) for (const family of FAMILIES) all.push(...(await run(`10:${10 + i}`, both, { family })).messages);
  assert.deepEqual(all, [START]);
  const after = [];
  for (let i = 0; i < 10; i++) for (const family of FAMILIES) after.push(...(await run(`11:${10 + i}`, normal, { family })).messages);
  assert.deepEqual(after, [END]);
  assert.deepEqual((await run("12:00", both)).messages, [START]);
  assert.deepEqual((await run("12:10", normal)).messages, [END]);
});

test("одночасне оновлення розмірів теж дає по одному сповіщенню", async () => {
  const { run } = phone();
  const together = async (clock, group) => (await Promise.all(FAMILIES.map((family) => run(clock, group, { family })))).flatMap(({ messages }) => messages);
  assert.deepEqual(await together("10:00", both), [START]);
  assert.deepEqual(await together("10:15", normal), [END]);
});

test("повернення без відключень і разом із графіком на завтра", async () => {
  const { run } = phone();
  await run("10:00", both);
  assert.deepEqual((await run("10:15", answer(applies(TODAY), applies(TOMORROW, "03:00-04:00")))).messages, [
    "⚡ Графіки знову діють · група 3: Сьогодні без відключень", "Графік на завтра · група 3: Завтра 1г без світла",
  ]);
});

test("режим скасовано, але графіка немає: сповіщення чекає, зокрема через північ", async () => {
  const { run } = phone();
  const gone = answer(waiting(TODAY), waiting(TOMORROW));
  await run("10:00", both);
  assert.match((await run("10:15", gone)).text, /Екстрені/);
  const wait = await run("10:30", gone);
  assert.match(wait.text, /Немає графіка на сьогодні/);
  assert.deepEqual(wait.messages, []);
  assert.deepEqual((await run("23:50", gone)).messages, []);
  assert.deepEqual((await run("00:10", answer(waiting(TOMORROW), waiting(NEXT)), { date: TOMORROW })).messages, []);
  const next = answer(applies(TOMORROW, "13:30-17:00", "20:30-24:00"), waiting(NEXT));
  assert.deepEqual((await run("08:00", next, { date: TOMORROW })).messages, [END]);
  assert.deepEqual((await run("08:15", next, { date: TOMORROW })).messages, []);
});

test("після очікування режим повернувся: другого сповіщення про початок немає", async () => {
  const { run } = phone();
  const gone = answer(waiting(TODAY), waiting(TOMORROW));
  await run("10:00", both);
  await run("10:15", gone);
  await run("10:30", gone);
  assert.deepEqual((await run("10:45", both)).messages, []);
});

test("нагадування зникають у режимі й повертаються після нього", async () => {
  const { run } = phone();
  assert.equal(reminders(await run("10:00", normal)), 3);
  assert.equal(reminders(await run("10:15", both)), 0);
  assert.equal(reminders(await run("10:30", normal)), 3);
});

test("вимкнені сповіщення, тихі години, посилання", async () => {
  const off = phone({ config: { NOTIFICATIONS: false } });
  assert.deepEqual((await off.run("10:00", both)).messages, []);
  assert.deepEqual((await off.run("10:15", normal)).messages, []);
  const [night] = (await phone().run("23:30", both)).pushes;
  const [day] = (await phone().run("12:00", both)).pushes;
  assert.deepEqual([night.sound, day.sound], [null, "default"]);
  assert.equal(day.openURL, "https://pro.kyiv.ua/grafik-vidklyuchennya-svitla/");
  assert.deepEqual((await phone().run("10:00", both, { failWrites: true })).messages, []);
});

// ---------- Вигляд ----------

const show = (family, options = {}) => phone().run("10:10", both, { family, ...options });
const alert = (level) => ({ config: { ALERT_PREVIEW: level } });
const FORBIDDEN = /Є світло|Відсутнє|Завтра|З \d|через|залишилось|\d\d:\d\d — |24г|Без змін/;

test("E01 і E02: середній", async () => {
  const { texts, text, widget } = await show("medium");
  for (const part of ["Київ", "група 3", "Всього:-", "Невідомо", "Наразі графіки не діють", "Екстрені відключення", "~"]) assert.ok(texts.includes(part), `${part}: ${text}`);
  assert.doesNotMatch(text, FORBIDDEN);
  assert.ok(widget.refreshAfterDate);
  const alarm = await show("medium", alert("red"));
  assert.ok(alarm.texts.includes("Ракетна небезпека!") && alarm.texts.includes("Екстрені відключення"));
  assert.doesNotMatch(alarm.text, FORBIDDEN);
});

test("E03: квадратний із повністю темно-сірим кільцем", async () => {
  const { texts, widget } = await show("small");
  assert.deepEqual(texts, ["гр. 3", "Екстрені", "відключення", "графіки не діють", "10:10"]);
  const { shapes } = widget.children[0].backgroundImage;
  assert.equal(shapes.filter(({ hex }) => hex === "545458").length, 48);
});

test("E04 і E05: прямокутний", async () => {
  assert.deepEqual((await show("accessoryRectangular")).texts, ["?", "Екстрені відключення", "Графіки не діють"]);
  assert.deepEqual((await show("accessoryRectangular", alert("yellow"))).texts, ["Дронова небезпека!", "?", "Екстрені відключення"]);
});

test("E06: маленький", async () => {
  assert.deepEqual((await show("accessoryCircular")).texts, ["?", "екстр."]);
  assert.deepEqual((await show("accessoryCircular", alert("red"))).texts, ["?", "екстр."]);
});

test("стан невідомий: сірий індикатор, знак питання в кружечку, червона позначка часу", async () => {
  const images = (node) => [node.image, node.backgroundImage, ...(node.children ?? []).flatMap(images)].filter(Boolean);
  for (const family of ["medium", "small"]) {
    const all = images((await show(family)).widget);
    const symbols = all.map((image) => image.symbol).filter(Boolean);
    assert.ok(symbols.includes("questionmark.circle") && !symbols.some((name) => name.startsWith("bolt")), family);
    const hexes = all.map((image) => (image.shapes ?? []).map((shape) => shape.hex));
    assert.ok(all.some(({ svg }) => svg.includes("<ellipse") && svg.includes("#8E8E93")), `${family}: індикатор`);
    const scale = hexes.find((list) => list.includes("545458"));
    assert.equal(scale.filter((hex) => hex === "E5484D").length, 1, `${family}: позначка`);
  }
});
