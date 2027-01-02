"use strict";
// Адреса в Києві: розбір, пошук, підтвердження й підказки (research.md, R3–R5).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWidget, runWidget, at } = require("./helpers/load-widget");
const kyiv = require("./fixtures/kyiv");

const plan = kyiv.answer(kyiv.applies(kyiv.TODAY, "17:00-20:30"), kyiv.waiting(kyiv.TOMORROW));
const run = (parameter, service, options = {}) =>
  runWidget({ now: at("10:10"), parameter, respond: service.respond, ...options });
const FAMILIES = ["medium", "small", "accessoryRectangular", "accessoryCircular"];

test("розбір: кома, пробіл, тип на початку, в кінці й без нього", async () => {
  const { api } = await loadWidget();
  const parse = (text) => { const { type, words, house } = api.parseAddress(text); return [type, words.join(" "), house]; };
  const cases = {
    "вул. Хрещатик, 12": ["вул", "хрещатик", "12"], "Хрещатик 12": [null, "хрещатик", "12"], "хрещатик вул 12": ["вул", "хрещатик", "12"],
    "вулиця Хрещатик, буд. 12": ["вул", "хрещатик", "12"], "Хрещатик 12, кв. 5": [null, "хрещатик", "12"],
    "Сім’ї Житецьких 5": [null, "сімї житецьких", "5"], "1-й Дружби 5": [null, "1 й дружби", "5"],
    "Хрещатик, 10/Б": [null, "хрещатик", "10/б"], "Хрещатик 12 Б": [null, "хрещатик", "12 б"], "Хрещатик, 23-27": [null, "хрещатик", "23-27"],
    "Хрещатик 10 ввод 1": [null, "хрещатик", "10 ввод 1"], "Хрещатик, 10, ввід 2": [null, "хрещатик", "10 ввод 2"],
    "просп Миру 1": ["просп", "миру", "1"], "пр-т Миру, 1": ["просп", "миру", "1"], "б-р Шевченка 1": ["бул", "шевченка", "1"],
    "Шевченка Тараса, Троєщина, 5": [null, "шевченка тараса троєщина", "5"], "Набережна, 5": [null, "набережна", "5"],
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(parse(text), expected, text);
});

test("різні записи однієї адреси мають один ідентифікатор", async () => {
  const { api } = await loadWidget();
  const ids = (...texts) => new Set(texts.map((text) => api.placeOf(text).id)).size;
  // «Хрещaтик» і «Cім» тут із латинськими a та C.
  assert.equal(ids("Хрещатик 12", "хрещатик, 12", " Хрещaтик ,12", "ХРЕЩАТИК буд. 12"), 1);
  assert.equal(ids("Сім'ї Житецьких 5", "Житецьких Сім’ї 5", "Cімʼї Житецьких, 5"), 1);
  assert.equal(ids("Хрещатик 12", "Хрещатик 12Б", "Хрещатик 1"), 3);
});

test("усі форми знаходять свою вулицю й будинок", async () => {
  const cases = {
    "вул. Хрещатик, 12": [997, "12"], "Хрещатик 12б": [997, "12 Б"], "Хрещатик 8a": [997, "8А"], "Хрещатик 10/Б": [997, "10/Б"],
    "Хрещатик 10 ввод 2": [997, "10 ввод 2"], "Хрещатик 23-27": [997, "23-27"], "Хрещ 1": null,
    "Житецьких Сім'ї 5": [1641, "5"], "Сімї Житецьких 5": [1641, "5"], "1-й Дружби 5": [987, "5"],
    "бульвар Шевченка 5": [1551, "5"], "Шевченка Троєщина 5": [1991, "5"], "вул. Дніпровська 5": [251, "5"], "Дніпровська набережна 5": [978, "5"],
    "Садово-Набережна 5": [2289, "5"], "просп. Миру, 5": [1208, "5"],
  };
  for (const [parameter, expected] of Object.entries(cases)) {
    const service = kyiv.service({ group: plan });
    const { env, text } = await run(parameter, service);
    const file = [...env.files.entries()].find(([name]) => name.endsWith("-address.json"));
    if (!expected) {
      assert.match(text, /Уточніть вулицю/, parameter);
      continue;
    }
    assert.ok(file, `${parameter}: ${text}`);
    const { street, house } = JSON.parse(file[1]);
    assert.deepEqual([street.id, house.v], expected, parameter);
  }
});

test("обрізаний список: пошук продовжується іншим словом", async () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, v: `вул. Довженківська ${i}`, d: 902 }));
  const target = { id: 500, v: "вул. Довженка Олекси", d: 902 };
  const streets = ({ q }) => (q.startsWith("довжен") || q.startsWith("овжен") ? many : [target]);
  const { text } = await run("Довженка Олекси 12", kyiv.service({ group: plan, streets }));
  assert.match(text, /група 3/);
});

