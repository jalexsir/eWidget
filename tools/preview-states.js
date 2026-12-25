"use strict";
// Стани S01–S12 із contracts/widget-ui.md та стани без макета.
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

  return [
    ["S01 Світло є", show(data.today("17:00-20:30"))],
    ["S02 Відключення триває", show(data.typical)],
    ["S04 Без відключень сьогодні", show(data.empty)],
    ["S07 Немає зв'язку", show(null, { respond: offline })],
    ["S08 Не вказано чергу", show(null, { parameter: "" })],
    ["Зараз буде", sequence(["15:10", data.today("15:00-18:00")], ["16:59", data.today("15:00-17:00")])],
    ["Можливе відключення", show(data.today("10:00-12:00/2", "17:00-20:30"))],
    ["Багато відключень", show(data.today("00:00-01:00", "02:00-02:30", "03:30-04:00", "05:00-07:00", "09:00-11:30", "12:30-13:00", "14:00-14:30", "17:00-20:30", "23:00-24:00"))],
  ];
};
