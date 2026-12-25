"use strict";
// Стани S01–S12 із contracts/widget-ui.md та стани без макета.
const alerts = require("../tests/fixtures/alerts");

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

// Стани Q01–Q09 із specs/002-compact-widgets/contracts/widget-sizes.md.
module.exports.small = ({ at, data }) => {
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
    ["Q01 Світло є", show(data.today("17:00-20:30"))],
    ["Q02 Відключення триває", show(data.typical)],
    ["Q03 Без відключень", show(data.empty)],
    ["Q04 Зараз буде", soon],
    ["Q04 Можливо", show(data.today("10:00-12:00/2", "17:00-20:30"))],
    ["Q05 Ракетна", show(data.today("17:00-20:30"), { config: { ALERT_PREVIEW: "red" } })],
    ["Q06 Дронова", show(data.typical, { config: { ALERT_PREVIEW: "yellow" } })],
    ["Q07 Непідтверджена", unconfirmed],
    ["Q08 Не вказано чергу", show(null, { parameter: "" })],
    ["Q09 Немає даних", show(null, { respond: offline })],
    ["Q09 Тривога без даних", show(null, { respond: offline, config: { ALERT_PREVIEW: "yellow" } })],
    ["Наступне завтра", show(data.twoDays([], ["05:30-07:00"]), { now: at("16:41") })],
    ["Відключення до завтра", show(data.twoDays(["22:00-24:00"], ["00:00-02:00"]), { now: at("22:10") })],
    ["Багато відключень", show(data.today("00:00-01:00", "02:00-02:30", "05:00-07:00", "09:00-11:30", "12:30-13:00", "14:00-14:30", "17:00-20:30", "23:00-24:00"))],
  ];
};

// Стани C01–C09: ті самі дані, що й у квадратного віджета.
module.exports.circular = (tools) => module.exports.small(tools).map(([name, build]) => [name.replace(/^Q\d+ /, ""), build]);