// ---------- Підтвердження ----------

test("перше визначення: назва й чотири однакові номери, далі один запит", async () => {
  const files = new Map();
  const first = kyiv.service({ group: plan });
  await run("Хрещатик 12", first, { files });
  assert.deepEqual([first.calls.streets, first.calls.houses, first.calls.group], [5, 1, 1]);
  assert.deepEqual(first.calls.queries, ["хрещатик", ". Хрещатик", "л. Хрещатик", "ул. Хрещати", ". Хрещати"]);
  const second = kyiv.service({ group: plan });
  const { text } = await run("Хрещатик 12", second, { files, now: at("10:25") });
  assert.deepEqual([second.calls.streets, second.calls.houses, second.calls.group], [0, 0, 1]);
  assert.match(text, /група 3/);
});

// Сім запитів назви отримують id по черзі; null — вулиці у відповіді немає.
// Пошук за словом завжди дає застарілий id 9. Група вулиці з id N — «N.1».
const voting = (...ids) => {
  let turn = 0;
  return kyiv.service({
    streets: ({ q }) => {
      const id = q === "хрещатик" ? 9 : ids[turn++];
      return id ? [{ id, v: "вул. Хрещатик", d: 902 }] : [];
    },
    group: ({ street }) => kyiv.answer(plan.today, plan.tomorrow, `${street}.1`),
  });
};

test("номер вулиці: перемагають чотири відповіді із семи, інакше графіка немає", async () => {
  for (const ids of [[4, 4, 4, 4], [5, 5, 4, 4, 4, 4], [5, 5, 5, 4, 4, 4, 4], [null, 4, 5, 4, null, 4, 4]]) {
    assert.match((await run("Хрещатик 12", voting(...ids))).text, /група 4/, String(ids));
  }
  for (const ids of [[4, 4, 4, 5, 5, 5, 6], [4, 4, 4, null, null, null, null], Array(7).fill(null)]) {
    const service = voting(...ids);
    const { text, env } = await run("Хрещатик 12", service);
    assert.match(text, /Адресу ще не підтверджено/, String(ids));
    assert.doesNotMatch(text, /Є світло|17:00/);
    assert.deepEqual([service.calls.streets, service.calls.houses], [8, 0]);
    assert.ok(![...env.files.keys()].some((name) => name.includes("address")));
  }
});

// Справжні відповіді 2027-01-02: два запити віддають старий номер, де такого будинку немає.
test("старий номер вулиці не приховує будинку", async () => {
  const cases = [
    { parameter: "Кульженків 33", v: "вул. Кульженків Сім’ї", fresh: 1461, old: { "ул. Кульженків Сім’ї": 1686, "л. Кульженків Сім’": 1686 }, houses: ["31", "33", "33,С1"] },
    { parameter: "Хрещатик 12", v: "вул. Хрещатик", fresh: 906, old: { "ул. Хрещатик": 997, "л. Хрещати": 997, "вул. Хрещати": 907 }, houses: ["10,12", "12"] },
  ];
  for (const { parameter, v, fresh, old, houses } of cases) {
    const service = kyiv.service({
      group: plan, streets: ({ q }) => [{ id: old[q] ?? fresh, v, d: 902 }],
      houses: ({ street }) => (street === String(fresh) ? houses : ["4", "6", "7"]).map((name, i) => ({ id: i + 1, v: name })),
    });
    const { text, env } = await run(parameter, service);
    assert.match(text, /група 3/, parameter);
    const [, saved] = [...env.files.entries()].find(([name]) => name.endsWith("-address.json"));
    assert.equal(JSON.parse(saved).street.id, fresh);
  }
});

test("застарілий список будинків: коротший запит знаходить чинний", async () => {
  const missing = kyiv.service({ group: plan, houses: ({ q }) => (q === "12" ? [{ id: 1, v: "12 А" }] : [{ id: 7, v: "12" }]) });
  assert.match((await run("Хрещатик 12", missing)).text, /група 3/);
  const stale = kyiv.service({
    houses: ({ q }) => [{ id: q === "12" ? 1 : 7, v: "12" }], group: ({ house }) => (house === "7" ? plan : { group: null }),
  });
  assert.match((await run("Хрещатик 12", stale)).text, /група 3/);
});

