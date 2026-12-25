"use strict";
// Стани S01–S12 із contracts/widget-ui.md та стани без макета.
const alerts = require("../tests/fixtures/alerts");
const kyiv = require("../tests/fixtures/kyiv");

module.exports = ({ at, data }) => {
  const now = at("10:10");
  const show = (body, options = {}) => (run) => run({ now, respond: () => ({ body }), ...options });
  const offline = () => ({ error: "offline" });

  // Кілька оновлень поспіль зі спільними файлами; показується останнє.
  const sequence = (...steps) => async (run) => {
    const files = new Map();
    let result;
    for (const [clock, body, options] of steps) result = await run({ now: at(clock), files, respond: () => ({ body }), ...options });
    return result;
  };

  const two = data.twoDays(["09:00-11:30", "17:00-20:30"], ["03:00-06:30", "13:00-16:30"]);

  return [
    ["S01 Світло є", show(data.today("17:00-20:30"))],
    ["S02 Відключення триває", show(data.typical)],
    ["S03 Сьогодні й завтра", show(two)],
    ["S04 Без відключень сьогодні", show(data.empty)],
    ["S05 Без відключень два дні", show(data.twoDays([], []))],
    ["S06 Графік змінено", sequence(["09:00", data.today("17:00-20:30")], ["10:10", data.typical])],
    ["S07 Немає зв'язку", show(null, { respond: offline })],
    ["S08 Не вказано чергу", show(null, { parameter: "" })],
    ["S09 Ракетна небезпека", show(data.today("17:00-20:30"), { config: { ALERT_PREVIEW: "red" } })],
    ["S10 Ракетна, два дні", show(two, { config: { ALERT_PREVIEW: "red" } })],
    ["S11 Дронова небезпека", show(data.today("17:00-20:30"), { config: { ALERT_PREVIEW: "yellow" } })],
    ["S12 Дронова, два дні", show(two, { config: { ALERT_PREVIEW: "yellow" } })],
    ["Непідтверджена тривога", async (run) => {
      const files = new Map();
      const respond = (ok) => (url) => (!url.includes("ukrainealarm") ? { body: data.typical } : ok ? { body: alerts.red } : { error: "offline" });
      await run({ now: at("10:05"), files, parameter: "4.2;KEY", respond: respond(true) });
      return run({ now: at("10:15"), files, parameter: "4.2;KEY", respond: respond(false) });
    }],
    ["Тривога без графіка", show(null, { respond: offline, config: { ALERT_PREVIEW: "yellow" } })],
    ["Зараз буде", sequence(["15:10", data.today("15:00-18:00")], ["16:59", data.today("15:00-17:00")])],
    ["Можливе відключення", show(data.today("10:00-12:00/2", "17:00-20:30"))],
    ["Наступне завтра", (run) => run({ now: at("22:41"), respond: () => ({ body: data.twoDays(["09:00-11:30"], ["05:30-07:00"]) }) })],
    ["Відключення до завтра", (run) => run({ now: at("22:10"), respond: () => ({ body: data.twoDays(["22:00-24:00"], ["00:00-02:00"]) }) })],
    ["Багато відключень", show(data.today("00:00-01:00", "02:00-02:30", "03:30-04:00", "05:00-07:00", "09:00-11:30", "12:30-13:00", "14:00-14:30", "17:00-20:30", "23:00-24:00"))],
  ];
};

