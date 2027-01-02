"use strict";
// Приклади eWidget.js для тестів Kotlin: specs/005-android-app/contracts/parity.md.
// Файли iPhone тут лише читаються. Однаковий eWidget.js завжди дає однакові приклади.
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const { loadWidget } = require(path.join(root, "tests", "helpers", "load-widget.js"));
const schedule = require(path.join(root, "tests", "fixtures", "schedule.js"));
const alerts = require(path.join(root, "tests", "fixtures", "alerts.js"));
const kyiv = require(path.join(root, "tests", "fixtures", "kyiv.js"));

const target = path.join(root, "android", "core", "src", "test", "resources", "vectors");
const source = /version=(\d+\.\d+)/.exec(fs.readFileSync(path.join(root, "eWidget.js"), "utf8"))[1];
const MINUTE = 60000;
const at = (clock, date = "2026-12-25") => Date.parse(`${date}T${clock}:00+02:00`);

function save(name, cases) {
  const names = new Set(cases.map((item) => item.name));
  if (names.size !== cases.length) throw new Error(`${name}: однакові назви випадків`);
  const lines = cases.map((item) => `    ${JSON.stringify(item)}`).join(",\n");
  fs.writeFileSync(path.join(target, `${name}.json`), `{\n  "source": "${source}",\n  "cases": [\n${lines}\n  ]\n}\n`);
  console.log(`${name}: ${cases.length}`);
}

// ---------- Час ----------

function timeCases(api) {
  const moments = [
    "2026-12-25T08:10:00Z", "2026-12-24T22:00:00Z", "2026-12-24T21:59:59Z", "2026-07-01T20:59:00Z", "2026-07-01T21:00:00Z",
    "2027-03-28T00:59:00Z", "2027-03-28T01:00:00Z", "2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z", "2026-12-31T22:00:00Z",
  ];
  const wanted = [
    ["2026-12-25", 0], ["2026-12-25", 610], ["2026-12-25", 1440], ["2027-03-28", 0], ["2027-03-28", 150], ["2027-03-28", 210],
    ["2027-03-28", 240], ["2027-03-28", 1440], ["2026-10-25", 0], ["2026-10-25", 180], ["2026-10-25", 210], ["2026-10-25", 240],
    ["2026-10-25", 1440],
  ];
  const minutes = [0, 1, 6, 30, 59, 60, 61, 90, 119, 210, 410, 570, 720, 1005, 1439, 1440, 1470, 2880];
  return [
    ...moments.map((text) => ({
      name: `київський час ${text}`, input: { kind: "parts", ms: Date.parse(text) }, expected: api.kyivParts(Date.parse(text)),
    })),
    ...wanted.map(([date, minute]) => ({
      name: `момент ${date} ${minute}`, input: { kind: "moment", date, minute }, expected: api.kyivMoment(date, minute),
    })),
    ...[["2026-12-31", 1], ["2027-01-01", -1], ["2028-02-28", 1]].map(([date, days]) => ({
      name: `дата ${date} ${days}`, input: { kind: "shift", date, days }, expected: api.shiftDate(date, days),
    })),
    ...minutes.map((minute) => ({
      name: `тексти ${minute}`, input: { kind: "texts", minute },
      expected: { clock: api.clock(minute), hours: api.hoursText(minute), countdown: api.countdownText(minute) },
    })),
  ];
}

// ---------- Місце й адреса ----------