test("збережена пара: group = null або інша група визначає адресу заново", async () => {
  const start = async () => {
    const files = new Map();
    await run("Хрещатик 12", kyiv.service({ group: plan }), { files });
    return files;
  };
  const files = await start();
  let asked = 0;
  const lost = kyiv.service({ group: () => (asked++ === 0 ? { group: null } : plan) });
  assert.match((await run("Хрещатик 12", lost, { files, now: at("10:25") })).text, /група 3/);
  assert.deepEqual([lost.calls.streets, lost.calls.group], [5, 2]);

  const moved = kyiv.service({ group: kyiv.answer(plan.today, plan.tomorrow, "20.1") });
  assert.match((await run("Хрещатик 12", moved, { files, now: at("10:40") })).text, /група 20/);
  assert.equal(moved.calls.streets, 5);

  // Група змінилася, але номер вулиці не підтверджено: лишається попередній графік.
  const old = await start();
  const unclear = voting(1, 2, 3, 4, 5, 6, 7);
  assert.match((await run("Хрещатик 12", unclear, { files: old, now: at("10:25") })).text, /група 3/);
});

test("адреси немає в журналі, сповіщеннях і назвах файлів", async () => {
  const files = new Map();
  const logs = [];
  const push = [];
  const secret = /Хрещатик|хрещатик|%D1%85|%D0%A5/i;
  const steps = [
    kyiv.service({ group: plan }), kyiv.service({ group: kyiv.answer(kyiv.applies(kyiv.TODAY, "18:00-20:30"), kyiv.waiting(kyiv.TOMORROW)) }),
    { respond: (url) => ({ error: `offline ${url}` }) }, { respond: () => ({ body: "<html>Хрещатик" }) },
  ];
  for (const [i, service] of steps.entries()) {
    const { env, text } = await run("Хрещатик 12", service, { files, now: at(`10:${10 + i}`) });
    logs.push(...env.logs);
    push.push(...env.scheduled.map((item) => `${item.identifier} ${item.title} ${item.body} ${item.openURL}`));
    assert.doesNotMatch(text, secret);
  }
  assert.ok(logs.length && push.length);
  assert.doesNotMatch([...logs, ...push, ...files.keys()].join("\n"), secret);
});

// ---------- Підказки ----------

const other = [{ id: 1, v: "вул. Інша", d: 1 }];
const PROBLEMS = [
  ["42", {}, /Вкажіть чергу або адресу/, /Вкажіть адресу/],
  ["Хрещатик", {}, /Додайте номер будинку/, /Додайте будинок/],
  ["Неіснуюча 5", {}, /Вулицю не знайдено/, /Вулицю не знайдено/],
  ["Хрещатик 5", { streets: () => other }, /Вулицю не знайдено/, /Вулицю не знайдено/],
  ["Шевченка 5", {}, /Уточніть вулицю.*бул\. Шевченка Тараса/, /Уточніть вулицю/],
  ["Хрещатик 99", {}, /Будинок не знайдено/, /Будинок не знайдено/],
  ["Хрещатик 8", {}, /Будинок не знайдено/, /Будинок не знайдено/],
  ["Хрещатик 10", {}, /Уточніть ввід.*10 ввод 1/, /Уточніть ввід/],
];

test("кожна проблема має власну підказку в кожному розмірі", async () => {
  for (const [parameter, answers, home, lock] of PROBLEMS) {
    for (const family of FAMILIES) {
      const { text, widget } = await run(parameter, kyiv.service({ group: plan, ...answers }), { family });
      const expected = family === "accessoryCircular" ? /адреса \| \?/ : family === "accessoryRectangular" ? lock : home;
      assert.match(text, expected, `${parameter}, ${family}`);
      assert.doesNotMatch(text, /Є світло/);
      assert.ok(widget.refreshAfterDate);
    }
  }
});

test("збій зв'язку не видається за помилку в адресі", async () => {
  for (const respond of [() => ({ error: "offline" }), () => ({ status: 503, body: "" }), () => ({ body: { error: 1 } })]) {
    const { text } = await run("Хрещатик 12", { respond });
    assert.match(text, /Не вдалося отримати дані/);
  }
});

test("є кеш: замість підказки показується графік", async () => {
  const files = new Map();
  await run("Хрещатик 12", kyiv.service({ group: plan }), { files });
  const { text } = await run("Хрещатик 12", kyiv.service({ group: { group: null }, streets: () => [] }), { files, now: at("10:25") });
  assert.match(text, /17:00/);
});