// Стани квадратного, прямокутного й маленького віджетів із
// specs/002-compact-widgets/contracts/widget-sizes.md.
module.exports.compact = ({ at, data }) => {
  const now = at("10:10");
  const show = (body, options = {}) => (run) => run({ now, respond: () => ({ body }), ...options });
  const offline = () => ({ error: "offline" });
  const unconfirmed = async (run) => {
    const files = new Map();
    const respond = (alert) => (url) => (url.includes("ukrainealarm") ? alert : { body: data.typical });
    await run({ now: at("10:05"), files, parameter: "4.2;KEY", respond: respond({ body: alerts.red }) });
    return run({ now: at("10:15"), files, parameter: "4.2;KEY", respond: respond({ error: "offline" }) });
  };
  const soon = async (run) => {
    const files = new Map();
    await run({ now: at("15:10"), files, respond: () => ({ body: data.today("15:00-18:00") }) });
    return run({ now: at("16:59"), files, respond: () => ({ body: data.today("15:00-17:00") }) });
  };
  return [
    ["Світло є", show(data.today("17:00-20:30"))],
    ["Відключення триває", show(data.typical)],
    ["Без відключень", show(data.empty)],
    ["Зараз буде", soon],
    ["Можливо", show(data.today("10:00-12:00/2", "17:00-20:30"))],
    ["Ракетна", show(data.today("17:00-20:30"), { config: { ALERT_PREVIEW: "red" } })],
    ["Дронова", show(data.typical, { config: { ALERT_PREVIEW: "yellow" } })],
    ["Непідтверджена", unconfirmed],
    ["Не вказано чергу", show(null, { parameter: "" })],
    ["Немає даних", show(null, { respond: offline })],
    ["Тривога без даних", show(null, { respond: offline, config: { ALERT_PREVIEW: "yellow" } })],
    ["Наступне завтра", show(data.twoDays([], ["05:30-07:00"]), { now: at("16:41") })],
    ["Відключення до завтра", show(data.twoDays(["22:00-24:00"], ["00:00-02:00"]), { now: at("22:10") })],
    ["Багато відключень", show(data.today("00:00-01:00", "02:00-02:30", "05:00-07:00", "09:00-11:30", "12:30-13:00", "14:00-14:30", "17:00-20:30", "23:00-24:00"))],
  ];
};

// Київ, усі розміри: specs/003-kyiv-schedule/contracts/widget-behavior.md.
module.exports.kyiv = ({ at }) => {
  const { TODAY, TOMORROW, applies, waiting, emergency, answer } = kyiv;
  const show = (group, options = {}, service = {}) => (run) =>
    run({ now: at("10:10"), parameter: "Хрещатик 12", respond: kyiv.service({ group, ...service }).respond, ...options });
  const alert = (level) => ({ config: { ALERT_PREVIEW: level } });
  const plan = answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW), "56.1");
  const halt = answer(emergency(TODAY), emergency(TOMORROW), "56.1");
  const many = () => ["бул. Шевченка Тараса", "вул. Шевченка Тараса (Бортничі)", "вул. Шевченка Тараса (Троєщина)"].map((v, id) => ({ id, v, d: 1 }));
  return [
    ["Київ: світло є", show(plan)],
    ["Київ: відключення", show(answer(applies(TODAY, "09:00-11:30", "17:00-20:30"), applies(TOMORROW, "03:00-06:30"), "56.1"))],
    ["Київ: можливе", show(answer(applies(TODAY, "10:00-12:00/Possible"), waiting(TOMORROW)))],
    ["Київ: тривога", show(plan, alert("red"))],
    ["Київ: графіка немає", show(answer(waiting(TODAY), waiting(TOMORROW)))],
    ["Екстрені", show(halt)],
    ["Екстрені, ракетна", show(halt, alert("red"))],
    ["Екстрені, дронова", show(halt, alert("yellow"))],
    ["Немає адреси", show(plan, { parameter: "" })],
    ["Немає будинку", show(plan, { parameter: "Хрещатик" })],
    ["Вулицю не знайдено", show(plan, { parameter: "Неіснуюча 5" })],
    ["Кілька вулиць", show(plan, { parameter: "Шевченка 5" }, { streets: many })],
    ["Кілька вулиць, тривога", show(plan, { parameter: "Шевченка 5", ...alert("red") }, { streets: many })],
    ["Будинок не знайдено", show(plan, { parameter: "Хрещатик 99" })],
    ["Кілька вводів", show(plan, { parameter: "Хрещатик 10" })],
    ["Не підтверджено", show({ group: null })],
  ];
};