const PLACES = [
  "", "   ", "4.2", " 4,2 ", "12.1", "04.2", "3", "42", "4.2.1", "123.4", "Хрещатик, 12", "вул. Хрещатик, 12", "хрещатик 12",
  "Xpeщaтик, 12", "Шевченка Тараса бул., 5", "Тараса Шевченка бульвар 5", "Хрещатик", "Київ",
];
const ADDRESSES = [
  "Хрещатик, 12", "вул. Хрещатик, 12", "вулиця Хрещатик 12", "ХРЕЩАТИК,12", "Xpeщaтик, 12", "Хрещатик 12 Б", "Хрещатик 12б",
  "Хрещатик, 12/2", "Хрещатик, 23-27", "Хрещатик, 10 ввод 1", "Хрещатик, 10 ввід 2", "Хрещатик, буд. 12", "Хрещатик будинок 12",
  "Хрещатик, 12, кв. 5", "Хрещатик, 12 квартира 45", "пр-т Миру, 5", "Миру просп., 5", "Миру проспект 5", "б-р Шевченка, 1",
  "пров. 1-й Дружби, 5", "1-й Дружби 5", "1-й Дружби", "Сім'ї Житецьких, 1", "Сім’ї Житецьких 1", "Сімʼї Житецьких, 8А",
  "Дніпровська набережна, 1", "наб. Дніпровська, 1", "Садово-Набережна, 5", "Набережна, 5", "8 Березня, 5", "8 Березня 5",
  "Героїв Дніпра 10 ввод 2", "Хрещатик", "вул. Хрещатик", "12", "3", ", 12", "вул., 12", "Хрещатик, ", "Хрещатик,, 12",
  "Дарницький, пров. 1-й Садовий, 5", "  Хрещатик ,  12  ", "Івана Франка 5 а", "О'Коннора, 1",
];

function placeCases(api) {
  return PLACES.map((input) => {
    const place = api.placeOf(input);
    return {
      name: `місце «${input}»`, input,
      expected: place && { city: place.city, id: place.id, value: place.value, region: place.regionId },
    };
  });
}

function addressCases(api) {
  return ADDRESSES.map((input) => {
    try {
      return { name: `адреса «${input}»`, input, expected: api.parseAddress(input) };
    } catch (error) {
      return { name: `адреса «${input}»`, input, expected: { problem: error.kind } };
    }
  });
}

// ---------- Графік Франківська ----------

function scheduleCases(api) {
  const { day, today, twoDays, TODAY, TOMORROW } = schedule;
  const answers = {
    "типовий день": schedule.typical,
    "порожня відповідь": schedule.empty,
    "лише завтра": schedule.onlyTomorrow,
    "інша черга": schedule.otherQueue,
    "зламана дата": schedule.broken,
    "не масив": { error: "x" },
    "два дні": twoDays(["09:00-11:30"], ["00:00-03:00", "20:00-24:00"]),
    "до півночі як 00:00": today("20:00-00:00"),
    "через північ": today("22:30-01:00"),
    "неповні півгодини": today("09:10-10:20"),
    "можливе відключення": today("09:00-12:00/2", "10:00-11:00"),
    "увесь день": today("00:00-24:00"),
    "без відключень": today(),
    "невідомий час": today("25:00-26:00"),
    "невідомі хвилини": today("10:75-11:00"),
    "інтервали не масив": [{ ...day(TODAY, []), queues: { 4.2: "x" } }],
    "дата зі словами": [day(`${TODAY} (п'ятниця)`, ["09:00-10:00"]), day(TOMORROW, [])],
    "без часу затвердження": [{ ...day(TODAY, ["09:00-10:00"]), scheduleApprovedSince: null }],
    "без жодного часу": [{ ...day(TODAY, ["09:00-10:00"]), scheduleApprovedSince: null, createdAt: null }],
  };
  return Object.entries(answers).map(([name, body]) => {
    const input = { body, queue: "4.2", date: "2026-12-25" };
    try {
      const { today: first, tomorrow } = api.parseSchedule(body, input.queue, input.date);
      const periods = api.periodsOf(first.cells);
      return { name, input, expected: { today: first, tomorrow, periods, off: api.offMinutes(first.cells) } };
    } catch (error) {
      return { name, input, expected: { error: true } };
    }
  });
}

// ---------- Послідовності ----------

const pick = ({ version, queue, ...state }) => state;
const pushOf = ({ identifier, title, body, sound, nextTriggerDate }) => ({
  id: identifier, title, body, sound: Boolean(sound), at: nextTriggerDate ? new Date(nextTriggerDate).getTime() : null,
});

// Київська адреса визначається окремо, тож тут її вже збережено.
async function sequence(name, place, steps, config = {}) {
  const phone = { pending: [] };
  const files = new Map();
  const results = [];
  if (place !== "4.2") {
    const { api } = await loadWidget({});
    files.set(`/documents/ewidget-${api.placeOf(place).id}-address.json`,
      JSON.stringify({ street: { id: 997, d: 902, v: "вул. Хрещатик" }, house: { id: 107, v: "12" }, group: "3.1" }));
  }
  for (const { now, body } of steps) {
    const { api, env } = await loadWidget({
      now, files, phone, parameter: place, config,
      respond: (url) => {
        if (url.includes("/alerts/")) return { body: alerts.none };
        return body === null ? { error: "offline" } : { body };
      },
    });
    await api.build();
    const id = api.placeOf(place).id;
    const saved = env.files.get(`/documents/ewidget-${id}.json`);
    results.push({
      state: saved ? pick(JSON.parse(saved)) : null,
      notices: env.scheduled.filter((item) => !item.nextTriggerDate).map(pushOf),
      reminders: [...phone.pending].map(pushOf).sort((a, b) => a.at - b.at),
    });
    // iOS показує нагадування сама, і воно зникає із запланованих.
    phone.pending = phone.pending.filter((item) => new Date(item.nextTriggerDate).getTime() > now);
  }
  return { name, input: { place, steps, config }, expected: results };
}

async function sequenceCases() {
  const { today, twoDays, day, TOMORROW } = schedule;
  const { answer, applies, waiting, emergency, TODAY: D1, TOMORROW: D2 } = kyiv;
  const typical = schedule.typical;
  const step = (clock, body, date) => ({ now: at(clock, date), body });
  const next = "2026-12-26";
  const address = "Хрещатик, 12";
  return Promise.all([
    sequence("перший запуск без подій", "4.2", [step("10:10", typical)]),
    sequence("однакові відповіді", "4.2", [step("10:10", typical), step("10:20", typical)]),
    sequence("графік змінено", "4.2", [step("10:10", typical), step("10:20", today("09:00-11:30", "18:00-20:30")), step("10:30", today("09:00-11:30", "18:00-20:30"))]),
    sequence("відключення перенесено", "4.2", [step("08:10", typical), step("08:20", today("10:00-12:30", "17:00-20:30"))]),
    sequence("скорочено поточне", "4.2", [step("10:10", typical), step("10:20", today("09:00-11:00", "17:00-20:30")), step("10:50", today("09:00-11:00", "17:00-20:30"))]),
    sequence("подовжено поточне", "4.2", [step("10:10", typical), step("10:20", today("09:00-13:00", "17:00-20:30"))]),
    sequence("поточне скасовано", "4.2", [step("10:10", typical), step("10:20", today("17:00-20:30"))]),
    sequence("поточне до кінця доби", "4.2", [step("20:10", today("20:00-22:00")), step("20:20", twoDays(["20:00-24:00"], []))]),
    sequence("зміна меж скорочення", "4.2", [step("10:10", typical), step("10:20", today("09:00-11:00", "17:00-20:30")), step("10:30", today("09:00-12:00", "17:00-20:30"))]),
    sequence("з'явилося завтра", "4.2", [step("10:10", typical), step("18:00", twoDays(["09:00-11:30", "17:00-20:30"], ["03:00-06:30"])), step("18:10", twoDays(["09:00-11:30", "17:00-20:30"], ["03:00-07:30"]))]),
    sequence("завтра без відключень", "4.2", [step("10:10", typical), step("18:00", twoDays(["09:00-11:30", "17:00-20:30"], []))]),
    sequence("зникнення з підтвердженням", "4.2", [step("10:10", typical), step("10:20", []), step("10:23", []), step("10:26", []), step("10:40", [])]),
    sequence("зникнення не підтвердилося", "4.2", [step("10:10", typical), step("10:20", []), step("10:26", typical)]),
    sequence("зникло завтра", "4.2", [step("18:00", twoDays(["17:00-20:30"], ["03:00-06:30"])), step("18:10", today("17:00-20:30")), step("18:16", today("17:00-20:30"))]),
    sequence("північ", "4.2", [step("23:50", twoDays(["20:00-24:00"], ["00:00-03:00", "20:00-22:00"])), step("00:10", [day(TOMORROW, ["00:00-03:00", "20:00-22:00"])], next)]),
    sequence("північ зі зміною", "4.2", [step("23:50", twoDays(["20:00-24:00"], ["00:00-03:00"])), step("00:10", [day(TOMORROW, ["00:00-02:00"])], next)]),
    sequence("північ без мережі", "4.2", [step("23:50", twoDays(["20:00-24:00"], ["00:00-03:00"])), step("00:10", null, next)]),
    sequence("північ без графіка на завтра", "4.2", [step("23:50", typical), step("00:10", [day(TOMORROW, ["00:00-02:00"])], next)]),
    sequence("збій і пізніше зміна", "4.2", [step("10:10", typical), step("10:20", null), step("10:30", today("09:00-11:30"))]),
    sequence("зламана відповідь", "4.2", [step("10:10", typical), step("10:20", schedule.broken)]),
    sequence("застарілий стан", "4.2", [step("10:10", typical), step("11:00", today("09:00-10:00"), next)]),
    sequence("годинник назад", "4.2", [step("10:10", typical), step("09:00", today("09:00-10:00"))]),
    sequence("зміна на можливе", "4.2", [step("10:10", typical), step("10:20", today("09:00-11:30", "17:00-20:30/2"))]),
    sequence("вночі без звуку", "4.2", [step("22:50", typical), step("23:10", today("09:00-11:30")), step("23:20", twoDays(["09:00-11:30"], ["03:00-06:30", "07:00-08:00"]))]),
    sequence("нагадування вимкнено", "4.2", [step("10:10", typical)], { REMINDERS: false }),
    sequence("сповіщення вимкнено", "4.2", [step("10:10", typical), step("10:20", today("09:00-11:30"))], { NOTIFICATIONS: false }),
    sequence("за 30 хвилин і тихі години 22–6", "4.2", [step("16:35", twoDays(["17:00-20:30", "22:30-24:00"], ["00:00-06:30"]))], { REMINDER_MINUTES: 30, QUIET_FROM: 22, QUIET_TO: 6 }),
    sequence("без тихих годин", "4.2", [step("23:10", typical), step("23:20", today("09:00-11:30"))], { QUIET_FROM: 5, QUIET_TO: 5 }),
    sequence("Київ, звичайний день", address, [step("10:10", answer(applies(D1, "09:00-11:30", "17:00-20:30"), waiting(D2)))]),
    sequence("Київ, графік змінено", address, [step("10:10", answer(applies(D1, "09:00-11:30"), waiting(D2))), step("10:20", answer(applies(D1, "09:00-11:30", "17:00-19:00"), applies(D2, "05:00-07:00")))]),
    sequence("Київ, екстрені", address, [
      step("10:10", answer(applies(D1, "17:00-20:30"), applies(D2, "05:00-07:00"))), step("10:20", answer(emergency(D1), waiting(D2))),
      step("10:30", answer(emergency(D1), emergency(D2))), step("12:00", answer(applies(D1, "17:00-20:30"), applies(D2, "05:00-07:00"))),
    ]),
    sequence("Київ, після екстрених без відключень", address, [step("10:10", answer(emergency(D1), waiting(D2))), step("10:20", answer(applies(D1), waiting(D2)))]),
    sequence("Київ, графіка ще немає", address, [step("00:10", answer(waiting(D1), waiting(D2))), step("07:00", answer(applies(D1, "09:00-11:30"), waiting(D2)))]),
    sequence("Київ, графік зник", address, [step("10:10", answer(applies(D1, "17:00-20:30"), waiting(D2))), step("10:20", answer(waiting(D1), waiting(D2))), step("10:30", answer(waiting(D1), waiting(D2)))]),
    sequence("Київ, невідомий статус", address, [step("10:10", answer(applies(D1, "17:00-20:30"), waiting(D2))), step("10:20", answer({ date: D1, status: "Nova" }, waiting(D2)))]),
    sequence("Київ, можливе й точне", address, [step("10:10", answer(applies(D1, "09:00-12:00/Possible", "10:00-11:00"), waiting(D2)))]),
    sequence("Київ, екстрені через північ", address, [step("23:50", answer(emergency(D1), emergency(D2))), step("00:10", answer(emergency(D2), waiting("2026-12-27")), next)]),
  ]);
}

// ---------- Визначення київської адреси ----------

// Запити зіставляються за шляхом і параметрами; t (мітка кешу) не порівнюється.
const requestKey = (text) => {
  const url = new URL(text);
  const params = [...url.searchParams].filter(([key]) => !["c", "t"].includes(key)).sort(([a], [b]) => (a < b ? -1 : 1));
  return `${url.pathname.split("/").pop()}?${params.map(([key, value]) => `${key}=${value}`).join("&")}`;
};

const refOf = ({ street, house, group }) => ({ street: String(street.id), house: String(house.id), group });

async function resolveCase(name, address, options, now = at("10:10")) {
  const typical = kyiv.answer(kyiv.applies(kyiv.TODAY, "17:00-20:30"), kyiv.waiting(kyiv.TOMORROW));
  const service = kyiv.service({ group: typical, ...options });
  const replies = {};
  const { api, env } = await loadWidget({
    now, parameter: address,
    respond: async (url) => {
      const reply = await service.respond(url);
      (replies[requestKey(url)] ??= []).push(reply);
      return reply;
    },
  });
  const place = api.placeOf(address);
  const { state, problem } = await api.loadSchedule(place, now);
  const saved = env.files.get(`/documents/ewidget-${place.id}-address.json`);
  return {
    name, input: { address, now, replies },
    expected: {
      problem: problem ? { kind: problem.kind, options: problem.options } : null,
      group: state ? state.group : null, address: saved ? refOf(JSON.parse(saved)) : null,
    },
  };
}

async function resolveCases() {
  const { STREETS, answer, applies, waiting, TODAY, TOMORROW } = kyiv;
  const day = (group) => answer(applies(TODAY, "17:00-20:30"), waiting(TOMORROW), group);
  const result = [];
  const add = async (...values) => result.push(await resolveCase(...values));
  await add("звичайна адреса", "Хрещатик, 12", {});
  await add("тип вулиці розрізняє", "бул. Шевченка, 5", {});
  await add("кілька вулиць", "Шевченка, 5", {});
  await add("вулицю не знайдено", "Неіснуюча, 5", {});
  await add("будинок не знайдено", "Хрещатик, 99", {});
  await add("потрібен ввід", "Хрещатик, 10", {});
  await add("ввід вказано", "Хрещатик, 10 ввід 2", {});
  await add("літера окремо", "Хрещатик, 12Б", {});
  await add("апостроф і порядок слів", "Сім'ї Житецьких, 1", {});
  await add("коротка назва", "Миру, 5", {});
  await add("набережна як тип", "Дніпровська набережна, 1", {});
  await add("без будинку", "Хрещатик", {});
  const day31 = day("3.1");
  const withIds = (ids, fallback) => ({ q }) => STREETS.filter(({ v }) => v.toLowerCase().includes(q.toLowerCase()))
    .map((row) => ({ ...row, id: ids[q] ?? fallback ?? row.id }));
  const split = { ". Хрещатик": 1, "л. Хрещатик": 1, "ул. Хрещати": 1, ". Хрещати": 2, "ул. Хрещат": 2, "л. Хрещат": 2, ". Хрещат": 3 };
  await add("немає більшості", "Хрещатик, 12", { streets: withIds(split), group: day31 });
  const old = { ". Хрещатик": 5, "л. Хрещатик": 5 };
  await add("старий id у двох перших списках", "Хрещатик, 12", {
    streets: withIds(old, 906), group: ({ street }) => day(street === "5" ? "6.1" : "3.1"),
    houses: ({ street }) => (street === "5" ? [{ id: 1, v: "1" }] : [{ id: 7, v: "12" }]),
  });
  await add("сервіс не відповідає", "Хрещатик, 12", { group: () => ({ status: 500, error: undefined }) });
  await add("група невідома", "Хрещатик, 12", { group: () => ({ group: null }) });
  return result;
}

// ---------- Тривоги ----------

async function alertCases() {
  const now = at("10:10");
  const { region, air, level } = alerts;
  const answers = {
    "немає": { body: alerts.none }, "ракетна": { body: alerts.red }, "дронова": { body: alerts.yellow },
    "обидва рівні": { body: alerts.both }, "без рівнів": { body: alerts.noLevels }, "інший тип": { body: alerts.otherType },
    "порожній масив": { body: [] }, "невідомий рівень": { body: region(air(level("Purple"))) },
    "час без поясу": { body: region(air(level("Red", "2026-12-25T08:00:00"))) },
    "час зі зсувом": { body: region(air(level("Red", "2026-12-25T10:00:00.5+02:00"))) },
    "без часу": { body: region(air(level("Red", null))) },
    "не масив": { body: { message: "x" } }, "не JSON": { body: "<html>" }, "код 401": { status: 401, body: "x" },
    "код 429": alerts.tooMany, "тайм-аут": { error: "timeout" },
    "старий знімок": { body: alerts.none, headers: { "X-Snapshot-Age": "121" } },
    "свіжий знімок": { body: alerts.red, headers: { "x-snapshot-age": "3" } },
  };
  return Promise.all(Object.entries(answers).map(async ([name, reply]) => {
    const { api } = await loadWidget({ now, parameter: "4.2", respond: () => reply });
    const result = await api.loadAlert({ place: api.placeOf("4.2"), alertsKey: "" }, now);
    return {
      name, input: { status: reply.status ?? 200, headers: reply.headers ?? {}, body: reply.error ? null : typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body) },
      expected: result.stale ? { error: true } : { level: result.level, announcedAt: result.announcedAt },
    };
  }));
}

// ---------- Модель вигляду ----------

function viewCases(api) {
  const parse = (body) => api.parseSchedule(body, "4.2", "2026-12-25");
  const { today, twoDays } = schedule;
  const state = (body, more = {}) => ({ ...parse(body), checkedAt: at("10:10"), change: null, shortening: null, missingSince: {}, ...more });
  const days = {
    "типовий": state(schedule.typical),
    "без відключень": state(schedule.empty),
    "увесь день": state(today("00:00-24:00")),
    "можливе": state(today("12:00-14:00/2")),
    "можливе й точне": state(today("12:00-14:00/2", "14:00-16:00")),
    "до кінця доби": state(today("20:00-24:00")),
    "два дні": state(twoDays(["09:00-11:30"], ["03:00-06:30"])),
    "через північ": state(twoDays(["22:00-24:00"], ["00:00-02:30"])),
    "обидва без відключень": state(twoDays([], [])),
    "завтра без відключень": state(twoDays(["09:00-11:30"], [])),
    "відключення лише завтра": state(twoDays([], ["03:00-06:30"])),
    "обидва повністю": state(twoDays(["00:00-24:00"], ["00:00-24:00"])),
    "змінено": state(schedule.typical, { change: { date: "2026-12-25", fromHours: 8, changedAt: at("09:40") } }),
    "змінено без сум": state(schedule.typical, { change: { date: "2026-12-25", fromHours: null, changedAt: at("09:40") } }),
    "зараз буде": state(today("09:00-11:00"), { shortening: { date: "2026-12-25", oldEnd: 750, newEnd: 660, detectedAt: at("10:00") } }),
    "скорочення вчора": state(today("09:00-11:00"), { shortening: { date: "2026-12-24", oldEnd: 750, newEnd: 660, detectedAt: at("10:00", "2026-12-24") } }),
    "екстрені": { ...state(schedule.empty), today: { date: "2026-12-25", published: true, sourceAt: null, cells: Array(48).fill("off"), emergency: true } },
    "короткі відрізки": state(today("00:00-00:30", "01:00-01:30", "23:30-24:00")),
  };
  const moments = ["00:00", "08:59", "09:00", "10:10", "10:44", "10:45", "11:15", "11:16", "11:29", "13:00", "16:59", "20:15", "23:59"];
  const threats = {
    "": null,
    "ракетна": { level: "red", announcedAt: at("10:00"), stale: false, checkedAt: at("10:09") },
    "дронова без часу": { level: "yellow", announcedAt: null, stale: true, checkedAt: at("10:07") },
  };
  const result = [];
  for (const [name, saved] of Object.entries(days)) {
    for (const clock of moments) result.push([`${name}, ${clock}`, saved, at(clock), null]);
    for (const [threat, alert] of Object.entries(threats)) if (alert) result.push([`${name}, ${threat}`, saved, at("10:10"), alert]);
  }
  return result.map(([name, saved, now, alert]) => {
    const { missingSince, ...input } = saved;
    return { name, input: { state: input, now, alert }, expected: api.buildView(saved, now, alert) };
  });
}

async function main() {
  const { api } = await loadWidget({});
  fs.mkdirSync(target, { recursive: true });
  save("time", timeCases(api));
  save("place", placeCases(api));
  save("address", addressCases(api));
  save("schedule", scheduleCases(api));
  save("sequence", await sequenceCases());
  save("resolve", await resolveCases());
  save("alert", await alertCases());
  save("view", viewCases(api));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
