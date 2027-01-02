// eWidget module api=1 version=1.12
// eWidget: відключення світла та повітряні тривоги, Івано-Франківськ і Київ.
// Модуль для Scriptable: його завантажує і показує eWidget-loader.js, окремо він не працює.
// Після кожної зміни збільшуйте номер на 0.01 тут, у першому рядку, і у VERSION.
// Угода із завантажувачем: specs/004-auto-update-loader/contracts/module-api.md
// Parameter віджета:
//   4.2, 4.2;КЛЮЧ або 4.2 КЛЮЧ          черга, Івано-Франківськ
//   Хрещатик, 12 або Хрещатик, 12;КЛЮЧ  адреса, Київ
// Тривоги працюють без ключа. Ключ Ukraine Alarm потрібен лише як запасне джерело.

const VERSION = "1.12";

const TEST = typeof __EWIDGET_TEST__ === "undefined" ? null : __EWIDGET_TEST__;

// ============================================================
// 1. НАЛАШТУВАННЯ
// ============================================================

// Власні значення вказуйте в SETTINGS завантажувача: цей файл замінює кожне оновлення.
const CONFIG = {
  GROUP: "",               // черга або київська адреса, якщо Parameter порожній
  THEME_COLOR: "",         // колір оформлення, напр. "34C759"; порожньо = жовтий
  NOTIFICATIONS: true,     // сповіщення про зміну графіка
  REMINDERS: true,         // нагадування перед вимкненням і поверненням світла
  REMINDER_MINUTES: 15,    // за скільки хвилин нагадувати
  QUIET_FROM: 23,          // з цієї години сповіщення без звуку
  QUIET_TO: 7,             // з цієї години звук знову є
  ALERTS_API_KEY: "",      // лише в Parameter або SETTINGS: цей файл доступний усім
  ALERTS_REGION_ID: "632", // громада Івано-Франківська
  ALERTS_REGION_ID_KYIV: "31", // м. Київ
  ALERT_PREVIEW: null,     // "red" або "yellow" показує тривогу для перевірки вигляду
  PREVIEW_SIZE: "medium",  // перегляд у застосунку: "medium", "small", "circular" або "rectangular"
  REFRESH_MINUTES: 15,     // найбільша пауза між оновленнями
  ALERT_REFRESH_IDLE: 5,   // через скільки хвилин перевіряти, коли тривоги немає
  ALERT_REFRESH_ACTIVE: 1, // те саме під час тривоги
  ...(TEST ? TEST.overrides : {}),
};

const SITE = "https://svitlo.oe.if.ua";
const SCHEDULE_API = "https://be-svitlo.oe.if.ua/schedule-by-queue?queue=";
const KYIV_SITE = "https://pro.kyiv.ua/grafik-vidklyuchennya-svitla/";
const KYIV_API = "https://pro.kyiv.ua/wp-json/pk-adresa/v1";
// Публічне дзеркало Ukraine Alarm без ключа. Ліміт офіційного API спільний для всіх
// пристроїв з одним ключем, тому туди йдемо, лише коли дзеркало не відповіло.
const ALERTS_MIRROR = "https://siren.pp.ua/api/v3/alerts/";
const ALERTS_API = "https://api.ukrainealarm.com/api/v3/alerts/";

const MINUTE = 60000;
const DAY_MINUTES = 1440;
const SLOT = 30;
const SLOTS = 48;

// ============================================================
// 2. ЛОГІКА
// ============================================================

// ---------- Час ----------

const kyivFormat = (() => {
  const options = {
    hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  };
  try {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "Europe/Kyiv" });
  } catch (error) {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "Europe/Kiev" });
  }
})();

function kyivParts(ms) {
  const part = {};
  for (const { type, value } of kyivFormat.formatToParts(new Date(ms))) part[type] = value;
  return { date: `${part.year}-${part.month}-${part.day}`, minute: (Number(part.hour) % 24) * 60 + Number(part.minute) };
}

const dateNumber = (date) => Date.parse(`${date}T00:00:00Z`);

function shiftDate(date, days) {
  return new Date(dateNumber(date) + days * DAY_MINUTES * MINUTE).toISOString().slice(0, 10);
}

// Момент, коли годинник у Києві показує вказану хвилину доби.
function kyivMoment(date, minute) {
  const wanted = dateNumber(date) + minute * MINUTE;
  let moment = wanted - 120 * MINUTE;
  for (let i = 0; i < 2; i++) {
    const shown = kyivParts(moment);
    moment += wanted - (dateNumber(shown.date) + shown.minute * MINUTE);
  }
  return moment;
}

const pad = (value) => String(value).padStart(2, "0");
const clock = (minute) => `${pad(Math.floor(minute / 60) % 24)}:${pad(minute % 60)}`;
const clockAt = (ms) => clock(kyivParts(ms).minute);

function hoursText(minutes) {
  if (minutes > 0 && minutes < 60) return `${minutes}хв`;
  return `${String(Math.round(minutes / 6) / 10).replace(".", ",")}г`;
}

function countdownText(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}г` : "", rest ? `${rest}хв` : ""].filter(Boolean).join(" ");
}

// ---------- Адреса в Києві ----------

// Проблема, яку може виправити користувач: contracts/widget-behavior.md, «Повідомлення».
class AddressProblem extends Error {
  constructor(kind, options = []) {
    super(kind);
    this.kind = kind;
    this.options = options;
  }
}

const LOOKALIKES = { a: "а", b: "в", c: "с", e: "е", h: "н", i: "і", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х", y: "у" };
const STREET_TYPES = {
  вул: "вул", вулиця: "вул", пров: "пров", провулок: "пров", просп: "просп", проспект: "просп",
  бул: "бул", бульв: "бул", бульвар: "бул", пл: "пл", площа: "пл", наб: "наб", набережна: "наб",
  узвіз: "узвіз", шосе: "шосе", майдан: "майдан", туп: "туп", тупик: "туп", сел: "сел", селище: "сел",
  дорога: "дорога", алея: "алея",
};

const normalizeText = (value) => String(value ?? "").normalize("NFC").toLowerCase()
  .replace(/[a-z]/g, (char) => LOOKALIKES[char] || char)
  .replace(/[’‘ʼ`′]/g, "'").replace(/\s+/g, " ").trim();
const houseKey = (value) => normalizeText(value).replace(/ввід/g, "ввод").replace(/ /g, "");
const wordsOf = (value) => normalizeText(value).split(/[^\p{L}\p{N}']+/u).filter((word) => /[\p{L}\p{N}]/u.test(word));
const plainWord = (word) => word.replace(/'/g, "");

// Тип вулиці в назві від сервісу може стояти не на початку: «Дарницький,пров.1-й Садовий».
function streetName(value) {
  const words = wordsOf(value).map(plainWord);
  const at = words.findIndex((word) => STREET_TYPES[word]);
  return at < 0 ? { type: null, words } : { type: STREET_TYPES[words[at]], words: words.filter((_, i) => i !== at) };
}

// Будинок стоїть після коми або є останнім словом, що починається з цифри.
function splitHouse(text) {
  for (let at = text.indexOf(","); at >= 0; at = text.indexOf(",", at + 1)) {
    if (/^\s*\d/.test(text.slice(at + 1))) return [text.slice(0, at), text.slice(at + 1)];
  }
  const parts = text.split(" ");
  const isHouse = (part, i) => i > 0 && /^\d/.test(part) && !/^\d+-(й|я|а|ша|га|та|го)$/.test(part);
  const at = parts.reduce((found, part, i) => (isHouse(part, i) ? i : found), -1);
  if (at < 0) return [text, ""];
  const letter = /^\p{L}$/u.test(parts[at + 1] || "") ? 2 : 1; // «12 Б»
  return [[...parts.slice(0, at), ...parts.slice(at + letter)].join(" "), parts.slice(at, at + letter).join(" ")];
}

function parseAddress(value) {
  let text = normalizeText(value).replace(/пр-т/g, "просп").replace(/б-р/g, "бул")
    .replace(/[\s,]*(^|[\s,])кв(артира)?\.?\s*\d+$/, "").replace(/(^|[\s,])буд(инок)?\.?\s*(?=\d)/, ", ");
  const entrance = /[\s,]+вв[оі]д\s*(\d+)$/.exec(text);
  if (entrance) text = text.slice(0, entrance.index);
  const [street, number] = splitHouse(text);
  let words = wordsOf(street);
  if (!words.some((word) => /\p{L}/u.test(word))) throw new AddressProblem("street-missing");
  if (!number.trim()) throw new AddressProblem("house-missing");
  const at = STREET_TYPES[words[0]] ? 0 : words.length - 1;
  const typeWord = STREET_TYPES[words[at]] && words.length > 1 ? words[at] : null;
  if (typeWord) words = words.filter((_, i) => i !== at);
  return {
    type: typeWord && STREET_TYPES[typeWord],
    typeWord,
    words: words.map(plainWord),
    queries: words.map((word) => word.split("'").sort((a, b) => b.length - a.length)[0]).sort((a, b) => b.length - a.length),
    house: number.trim() + (entrance ? ` ввод ${entrance[1]}` : ""),
  };
}

// ---------- Місце ----------

const CITIES = {
  if: {
    name: "Івано-Франківськ", site: SITE, region: () => CONFIG.ALERTS_REGION_ID,
    caption: ({ value }) => `черга ${value}`, corner: ({ value }) => value, notice: ({ value }) => value,
  },
  kyiv: {
    name: "Київ", site: KYIV_SITE, region: () => CONFIG.ALERTS_REGION_ID_KYIV,
    caption: ({ group }) => `група ${group || "?"}`, corner: ({ group }) => `гр. ${group || "?"}`,
    notice: ({ group }) => `група ${group || "?"}`,
  },
};

function textHash(text) {
  let hash = 5381;
  for (const char of text) hash = (hash * 33 + char.charCodeAt(0)) % 4294967296;
  return hash.toString(36);
}

// Різні записи однієї адреси мають спільний ідентифікатор, який її не розкриває.
function addressId(value) {
  try {
    const { type, words, house } = parseAddress(value);
    return `kyiv-${textHash([type, ...[...words].sort(), houseKey(house)].join("|"))}`;
  } catch (error) {
    return `kyiv-${textHash(normalizeText(value))}`;
  }
}

// Номер черги означає Івано-Франківськ, будь-який інший текст є адресою в Києві.
function placeOf(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const queue = normalizeQueue(text);
  const place = queue ? { city: "if", id: queue, value: queue } : { city: "kyiv", id: addressId(text), value: text };
  return { ...place, regionId: CITIES[place.city].region() };
}

// ---------- Налаштування ----------

const KEY_SECRET = "ewidget.alertsKey";
const PLACE_SECRET = "ewidget.queue"; // назва з часів, коли була лише черга

function normalizeQueue(value) {
  const queue = String(value ?? "").trim().replace(",", ".");
  return /^\d{1,2}\.\d{1,2}$/.test(queue) ? queue : null;
}

function parseParameter(value) {
  const text = String(value ?? "");
  // Після черги ключ можна відділити й пробілом. В адресі пробіл є частиною назви.
  const spaced = /^\s*(\d{1,2}[.,]\d{1,2}),?\s+([^\s;|]\S*)\s*$/.exec(text);
  if (spaced) return { place: placeOf(spaced[1]), alertsKey: spaced[2] };
  const at = text.search(/[;|]/);
  return at < 0 ? { place: placeOf(text), alertsKey: "" } : { place: placeOf(text.slice(0, at)), alertsKey: text.slice(at + 1).trim() };
}

const readSecret = (name) => (Keychain.contains(name) ? Keychain.get(name) : "");

function writeSecret(name, value) {
  if (trialRun) return;
  if (value) Keychain.set(name, value);
  else if (Keychain.contains(name)) Keychain.remove(name);
}

// У віджеті все визначає Parameter. Застосунок його не бачить,
// тому віджет лишає місце й ключ у Keychain.
function readSettings() {
  if (config.runsInWidget) {
    const parameter = parseParameter(args.widgetParameter);
    const settings = {
      place: parameter.place || placeOf(CONFIG.GROUP),
      alertsKey: parameter.alertsKey || CONFIG.ALERTS_API_KEY,
    };
    if (settings.place) {
      writeSecret(PLACE_SECRET, settings.place.value);
      writeSecret(KEY_SECRET, settings.alertsKey);
    }
    return settings;
  }
  const query = args.queryParameters || {};
  return {
    place: placeOf(query.queue) || placeOf(query.address) || placeOf(CONFIG.GROUP) || placeOf(readSecret(PLACE_SECRET)),
    alertsKey: CONFIG.ALERTS_API_KEY || readSecret(KEY_SECRET),
  };
}

const KINDS = { medium: "medium", small: "small", accessoryCircular: "circular", accessoryRectangular: "rectangular" };

let trialKind = null; // розкладка, яку саме перевіряє пробна побудова

// Розкладка: medium, small, circular, rectangular або null для непідтримуваного розміру.
function widgetKind() {
  if (trialKind) return trialKind;
  if (config.runsInWidget) return KINDS[config.widgetFamily] || null;
  const query = args.queryParameters || {};
  const wanted = query.size || (query.queue || query.address ? "medium" : CONFIG.PREVIEW_SIZE);
  return Object.values(KINDS).includes(wanted) ? wanted : "medium";
}

function scriptUrl(place, kind) {
  const url = URLScheme.forRunningScript();
  const query = [];
  if (place) query.push(`${place.city === "if" ? "queue" : "address"}=${encodeURIComponent(place.value)}`);
  if (kind && kind !== "medium") query.push(`size=${kind}`);
  return query.length ? `${url}${url.includes("?") ? "&" : "?"}${query.join("&")}` : url;
}

// ---------- Файли та мережа ----------

// Пробна побудова нічого не записує й не сповіщає. Її відповіді мережі
// отримує наступна звичайна побудова, тому запити не повторюються.
let trialRun = false;
const trialReplies = new Map();

function filePath(name) {
  const files = FileManager.local();
  return files.joinPath(files.documentsDirectory(), name);
}

function readJson(name) {
  try {
    const path = filePath(name);
    return FileManager.local().fileExists(path) ? JSON.parse(FileManager.local().readString(path)) : null;
  } catch (error) {
    console.warn(`Файл ${name} не прочитано`);
    return null;
  }
}

function writeJson(name, value) {
  if (trialRun) return true;
  try {
    FileManager.local().writeString(filePath(name), JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Файл ${name} не збережено: ${error.message}`);
    return false;
  }
}

function httpGet(url, headers, timeout) {
  const replies = trialReplies.get(url) || [];
  if (!trialRun && replies.length) return replies.shift();
  const reply = sendRequest(url, headers, timeout);
  if (trialRun) trialReplies.set(url, [...replies, reply]);
  return reply;
}

async function sendRequest(url, headers, timeout) {
  const request = new Request(url);
  request.headers = headers;
  request.timeoutInterval = timeout;
  const text = await request.loadString();
  return { status: request.response.statusCode, headers: request.response.headers || {}, text };
}

// ---------- Графік: розбір відповіді ----------

function parseClock(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value).trim());
  const minute = match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  if (!(minute <= DAY_MINUTES) || Number(match[2]) > 59) throw new Error(`Невідомий час: ${value}`);
  return minute;
}

function parseDate(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(String(value));
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

function parsePublished(value) {
  const date = parseDate(value);
  const time = /(\d{1,2}):(\d{2})/.exec(String(value));
  return date && time ? kyivMoment(date, Number(time[1]) * 60 + Number(time[2])) : null;
}

// Інтервали {start, end, state} у хвилинах; «можливо» не перезаписує «відключення».
function fillCells(intervals) {
  const cells = Array(SLOTS).fill("on");
  for (const { start, end, state } of intervals) {
    const last = Math.ceil(end / SLOT);
    for (let i = Math.floor(start / SLOT); i < last; i++) if (cells[i] !== "off") cells[i] = state;
  }
  return cells;
}

function buildCells(intervals) {
  return fillCells(intervals.map(({ from, to, status }) => {
    const start = parseClock(from);
    const end = parseClock(to);
    const state = Number(status) === 1 ? "off" : "possible";
    if (state === "possible") console.warn(`Невідомий статус інтервалу: ${status}`);
    return { start, end: end <= start ? DAY_MINUTES : end, state };
  }));
}

const emptyDay = (date) => ({ date, cells: Array(SLOTS).fill("on"), published: false, sourceAt: null });

// Успішна відповідь без графіка на сьогодні означає, що світло є.
// Нерозпізнана відповідь є помилкою: тоді діє кеш.
function parseSchedule(json, queue, date) {
  if (!Array.isArray(json)) throw new Error("Невідомий формат графіка");
  const days = json.filter((item) => item && parseDate(item.eventDate) && item.queues && typeof item.queues === "object");
  if (json.length && !days.length) throw new Error("Невідомий формат графіка");
  const find = (wanted) => {
    const item = days.find((day) => parseDate(day.eventDate) === wanted);
    const intervals = item && item.queues[queue];
    if (intervals === undefined || intervals === null) return null;
    if (!Array.isArray(intervals)) throw new Error("Невідомий формат інтервалів");
    return {
      date: wanted,
      cells: buildCells(intervals),
      published: true,
      sourceAt: parsePublished(item.scheduleApprovedSince) || parsePublished(item.createdAt),
    };
  };
  return { today: find(date) || emptyDay(date), tomorrow: find(shiftDate(date, 1)) };
}

async function fetchSchedule(queue, date) {
  const load = async () => {
    const { status, text } = await httpGet(SCHEDULE_API + queue, { Origin: SITE, Referer: `${SITE}/` }, 10);
    if (status !== 200) throw new Error(`Графік: код ${status}`);
    return parseSchedule(JSON.parse(text), queue, date);
  };
  try {
    return await load();
  } catch (error) {
    console.warn(`Графік, повторна спроба: ${error.message}`);
    return load();
  }
}

// ---------- Графік Києва ----------
// specs/003-kyiv-schedule/contracts/kyiv-api.md

const LIST_LIMIT = 20; // сервіс не віддає більше рядків
const addressFile = (place) => `ewidget-${place.id}-address.json`;

// Помилки не містять ні URL, ні відповіді: там адреса користувача.
async function kyivGet(path, params) {
  const query = Object.entries({ c: "kyiv", ...params }).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
  const load = async () => {
    let answer;
    try {
      answer = await httpGet(`${KYIV_API}/${path}?${query}`, { Accept: "application/json" }, 10);
    } catch (error) {
      throw new Error(`Київ, ${path}: немає відповіді`);
    }
    if (answer.status !== 200) throw new Error(`Київ, ${path}: код ${answer.status}`);
    try {
      return JSON.parse(answer.text);
    } catch (error) {
      throw new Error(`Київ, ${path}: не JSON`);
    }
  };
  try {
    return await load();
  } catch (error) {
    console.warn(`Повторна спроба. ${error.message}`);
    return load();
  }
}

async function kyivList(path, params) {
  const rows = await kyivGet(path, params);
  if (!Array.isArray(rows)) throw new Error(`Київ, ${path}: невідомий формат`);
  return rows.filter((row) => row && row.id !== undefined && typeof row.v === "string");
}

function streetMatches(address, name) {
  const typed = !address.type || name.type === address.type;
  // «Набережна» буває і типом, і частиною назви.
  const asWord = Boolean(address.typeWord) && address.typeWord.length > 3
    && name.words.some((word) => word.startsWith(address.typeWord));
  return (typed || asWord) && address.words.every((wanted) => name.words.some((word) => word.startsWith(wanted)));
}

// Повна назва вулиці за введеними словами. Id звідси не береться: він може бути застарілим.
async function findStreetName(address) {
  const found = new Map();
  const wanted = [...address.words].sort().join("|");
  for (const word of address.queries) {
    if (word.length < 2) continue;
    const rows = await kyivList("streets", { q: word });
    for (const row of rows) {
      const name = streetName(row.v);
      const key = normalizeText(row.v);
      if (!found.has(key) && streetMatches(address, name)) {
        found.set(key, { v: row.v, exact: [...name.words].sort().join("|") === wanted });
      }
    }
    if (found.size && rows.length < LIST_LIMIT) break;
  }
  const all = [...found.values()];
  const exact = all.filter((row) => row.exact);
  const streets = exact.length ? exact : all;
  if (!streets.length) throw new AddressProblem("street-unknown");
  if (streets.length > 1) throw new AddressProblem("street-ambiguous", streets.slice(0, 3).map((row) => row.v));
  return streets[0].v;
}

// Список будинків теж буває застарілим: тоді будинку в ньому немає або /group
// не знає його id. У такому разі пробуємо коротші запити, які дають інший список.
async function findHouse(address, street, date, now) {
  const wanted = houseKey(address.house);
  const [digits] = /\d+/.exec(address.house);
  let seen = false;
  for (const q of new Set([address.house, digits, digits.slice(0, -1), digits.slice(1), ""])) {
    const rows = await kyivList("houses", { street: street.id, d: street.d, q });
    const house = rows.find((row) => houseKey(row.v) === wanted);
    if (house) {
      seen = true;
      const pair = { street, house: { id: house.id, v: house.v } };
      const answer = await requestGroup(pair, date, now);
      if (answer) return { ...pair, answer };
    }
    const entrances = rows.filter((row) => houseKey(row.v).startsWith(`${wanted}ввод`));
    if (!house && entrances.length) throw new AddressProblem("entrance-needed", entrances.slice(0, 3).map((row) => row.v));
  }
  if (!seen) throw new AddressProblem("house-unknown");
  return null;
}

// Відповідь /group або null, якщо сервіс не знає такої пари id.
async function requestGroup({ street, house }, date, now) {
  const load = async (t) => {
    const answer = await kyivGet("group", { street: street.id, d: street.d, house: house.id, t });
    if (!answer || typeof answer !== "object" || !("group" in answer)) throw new Error("Київ, group: невідомий формат");
    return answer.group === null ? null : answer;
  };
  const answer = await load(Math.floor(now / (5 * MINUTE)));
  return answer && !kyivDays(answer).some((day) => day.date === date) ? load(now) : answer;
}

// Сервіс переналічує id, а відповіді на деякі запити довго віддає зі старого кешу.
// Під старим id буде інша вулиця: там або немає будинку, або чужа група. Тому назва
// шукається різними фрагментами, і один id мають дати чотири із семи (research.md, R3).
// Числа — скільки літер відкинути на початку й у кінці. [1, 0] і [2, 1] не беремо: їх
// робили попередні версії, і саме вони бувають у старому кеші.
const FRAGMENTS = [[3, 0], [2, 0], [1, 1], [3, 1], [1, 2], [2, 2], [3, 2]];
const MAJORITY = 4;

async function findStreet(name) {
  const votes = new Map();
  // По два запити: на багато одночасних сервіс відповідає повільно.
  for (let i = 0; i < FRAGMENTS.length; i += 2) {
    const lists = await Promise.all(FRAGMENTS.slice(i, i + 2)
      .map(([start, end]) => kyivList("streets", { q: name.slice(start, name.length - end) })));
    for (const rows of lists) {
      const row = rows.find(({ v }) => normalizeText(v) === normalizeText(name));
      if (!row) continue;
      const street = { id: row.id, d: row.d ?? "", v: row.v };
      const key = `${street.id} ${street.d}`;
      votes.set(key, (votes.get(key) || 0) + 1);
      if (votes.get(key) === MAJORITY) return street;
    }
  }
  return null;
}

async function resolveAddress(address, date, now) {
  const street = await findStreet(await findStreetName(address));
  const found = street && await findHouse(address, street, date, now);
  if (!found) throw new AddressProblem("unconfirmed");
  return found;
}

const kyivDays = ({ today, tomorrow }) => [today, tomorrow].filter((day) => day && typeof day === "object");

function kyivInterval(item) {
  const [start, end, type] = Array.isArray(item) ? item : [];
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end || end > DAY_MINUTES) {
    throw new Error("Київ: невідомий інтервал");
  }
  return { start, end, state: type === "Definite" ? "off" : "possible" };
}

// null означає, що графіка на цей день ще немає.
function kyivDay(day) {
  const base = { date: day.date, published: true, sourceAt: null };
  if (day.status === "WaitingForSchedule") return null;
  if (day.status === "EmergencyShutdowns") return { ...base, cells: Array(SLOTS).fill("off"), emergency: true };
  if (day.status !== "ScheduleApplies" || !Array.isArray(day.off)) throw new Error("Київ: невідомий статус дня");
  return { ...base, cells: fillCells(day.off.map(kyivInterval)) };
}

function parseKyiv(answer, date) {
  const find = (wanted) => kyivDays(answer).find((day) => day.date === wanted);
  const today = find(date);
  const tomorrow = find(shiftDate(date, 1));
  if (!today) throw new Error("Київ: немає сьогоднішньої дати");
  return {
    today: kyivDay(today) || { ...emptyDay(date), unknown: true },
    tomorrow: tomorrow ? kyivDay(tomorrow) : null,
    group: String(answer.label || answer.group),
  };
}

const validAddress = (saved) => Boolean(saved && saved.street && saved.house && saved.group);

async function fetchKyiv(place, date, now) {
  const address = parseAddress(place.value);
  const saved = readJson(addressFile(place));
  if (validAddress(saved)) {
    const answer = await requestGroup(saved, date, now);
    if (answer && answer.group === saved.group) return parseKyiv(answer, date);
  }
  const { street, house, answer } = await resolveAddress(address, date, now);
  writeJson(addressFile(place), { street, house, group: answer.group });
  return parseKyiv(answer, date);
}

const fetchPlace = (place, date, now) => (place.city === "kyiv" ? fetchKyiv(place, date, now) : fetchSchedule(place.value, date));

// ---------- Періоди ----------

function periodsOf(cells) {
  const periods = [];
  cells.forEach((state, i) => {
    const last = periods[periods.length - 1];
    if (last && last.state === state) last.end += SLOT;
    else periods.push({ start: i * SLOT, end: (i + 1) * SLOT, state });
  });
  return periods;
}

const offMinutes = (cells) => cells.filter((cell) => cell === "off").length * SLOT;
const sameCells = (a, b) => a.cells.every((cell, i) => cell === b.cells[i]);
const periodAt = (cells, minute) => periodsOf(cells).find((period) => minute < period.end);

// ---------- Збережений стан ----------

const STATE_VERSION = 1;
const CACHE_LIFE = 24 * 60 * MINUTE;
const CLOCK_SKEW = 5 * MINUTE;
const CONFIRM_MISSING = 5 * MINUTE;
const SOON_MINUTES = 15;
const stateFile = (place) => `ewidget-${place.id}.json`;

function validDay(day) {
  return Boolean(day) && /^\d{4}-\d{2}-\d{2}$/.test(day.date) && Array.isArray(day.cells)
    && day.cells.length === SLOTS && day.cells.every((cell) => ["on", "off", "possible"].includes(cell));
}

function validState(state, place, now) {
  return Boolean(state) && state.version === STATE_VERSION && state.queue === place.id
    && Number.isFinite(state.checkedAt) && state.checkedAt <= now + CLOCK_SKEW && now - state.checkedAt <= CACHE_LIFE
    && validDay(state.today) && (state.tomorrow === null || validDay(state.tomorrow))
    && Boolean(state.missingSince);
}

// Після опівночі відомий графік на завтра стає сьогоднішнім.
function rollDay(state, date) {
  if (state.today.date === date || !state.tomorrow || state.tomorrow.date !== date) return state;
  return {
    ...state, today: state.tomorrow, tomorrow: null, change: null, shortening: null,
    missingSince: { today: state.missingSince.tomorrow, tomorrow: null },
  };
}

// Опублікований графік зникає лише після двох відповідей без нього.
function confirmDay(previous, fresh, missingSince, now) {
  if ((fresh && fresh.published) || !previous || !previous.published) return { day: fresh, since: null };
  if (missingSince && now - missingSince >= CONFIRM_MISSING) return { day: fresh, since: null };
  return { day: previous, since: missingSince || now };
}

// Відключення, яке триває за старим графіком, і його новий кінець.
function currentOutage(before, after, minute) {
  const old = periodAt(before.cells, minute);
  if (!old || old.state !== "off") return null;
  const matching = periodsOf(after.cells).filter((period) =>
    period.state === "off" && period.start <= minute && period.start < old.end && period.end > old.start);
  const fresh = matching[matching.length - 1];
  return { oldEnd: old.end, newEnd: fresh ? fresh.end : null };
}

function findShortening(previous, saved, today, minute, now) {
  const outage = previous && currentOutage(previous, today, minute);
  if (outage && outage.newEnd !== null && outage.newEnd < outage.oldEnd) {
    return { date: today.date, ...outage, detectedAt: now };
  }
  const stillEnds = saved && saved.date === today.date
    && periodsOf(today.cells).some((period) => period.state === "off" && period.end === saved.newEnd);
  return stillEnds ? saved : null;
}

// Зміна є, якщо відрізняється хоча б одна клітинка; діє до півночі.
function findChange(previous, saved, today, now) {
  if (previous && !sameCells(previous, today)) {
    const before = offMinutes(previous.cells);
    return { date: today.date, fromHours: before === offMinutes(today.cells) ? null : before / 60, changedAt: now };
  }
  return saved && saved.date === today.date ? saved : null;
}

// Однакова зміна дає однаковий відбиток, тож iOS замінить повторне сповіщення.
function fingerprint(...days) {
  return textHash(days.map((day) => (day ? offPattern(day) : "none")).join("|"));
}

const offPattern = (day) => day.cells.map((cell) => cell === "off").join();

// Що змінилося порівняно з попереднім запуском; перший запуск подій не має.
function findEvents(previous, oldToday, oldTomorrow, today, tomorrow, minute) {
  const events = { today: null, tomorrow: null };
  if (!previous) return events;
  if (oldToday && offPattern(oldToday) !== offPattern(today)) {
    const outage = currentOutage(oldToday, today, minute);
    const changed = outage && outage.newEnd !== null && outage.newEnd !== outage.oldEnd;
    const returns = changed && (outage.newEnd < DAY_MINUTES || (tomorrow && tomorrow.cells[0] === "on"));
    events.today = {
      from: offMinutes(oldToday.cells), to: offMinutes(today.cells), returnAt: returns ? outage.newEnd : null,
      id: `today-${today.date}-${fingerprint(oldToday, today)}`,
    };
  }
  if (tomorrow && !(oldTomorrow && offPattern(oldTomorrow) === offPattern(tomorrow))) {
    events.tomorrow = {
      from: oldTomorrow ? offMinutes(oldTomorrow.cells) : null, to: offMinutes(tomorrow.cells),
      id: `tomorrow-${tomorrow.date}-${fingerprint(oldTomorrow, tomorrow)}`,
    };
  }
  return events;
}

// День екстрених відключень або без даних не має годин, які можна порівнювати.
const isComparable = (day) => Boolean(day) && !day.emergency && !day.unknown;

// Про початок екстрених відключень і про графік після них сповіщаємо по одному разу.
function trackEmergency(notified, today) {
  if (today.emergency) return { notified: true, event: notified ? null : "on" };
  if (notified && today.published) return { notified: false, event: "off" };
  return { notified, event: null };
}

function mergeSchedule(previous, fresh, place, now) {
  const { date, minute } = kyivParts(now);
  const known = (day, wanted) => (day && day.date === wanted ? day : null);
  const oldToday = known(previous && previous.today, date);
  const oldTomorrow = known(previous && previous.tomorrow, shiftDate(date, 1));
  const missing = previous ? previous.missingSince : {};
  const today = confirmDay(oldToday, fresh.today, missing.today, now);
  // Під час екстрених відключень графік на завтра не діє, тож відкидається одразу.
  const halted = [today.day, fresh.tomorrow].some((day) => day && day.emergency);
  const tomorrow = halted ? { day: null, since: null } : confirmDay(oldTomorrow, fresh.tomorrow, missing.tomorrow, now);
  const comparable = isComparable(today.day);
  const before = comparable && isComparable(oldToday) ? oldToday : null;
  const events = findEvents(previous, before, oldTomorrow, today.day, tomorrow.day, minute);
  const state = {
    version: STATE_VERSION,
    queue: place.id,
    today: today.day,
    tomorrow: tomorrow.day,
    checkedAt: now,
    change: comparable ? findChange(before, previous && previous.change, today.day, now) : null,
    shortening: comparable ? findShortening(before, previous && previous.shortening, today.day, minute, now) : null,
    missingSince: { today: today.since, tomorrow: tomorrow.since },
  };
  if (place.city === "kyiv") {
    const { notified, event } = trackEmergency(Boolean(previous && previous.emergencyNotified), today.day);
    Object.assign(state, { group: fresh.group, emergencyNotified: notified });
    events.emergency = event;
  }
  return { state, events };
}

async function loadSchedule(place, now) {
  const { date } = kyivParts(now);
  const readPrevious = () => {
    const saved = readJson(stateFile(place));
    return validState(saved, place, now) ? rollDay(saved, date) : null;
  };
  try {
    const fresh = await fetchPlace(place, date, now);
    // Стан читається після відповіді: інший віджет міг уже помітити ту саму зміну.
    const { state, events } = mergeSchedule(readPrevious(), fresh, place, now);
    // Без збереженого стану та сама подія надсилалася б під час кожного оновлення.
    return writeJson(stateFile(place), state) ? { state, events } : { state, events: null };
  } catch (error) {
    console.error(`Графік не отримано: ${error.message}`);
    return { state: readPrevious(), events: null, problem: error instanceof AddressProblem ? error : null };
  }
}

// ---------- Сповіщення ----------

function soundAt(ms) {
  const hour = Math.floor(kyivParts(ms).minute / 60);
  const { QUIET_FROM: from, QUIET_TO: to } = CONFIG;
  const quiet = from > to ? hour >= from || hour < to : hour >= from && hour < to;
  return quiet ? null : "default";
}

async function schedulePush(place, name, title, body, deliverAt, now) {
  const push = new Notification();
  push.identifier = `ewidget-${place.id}-${name}`;
  push.threadIdentifier = "ewidget";
  push.title = title;
  push.body = body;
  push.openURL = CITIES[place.city].site;
  push.sound = soundAt(deliverAt || now);
  if (deliverAt) push.setTriggerDate(new Date(deliverAt));
  await push.schedule();
}

function changeText({ from, to, returnAt }) {
  let text = `Було ${from ? hoursText(from) : "без відключень"}, ${to ? `стало ${hoursText(to)}` : "тепер без відключень"}`;
  if (from === to) text = `Відключення перенесено, всього ${hoursText(to)}`;
  return returnAt ? `${text}. Світло о ${clock(returnAt)}` : text;
}

async function sendChanges(place, state, events, now) {
  const { today, tomorrow, emergency } = events;
  const label = CITIES[place.city].notice(place);
  const { date } = state.today;
  if (emergency === "on") {
    await schedulePush(place, `emergency-on-${date}`, "⚡❌ Екстрені відключення", `Графіки не діють (${label})`, null, now);
  }
  if (emergency === "off") {
    const total = offMinutes(state.today.cells);
    await schedulePush(place, `emergency-off-${date}`, `⚡ Графіки знову діють · ${label}`,
      total ? `Сьогодні ${hoursText(total)} без світла` : "Сьогодні без відключень", null, now);
  }
  if (today) await schedulePush(place, today.id, `Графік змінено · ${label}`, changeText(today), null, now);
  if (!tomorrow) return;
  const isNew = tomorrow.from === null;
  const appeared = tomorrow.to ? `Завтра ${hoursText(tomorrow.to)} без світла` : "Завтра без відключень 🎉";
  await schedulePush(place, tomorrow.id, `${isNew ? "Графік на завтра" : "Завтра змінено"} · ${label}`,
    isNew ? appeared : changeText(tomorrow), null, now);
}

function plannedReminders(place, { today, tomorrow }, now) {
  if (!isComparable(today)) return [];
  const label = CITIES[place.city].notice(place);
  const cells = tomorrow ? [...today.cells, ...tomorrow.cells] : today.cells;
  const lead = CONFIG.REMINDER_MINUTES;
  return cells.flatMap((cell, i) => {
    const before = cells[i - 1];
    if (!((before === "on" && cell === "off") || (before === "off" && cell === "on"))) return [];
    const minute = i * SLOT;
    const day = minute < DAY_MINUTES ? today : tomorrow;
    const deliverAt = kyivMoment(day.date, minute % DAY_MINUTES) - lead * MINUTE;
    if (deliverAt - now <= MINUTE / 2) return [];
    const off = cell === "off";
    return [{
      name: `reminder-${day.date}-${minute % DAY_MINUTES}-${cell}`,
      title: `${off ? "Відключення" : "Світло"} за ${lead} хв · ${label}`,
      body: `Світло ${off ? "зникне" : "увімкнуть"} о ${clock(minute)}`,
      deliverAt,
    }];
  });
}

// Чіпає лише нагадування свого місця: в інших місць та скриптів вони власні.
async function syncReminders(place, state, now) {
  const wanted = CONFIG.REMINDERS ? plannedReminders(place, state, now) : [];
  const prefix = `ewidget-${place.id}-`;
  const own = (await Notification.allPending()).filter((item) => item.identifier.startsWith(`${prefix}reminder-`));
  const outdated = own.map((item) => item.identifier).filter((id) => !wanted.some((item) => prefix + item.name === id));
  if (outdated.length) await Notification.removePending(outdated);
  for (const item of wanted) {
    const existing = own.find((other) => other.identifier === prefix + item.name);
    const planned = existing && existing.nextTriggerDate ? new Date(existing.nextTriggerDate).getTime() : 0;
    if (Math.abs(planned - item.deliverAt) > 1000) {
      await schedulePush(place, item.name, item.title, item.body, item.deliverAt, now);
    }
  }
}

// Збій сповіщень не заважає показати віджет.
async function notifyAll(place, state, events, now) {
  if (trialRun) return;
  const attempt = async (work) => {
    try {
      await work();
    } catch (error) {
      console.error(`Сповіщення не надіслано: ${error.message}`);
    }
  };
  if (events && CONFIG.NOTIFICATIONS) await attempt(() => sendChanges(place, state, events, now));
  await attempt(() => syncReminders(place, state, now));
}

// ---------- Повітряні тривоги ----------

const ALERT_INTERVAL = MINUTE;          // найменша пауза між перевірками; вона ж після збою
const ALERT_KEEP = 3 * MINUTE;          // скільки тривога лишається після збою
const ALERT_WAIT_KEEP = 15 * MINUTE;    // те саме, доки інший віджет чекає відповіді: це ще не збій
const MANUAL_INTERVAL = 1000;           // найменша пауза після дотику або запуску в застосунку
const MIRROR_ATTEMPTS = 4;              // дзеркало не відповіло понад 3 рази: далі офіційний API
const MIRROR_MAX_AGE = 2 * MINUTE;      // старіший знімок дзеркала вважається збоєм
const alertFile = (region) => `ewidget-alert-${region}.json`;

function parseMoment(value) {
  const text = String(value ?? "");
  const moment = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`);
  return Number.isFinite(moment) ? moment : null;
}

// Повідомлення JSON.parse містить уривок відповіді, а йому не місце в журналі.
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error("не JSON");
  }
}

// Лише type = AIR. Тривога без відомого рівня вважається ракетною.
function parseAlerts(json) {
  if (!Array.isArray(json)) throw new Error("невідомий формат");
  const levels = json.flatMap((region) => region.activeAlerts || [])
    .filter((alert) => alert.type === "AIR")
    .flatMap((alert) => (alert.activeAlertLevels && alert.activeAlertLevels.length
      ? alert.activeAlertLevels : [{ alertLevel: "Red", createdAt: alert.lastUpdate }]))
    .map((item) => ({
      level: String(item.alertLevel).toLowerCase() === "yellow" ? "yellow" : "red",
      createdAt: parseMoment(item.createdAt),
    }));
  if (!levels.length) return { level: null, announcedAt: null };
  const level = levels.some((item) => item.level === "red") ? "red" : "yellow";
  const times = levels.filter((item) => item.level === level && item.createdAt).map((item) => item.createdAt);
  return { level, announcedAt: times.length ? Math.min(...times) : null };
}

// Дзеркало саме повідомляє, скільки секунд тому отримало дані.
function snapshotAge(headers) {
  const name = Object.keys(headers).find((key) => key.toLowerCase() === "x-snapshot-age");
  return name ? Number(headers[name]) * 1000 : 0;
}

const alertPause = (level) =>
  Math.max(ALERT_INTERVAL, (level ? CONFIG.ALERT_REFRESH_ACTIVE : CONFIG.ALERT_REFRESH_IDLE) * MINUTE);

async function requestAlert(key, region, saved, now) {
  // Короткий тайм-аут, щоб усі спроби вклалися в час, який iOS дає віджету.
  const mirror = { name: "дзеркало", url: ALERTS_MIRROR, headers: {}, timeout: 3 };
  const sources = Array(MIRROR_ATTEMPTS).fill(mirror);
  if (key) sources.push({ name: "Ukraine Alarm", url: ALERTS_API, headers: { Authorization: key }, timeout: 5 });
  let skipMirror = false;
  let wait = ALERT_INTERVAL;
  // Після 429 або звернення до офіційного API дотик теж чекає: ліміт ключа спільний для пристроїв.
  let limited = false;
  const manualAt = () => now + (limited ? wait : MANUAL_INTERVAL);
  for (const source of sources) {
    if (source === mirror && skipMirror) continue;
    if (source !== mirror) limited = true;
    try {
      const { status, headers, text } = await httpGet(source.url + region, { ...source.headers, Accept: "application/json" }, source.timeout);
      if (status === 429) {
        limited = true;
        skipMirror = true; // негайний повтор лише подовжить обмеження
        const seconds = /(\d+)\s*second/i.exec(text);
        if (seconds) wait = Math.max(wait, (Number(seconds[1]) + 2) * 1000);
      }
      if (status !== 200) throw new Error(`код ${status}`);
      if (source === mirror && snapshotAge(headers) > MIRROR_MAX_AGE) {
        skipMirror = true;
        throw new Error("застарілі дані");
      }
      const alert = parseAlerts(parseJson(text));
      console.log(`Alerts (${source.name}): ${alert.level || "тривоги немає"}`);
      return { ...alert, successAt: now, nextRequestAt: now + alertPause(alert.level), manualAt: manualAt(), failed: false };
    } catch (error) {
      console.warn(`Alerts (${source.name}): ${error.message}`);
    }
  }
  return { level: null, announcedAt: null, successAt: null, ...saved, nextRequestAt: now + wait, manualAt: manualAt(), failed: true };
}

async function loadAlert(settings, now) {
  if (CONFIG.ALERT_PREVIEW) {
    return { level: CONFIG.ALERT_PREVIEW, announcedAt: now - 10 * MINUTE, stale: false, checkedAt: now, nextRequestAt: null };
  }
  const region = settings.place.regionId;
  const file = alertFile(region);
  let state = readJson(file);
  const saved = state;
  // Запуск у застосунку або дотик до віджета перевіряє тривогу, не чекаючи п'яти хвилин.
  const manual = !config.runsInWidget && state && now >= (state.manualAt || 0);
  // Час наступного запиту з далекого майбутнього означає зламаний файл.
  if (!state || manual || !(state.nextRequestAt > now) || state.nextRequestAt > now + 60 * MINUTE) {
    // Позначка до запиту, щоб інший віджет не надіслав такий самий.
    writeJson(file, { ...saved, nextRequestAt: now + ALERT_INTERVAL, manualAt: now + MANUAL_INTERVAL, pending: true });
    state = await requestAlert(settings.alertsKey, region, saved && { ...saved, pending: false }, now);
    writeJson(file, state);
  }
  const keep = state.pending && !state.failed ? ALERT_WAIT_KEEP : ALERT_KEEP;
  const visible = state.level && now - state.successAt <= keep;
  return {
    level: visible ? state.level : null,
    announcedAt: state.announcedAt,
    stale: Boolean(state.failed),
    pending: Boolean(state.pending),
    checkedAt: state.successAt,
    nextRequestAt: state.nextRequestAt,
  };
}

// ---------- Модель вигляду ----------

const ALERT_TITLES = { red: "Ракетна небезпека!", yellow: "Дронова небезпека!" };

function alertView(alert) {
  if (!alert || !alert.level) return null;
  return {
    level: alert.level,
    title: ALERT_TITLES[alert.level],
    announced: alert.announcedAt ? `Оголошено ${clockAt(alert.announcedAt)}` : "Повітряна тривога",
    checked: alert.stale ? `Перевірено ${clockAt(alert.checkedAt)}` : null,
  };
}

function isSoon(shortening, date, minute) {
  return Boolean(shortening) && shortening.date === date && Math.abs(minute - shortening.newEnd) <= SOON_MINUTES;
}

function powerStatus(cell, soon, emergency) {
  // Під час екстрених відключень невідомо, чи є світло.
  if (emergency) return { text: "Невідомо", color: COLORS.unknown, icon: "questionmark.circle" };
  if (soon) return { text: "Зараз буде", color: COLORS.red, icon: "bolt.fill" };
  if (cell === "off") return { text: "Відсутнє", color: COLORS.red, icon: "bolt.slash.fill" };
  if (cell === "possible") return { text: "Можливо", color: COLORS.amber, icon: "questionmark" };
  return { text: "Є світло", color: COLORS.green, icon: "bolt.fill" };
}

function dayWord(period) {
  if (period.start >= DAY_MINUTES) return " завтра";
  return period.end > DAY_MINUTES ? " до завтра" : "";
}

const THEN_TEXT = { on: "буде світло", off: "не буде світла", possible: "можливе відключення" };

function countdownFor(period, minute, known) {
  if (period.start > minute) return `~ через ${countdownText(period.start - minute)}`;
  return period.end < known ? `залишилось ~ ${countdownText(period.end - minute)}` : null;
}

function titleFor(period, minute) {
  const running = period.start <= minute;
  const name = period.state === "possible" ? "Можливе відключення" : running ? "Відключення триває" : "Наступне відключення";
  return name + dayWord(period);
}

function headlineFor(title, countdown, running) {
  if (!countdown) return [{ text: title, bold: false }];
  if (!running) return [{ text: `${title} `, bold: false }, { text: countdown, bold: true }];
  return [
    { text: `${title} (`, bold: false },
    { text: countdown, bold: true },
    { text: ")", bold: false },
  ];
}

function secondLine(state, danger) {
  if (danger && danger.checked) return danger.checked;
  if (state.tomorrow) return `Завтра:${hoursText(offMinutes(state.tomorrow.cells))}`;
  return state.change ? `Змінено ${clockAt(state.change.changedAt)}` : "Без змін";
}

function chartRows({ today, tomorrow }) {
  if (!tomorrow) return [{ name: null, cells: today.cells }];
  if ([...today.cells, ...tomorrow.cells].every((cell) => cell === "on")) {
    return [{ name: "Сьогодні та завтра без відключень", cells: today.cells }];
  }
  return [{ name: "Сьогодні", cells: today.cells }, { name: "Завтра", cells: tomorrow.cells }];
}

// Години екстрених відключень невідомі, тож жодних часів і сум.
const EMERGENCY_VIEW = {
  emergency: true, total: "Всього:-", oldTotal: null, title: "Наразі графіки не діють", countdown: null, soon: false,
  timeLeft: null, tomorrow: false, nextChange: null, range: null, then: null,
  headline: [{ text: "Наразі графіки не діють", bold: false }],
};

function buildView(state, now, alert) {
  const { date, minute } = kyivParts(now);
  const { today, tomorrow } = state;
  const cells = tomorrow ? [...today.cells, ...tomorrow.cells] : today.cells;
  const periods = periodsOf(cells);
  const index = periods.findIndex((period) => period.end > minute && period.state !== "on");
  const main = periods[index];
  const following = periods[index + 1];
  const running = Boolean(main) && main.start <= minute;
  const title = main ? titleFor(main, minute) : "До кінця дня без відключень";
  const countdown = main ? countdownFor(main, minute, cells.length * SLOT) : null;
  const soon = isSoon(state.shortening, date, minute);
  const status = powerStatus(today.cells[Math.floor(minute / SLOT)], soon, today.emergency);
  const total = offMinutes(today.cells);
  const danger = alertView(alert);

  return {
    status,
    minute,
    alert: danger,
    total: total ? `Всього:${hoursText(total)}` : "Без відкл.",
    oldTotal: state.change && state.change.fromHours !== null ? hoursText(state.change.fromHours * 60) : null,
    second: secondLine(state, danger),
    checkedAt: clockAt(state.checkedAt),
    title,
    countdown,
    soon,
    running,
    timeLeft: countdown && countdownText((running ? main.end : main.start) - minute),
    tomorrow: Boolean(main) && (running ? main.end > DAY_MINUTES : main.start >= DAY_MINUTES),
    nextChange: main ? clock(running ? main.end : main.start) : null,
    headline: headlineFor(title, countdown, running),
    range: main ? { from: clock(main.start), to: clock(main.end), length: `(${hoursText(main.end - main.start)})` } : null,
    then: main && following && !tomorrow
      ? `З ${clock(following.start)} до ${clock(following.end)} ${THEN_TEXT[following.state]}` : null,
    rows: chartRows(state),
    ...(today.emergency ? { ...EMERGENCY_VIEW, second: (danger && danger.checked) || " " } : {}),
  };
}

// ---------- Наступне оновлення ----------

function nextRefresh(state, now, alert) {
  const { date, minute } = kyivParts(now);
  const times = [now + CONFIG.REFRESH_MINUTES * MINUTE, kyivMoment(date, DAY_MINUTES)];
  if (alert && alert.nextRequestAt) times.push(alert.nextRequestAt);
  if (state) {
    const change = periodAt(state.today.cells, minute);
    if (change) times.push(kyivMoment(date, change.end));
    if (state.shortening) {
      for (const shift of [-SOON_MINUTES, SOON_MINUTES + 1]) times.push(kyivMoment(date, state.shortening.newEnd + shift));
    }
    for (const since of Object.values(state.missingSince)) if (since) times.push(since + CONFIRM_MISSING);
  }
  return new Date(Math.min(...times.filter((time) => time > now)));
}

// ============================================================
// 3. ДИЗАЙН
// ============================================================

function themeColor() {
  const hex = String(CONFIG.THEME_COLOR || "").replace("#", "").toUpperCase();
  return /^[0-9A-F]{6}$/.test(hex) ? hex : null;
}

// Змішує колір із білим (share > 0) або чорним (share < 0).
function mixHex(hex, share) {
  const target = share > 0 ? 255 : 0;
  return [0, 2, 4].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(value + (target - value) * Math.abs(share)).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}

const color = (hex, alpha = 1) => new Color(hex, alpha);
const themed = (light, dark) => Color.dynamic(color(light), color(dark));

// Колір теми може надійти в settings після імпорту, тому залежні від нього кольори обчислюються під час малювання.
const COLORS = {
  background: themed("FFFFFF", "2B2B2D"),
  main: themed("14141E", "FFFFFF"),
  muted: themed("4C566B", "AEB6C8"),
  divider: themed("D1D1D6", "4A4A4D"),
  ornament: themed("000000", "F2F2F4"),
  ornamentRed: "D22B2B",
  danger: color("FF3B30"),
  drone: themed("000000", "FFD60A"),
  droneShadow: themed("FFD60A", "000000"),
  headerMain: color("2B2100"),
  get headerSecond() { return themeColor() ? themed("4C566B", "3C4557") : color("5E4A00"); },
  status: color("000000"),
  get on() { return themeColor() || "FFD60A"; },
  off: "000000",
  offUnknown: "545458", // екстрені відключення: години невідомі
  offEdge: "77777C", // контур, щоб чорне було видно на темному тлі
  possible: "FFB020",
  green: "34D058",
  red: "E5484D",
  amber: "FFB020",
  unknown: "8E8E93",
};
function headerGradient() {
  const theme = themeColor();
  return theme ? [mixHex(theme, 0.2), mixHex(theme, -0.1)] : ["FADE4C", "F0BC44"];
}

// Екран → середній (ширина, висота), маленький (сторона), прямокутний (ширина, висота);
// див. specs/002-compact-widgets/research.md, R2. Сторона квадратного дорівнює висоті середнього.
const WIDGET_SIZES = [
  [375, 812, 329, 155, 72, 157, 72], [390, 844, 338, 158, 72, 160, 72], [393, 852, 338, 158, 72, 160, 72],
  [402, 874, 344, 162, 72, 160, 72], [414, 896, 360, 169, 76, 160, 72], [428, 926, 364, 170, 76, 172, 76],
  [430, 932, 364, 170, 76, 172, 76], [440, 956, 364, 170, 76, 172, 76],
];

function widgetSize() {
  const screen = Device.screenSize();
  const width = Math.min(screen.width, screen.height);
  const nearest = WIDGET_SIZES.reduce((best, item) =>
    (Math.abs(item[0] - width) < Math.abs(best[0] - width) ? item : best));
  const [, , medium, height, circle, lockWidth, lockHeight] = nearest;
  return { width: medium, height, circle, lockWidth, lockHeight };
}

// ---------- Зображення ----------
// Кубики, маркер та індикатор однакові в обох темах. Решта малюється одним
// кольором і тонується, бо віджет не може дізнатися тему.

function drawImage(width, height, draw) {
  const context = new DrawContext();
  context.size = new Size(width, height);
  context.opaque = false;
  context.respectScreenScale = true;
  draw(context);
  return context.getImage();
}

function fillRounded(context, x, y, width, height, radius, fill) {
  const path = new Path();
  path.addRoundedRect(new Rect(x, y, width, height), radius, radius);
  context.addPath(path);
  context.setFillColor(fill);
  context.fillPath();
}

function drawCube(context, x, y, width, height, hex) {
  fillRounded(context, x, y, width, height, 1.4, color(hex));
  fillRounded(context, x + 0.3, y + 0.3, width - 0.6, height / 2 - 0.3, 1.1, color("FFFFFF", 0.28));
}

const CUBE_HEIGHT = 6;
const EDGE = 0.5; // товщина контуру чорних кубиків
const LABEL_HEIGHT = 10;
const RULER_HEIGHT = 5;
const DIGITS_HEIGHT = 13;
const BAR_INSET = 8;
const NAME_X = 4;
const LABEL_FONT = 8.5;
const textWidth = (text, size) => text.length * size * 0.58;

// Під час екстрених відключень шкала сіра, бо графіка немає.
const cellHex = (view, cell) => (view.emergency && cell === "off" ? COLORS.offUnknown : COLORS[cell]);
// Сірий індикатор загубився б на сірій шкалі, тому позначка часу лишається червоною.
const markerHex = (view) => (view.emergency ? COLORS.red : view.status.color);

function chartGeometry(width, rowCount) {
  const pitch = (width - 2 * BAR_INSET) / SLOTS;
  return {
    width,
    pitch,
    height: rowCount * (LABEL_HEIGHT + CUBE_HEIGHT) + RULER_HEIGHT + DIGITS_HEIGHT,
    x: (minute) => BAR_INSET + (minute / SLOT) * pitch,
    labelY: (row) => row * (LABEL_HEIGHT + CUBE_HEIGHT),
    cubeY: (row) => row * (LABEL_HEIGHT + CUBE_HEIGHT) + LABEL_HEIGHT,
    rulerY: rowCount * (LABEL_HEIGHT + CUBE_HEIGHT) + 1,
  };
}

function chartImage(view, geometry) {
  return drawImage(geometry.width, geometry.height, (context) => {
    view.rows.forEach((row, i) => {
      // Контури малюються першими, щоб не заходити на сусідні жовті кубики.
      row.cells.forEach((cell, slot) => {
        if (cell !== "off") return;
        fillRounded(context, geometry.x(slot * SLOT) + 0.25 - EDGE, geometry.cubeY(i) - EDGE,
          geometry.pitch - 0.5 + 2 * EDGE, CUBE_HEIGHT + 2 * EDGE, 1.4 + EDGE, color(COLORS.offEdge));
      });
      row.cells.forEach((cell, slot) =>
        drawCube(context, geometry.x(slot * SLOT) + 0.25, geometry.cubeY(i), geometry.pitch - 0.5, CUBE_HEIGHT, cellHex(view, cell)));
    });
    fillRounded(context, geometry.x(view.minute) - 1.4, geometry.cubeY(0), 2.8, CUBE_HEIGHT, 0.8, color(markerHex(view)));
  });
}

// Розсуває підписи; якщо місця бракує для всіх, лишає ті, що вміщаються.
function placeLabels(items, minX, maxX) {
  const gap = 2;
  const placed = items.map((item) => ({ ...item, x: item.center - item.width / 2 }));
  let edge = minX;
  for (const label of placed) {
    label.x = Math.max(label.x, edge);
    edge = label.x + label.width + gap;
  }
  edge = maxX;
  for (const label of [...placed].reverse()) {
    label.x = Math.min(label.x, edge - label.width);
    edge = label.x - gap;
  }
  if (!placed.length || placed[0].x >= minX) return placed;
  edge = minX;
  return items.flatMap((item) => {
    const x = Math.min(Math.max(item.center - item.width / 2, minX), maxX - item.width);
    if (x < edge) return [];
    edge = x + item.width + gap;
    return [{ ...item, x }];
  });
}

function chartLabelsImage(view, geometry) {
  const ink = color("FFFFFF");
  return drawImage(geometry.width, geometry.height, (context) => {
    context.setTextColor(ink);
    context.setFont(Font.regularSystemFont(LABEL_FONT));
    view.rows.forEach((row, i) => {
      const labels = placeLabels(periodsOf(row.cells).filter((period) => period.state === "off").map((period) => {
        const text = view.emergency ? "~" : hoursText(period.end - period.start);
        return { text, center: geometry.x((period.start + period.end) / 2), width: textWidth(text, LABEL_FONT) };
      }), 0, geometry.width);
      context.setTextAlignedCenter();
      for (const label of labels) {
        context.drawTextInRect(label.text, new Rect(label.x - 4, geometry.labelY(i), label.width + 8, LABEL_HEIGHT + 1));
      }
      const nameWidth = row.name ? textWidth(row.name, LABEL_FONT) : 0;
      if (row.name && (!labels.length || labels[0].x > NAME_X + nameWidth + 3)) {
        context.setTextAlignedLeft();
        context.drawTextInRect(row.name, new Rect(NAME_X, geometry.labelY(i), nameWidth + 30, LABEL_HEIGHT + 1));
      }
    });
    context.setFillColor(ink);
    for (let hour = 0; hour <= 24; hour++) {
      const major = hour % 3 === 0;
      const lineWidth = major ? 1 : 0.7;
      context.fillRect(new Rect(geometry.x(hour * 60) - lineWidth / 2, geometry.rulerY, lineWidth, major ? 4 : 2));
    }
    context.setFont(Font.regularSystemFont(11));
    context.setTextAlignedCenter();
    for (let hour = 0; hour <= 24; hour += 3) {
      context.drawTextInRect(pad(hour), new Rect(geometry.x(hour * 60) - 10, geometry.rulerY + 4, 20, DIGITS_HEIGHT));
    }
  });
}

// # чорний піксель, o червоний.
const MOTIFS = [
  ["..#..", ".o.o.", "#...#", ".o.o.", "..#.."], // ромб
  ["..#..", ".ooo.", "#o#o#", ".ooo.", "..#.."], // суцільний ромб
  ["..#..", "..o..", "#o#o#", "..o..", "..#.."], // хрест
  ["#...#", ".o.o.", "..#..", ".o.o.", "#...#"], // X
  ["#.#.#", ".ooo.", "#o#o#", ".ooo.", "#.#.#"], // зірка
  ["#o#o#", "o...o", "#...#", "o...o", "#o#o#"], // квадрат
  ["#.#.#", ".o.o.", "#.#.#", ".o.o.", "#.#.#"], // решітка
];
const STITCH = [".", ".", "o", ".", "."];
const ORNAMENT_STEP = 6.3;

function ornamentLines() {
  const columns = [STITCH];
  for (let i = 0; i < 5; i++) columns.push(MOTIFS[Math.floor(Math.random() * MOTIFS.length)], STITCH);
  return [0, 1, 2, 3, 4].map((row) => columns.map((motif) => motif[row]).join(""));
}

function ornamentLayer(lines, mark, draw) {
  const step = ORNAMENT_STEP;
  return drawImage(lines[0].length * step, 5 * step, (context) => {
    lines.forEach((line, row) => [...line].forEach((item, column) => {
      if (item === mark) draw(context, column * step + 0.3, row * step + 0.3, step - 0.6);
    }));
  });
}

// Червоні пікселі однакові в обох темах, а чорні тонуються: на темному тлі їх не було б видно.
function ornamentImages() {
  const lines = ornamentLines();
  return {
    red: ornamentLayer(lines, "o", (context, x, y, side) => drawCube(context, x, y, side, side, COLORS.ornamentRed)),
    black: ornamentLayer(lines, "#", (context, x, y, side) => {
      fillRounded(context, x, y, side, side, 1.4, color("FFFFFF", 0.8));
      fillRounded(context, x, y + side / 2, side, side / 2, 1.2, color("FFFFFF", 0.9));
    }),
  };
}

function ledImage(hex) {
  return drawImage(12, 12, (context) => {
    context.setFillColor(color(hex, 0.35));
    context.fillEllipse(new Rect(0, 0, 12, 12));
    context.setFillColor(color("2B2100"));
    context.fillEllipse(new Rect(2, 2, 8, 8));
    context.setFillColor(color(hex));
    context.fillEllipse(new Rect(2.8, 2.8, 6.4, 6.4));
    context.setFillColor(color("FFFFFF", 0.55));
    context.fillEllipse(new Rect(4, 3.6, 2.4, 1.8));
  });
}

// Фігура навколо центру зображення, повернута на 45° праворуч.
function tiltedPath(size, points) {
  const turn = Math.SQRT1_2;
  const path = new Path();
  points.forEach(([x, y], i) => {
    const point = new Point(size / 2 + (x - y) * turn, size / 2 + (x + y) * turn);
    if (i) path.addLine(point);
    else path.move(point);
  });
  path.closeSubpath();
  return path;
}

const BADGE = 19;
const ROCKET = [
  [0, -7.6], [1.3, -5.6], [1.9, -3.2], [1.9, 2.2], [4, 4.8], [4, 6.4], [1.6, 5.2], [0.9, 7],
  [-0.9, 7], [-1.6, 5.2], [-4, 6.4], [-4, 4.8], [-1.9, 2.2], [-1.9, -3.2], [-1.3, -5.6],
];
const DRONE = [
  [0, -7.6], [0.5, -7.2], [0.7, -4.9], [5.9, 0.1], [6.2, 0.9], [5.8, 1.8], [0.9, 1.8], [0.9, 2.6],
  [-0.9, 2.6], [-0.9, 1.8], [-5.8, 1.8], [-6.2, 0.9], [-5.9, 0.1], [-0.7, -4.9], [-0.5, -7.2],
];

// Значки однакові в обох темах, бо шапка завжди жовта.
const ALERT_ICONS = {
  red: { circle: "D22B2B", shape: ROCKET, ink: "FFFFFF" },
  yellow: { circle: "000000", shape: DRONE, ink: "FFD60A" },
};

function alertImage(level) {
  const { circle, shape, ink } = ALERT_ICONS[level];
  return drawImage(BADGE, BADGE, (context) => {
    context.setFillColor(color(circle));
    context.fillEllipse(new Rect(0, 0, BADGE, BADGE));
    context.addPath(tiltedPath(BADGE, shape));
    context.setFillColor(color(ink));
    context.fillPath();
  });
}

// ---------- Будівельні блоки ----------

function addText(parent, text, size, ink, weight = "regular") {
  const item = parent.addText(text);
  item.font = Font[`${weight}SystemFont`](size);
  item.textColor = ink;
  item.lineLimit = 1;
  item.minimumScaleFactor = 0.6;
  return item;
}

function addSymbol(parent, name, size, ink) {
  const symbol = SFSymbol.named(name);
  symbol.applyFont(Font.boldSystemFont(size));
  const item = parent.addImage(symbol.image);
  item.imageSize = new Size(size, size);
  item.tintColor = ink;
}

function addRow(parent, height = 0) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  if (height) row.size = new Size(0, height);
  return row;
}

// Гнучкий відступ в iOS не менший за 8 пунктів. Якщо рядок ширший за віджет,
// iOS зсуває весь вміст убік, тому додаткових полів тут немає.
function addCentered(parent, fill, height = 0) {
  const row = addRow(parent, height);
  row.addSpacer();
  fill(row);
  row.addSpacer();
  return row;
}

const MIN_SPACER = 8;
const SIDE = 14;
const CHART_SIDE = 10; // шкала має власні поля для крайніх цифр
const HEADER_HEIGHT = 40;
const HEADLINE_HEIGHT = 16;
const RANGE_HEIGHT = 34;
const RANGE_DROP = 5; // на скільки години нижче середини свого рядка
const TITLE_DROP = 4; // те саме для заголовка над годинами
const THEN_HEIGHT = 15;
const HEADLINE_DROP = 5;
// Коротка назва «Київ» лишає більше місця сумі ліворуч.
const headerCenterWidth = (place, alert) => (alert ? 118 : place && place.city === "kyiv" ? 110 : 143);
const headerSide = (place, alert) => Math.floor((widgetSize().width - 2 * SIDE - headerCenterWidth(place, alert)) / 2);

function newWidget(place) {
  const widget = new ListWidget();
  widget.setPadding(0, 0, 0, 0);
  widget.spacing = 0;
  widget.backgroundColor = COLORS.background;
  widget.url = scriptUrl(place, widgetKind());
  return widget;
}

// Бокові колонки однакової ширини, тому центр завжди посередині.
function addHeader(widget, side, left, center, right) {
  const header = addRow(widget, HEADER_HEIGHT);
  const gradient = new LinearGradient();
  gradient.colors = headerGradient().map((hex) => color(hex));
  gradient.locations = [0, 1];
  header.backgroundGradient = gradient;
  header.setPadding(4, SIDE, 0, SIDE);
  const column = (fill, isSide) => {
    const stack = header.addStack();
    stack.layoutVertically();
    if (isSide) stack.size = new Size(side, HEADER_HEIGHT - 4);
    fill(stack);
  };
  column(left, true);
  column(center, false); // розтягується власними відступами
  column(right, true);
}

function addSideRow(column, right, fill) {
  const row = addRow(column, 17);
  if (right) row.addSpacer();
  fill(row);
  if (!right) row.addSpacer();
}

function headerCity(place) {
  return (column) => {
    const line = (fill) => {
      const row = addRow(column, 17);
      row.addSpacer();
      fill(row);
      row.addSpacer();
    };
    line((row) => addText(row, place ? CITIES[place.city].name : "eWidget", 14, COLORS.headerMain, "bold"));
    line((row) => {
      addText(row, place ? CITIES[place.city].caption(place) : "світло і тривоги", 10.5, COLORS.headerSecond);
      if (place) addText(row, ` (v${VERSION})`, 8, COLORS.headerSecond);
    });
  };
}

function headerAlert(alert) {
  return (column) => {
    const icon = addRow(column, 20);
    icon.addSpacer();
    icon.addImage(alertImage(alert.level)).imageSize = new Size(BADGE, BADGE);
    icon.addSpacer();
    const title = addRow(column, 14);
    title.addSpacer();
    addText(title, alert.title, 10, COLORS.headerMain, "bold");
    title.addSpacer();
  };
}

const headerCenter = (place, alert) => (alert ? headerAlert(alert) : headerCity(place));

// Кругла «О» виступає ліворуч від рівних літер нижнього рядка.
function addAnnounced(row, alert) {
  row.addSpacer(0.5);
  addText(row, alert.announced, 11, COLORS.headerMain, "bold");
}

const strikethrough = (text) => [...text].map((char) => `${char}\u0336`).join("");

function headerLeft(view) {
  return (column) => {
    const first = addRow(column, 17); // ширину колонки тримає другий рядок
    const fill = (row) => {
      if (view.alert) {
        addAnnounced(row, view.alert);
        return;
      }
      addText(row, view.total, 11, COLORS.headerMain, "bold");
      if (view.oldTotal) {
        row.addSpacer(3);
        // Коли бракує місця, стискається лише сума, інакше вона стає меншою за закреслену.
        addText(row, strikethrough(view.oldTotal), 7.5, COLORS.headerSecond).minimumScaleFactor = 1;
      }
    };
    fill(first);
    addSideRow(column, false, (row) => addText(row, view.second, 10, COLORS.headerSecond));
  };
}

// Ширина напису жирним 11 пт: за нею діод стає точно під значком стану.
const STATUS_WIDTHS = { "Є світло": 47, "Відсутнє": 50, "Зараз буде": 62, "Можливо": 52, "Невідомо": 55 };
const STATUS_ICON = 12;

function headerRight(view, side) {
  const indent = Math.max(0, side - STATUS_ICON - 2 - (STATUS_WIDTHS[view.status.text] || 62));
  return (column) => {
    const top = addRow(column, 17);
    top.addSpacer(indent);
    addSymbol(top, view.status.icon, STATUS_ICON, COLORS.status);
    top.addSpacer(2);
    addText(top, view.status.text, 11, COLORS.status, "bold");
    const bottom = addRow(column, 17);
    bottom.addSpacer(indent);
    bottom.addImage(ledImage(view.status.color)).imageSize = new Size(STATUS_ICON, STATUS_ICON);
    bottom.addSpacer();
    addSymbol(bottom, "arrow.clockwise", 8, COLORS.headerSecond);
    bottom.addSpacer(1);
    addText(bottom, view.checkedAt, 9.5, COLORS.headerSecond);
  };
}

// Рядок сталої висоти, вміст якого опущено на drop. Вміст вищий за рамку на
// подвійний відступ, а iOS центрує його, тому сусідні рядки не рухаються.
// Усе нижче рамки iOS обрізає, тож під текстом має бути порожнє місце.
// cut зменшує рамку зверху, а вміст лишається на місці.
function addLowered(widget, fill, height, drop, cut = 0) {
  const frame = widget.addStack();
  frame.layoutVertically();
  frame.size = new Size(0, height - cut);
  frame.addSpacer(2 * drop - cut);
  addCentered(frame, fill, height);
}

function addHeadline(widget, parts) {
  const length = parts.reduce((sum, part) => sum + part.text.length, 0);
  const size = Math.min(12.4, 560 / length);
  addCentered(widget, (row) => {
    for (const part of parts) addText(row, part.text, size, COLORS.muted, part.bold ? "bold" : "regular");
  }, HEADLINE_HEIGHT);
}

function addTime(row, text, size, alert) {
  const drone = alert && alert.level === "yellow";
  const item = addText(row, text, size, drone ? COLORS.drone : alert ? COLORS.danger : COLORS.main, "bold");
  // Жовте сяйво навколо чорних цифр замінює обводку, якої в Scriptable немає.
  item.shadowColor = drone ? COLORS.droneShadow : color("000000", 0.35);
  item.shadowRadius = drone ? 1.5 : 2;
  item.shadowOffset = new Point(0, drone ? 0 : 1.5);
}

function addRange(widget, range, alert, cut) {
  addLowered(widget, (row) => {
    // Невидима копія дужок ліворуч тримає час точно по центру.
    addText(row, range.length, 13, COLORS.muted).textOpacity = 0;
    row.addSpacer(4);
    addTime(row, range.from, 29, alert);
    row.addSpacer(4);
    addText(row, "—", 22, COLORS.muted);
    row.addSpacer(4);
    addTime(row, range.to, 29, alert);
    row.addSpacer(4);
    addText(row, range.length, 13, COLORS.muted);
  }, RANGE_HEIGHT, RANGE_DROP, cut);
}

function addDivider(widget) {
  const row = addRow(widget);
  row.setPadding(0, SIDE, 0, SIDE);
  const line = row.addStack();
  line.size = new Size(0, 1);
  line.backgroundColor = COLORS.divider;
  line.addSpacer();
}

function addChart(widget, view, geometry) {
  addCentered(widget, (row) => {
    const chart = row.addStack();
    chart.size = new Size(geometry.width, geometry.height);
    chart.backgroundImage = chartImage(view, geometry);
    const labels = chart.addImage(chartLabelsImage(view, geometry));
    labels.imageSize = new Size(geometry.width, geometry.height);
    labels.tintColor = COLORS.muted;
  });
}

// ---------- Екрани ----------

function scheduleWidget(place, view) {
  const { width, height } = widgetSize();
  const widget = newWidget(place);
  const side = headerSide(place, view.alert);
  const geometry = chartGeometry(width - 2 * CHART_SIDE, view.rows.length);
  const ornament = view.range || view.emergency ? null : ornamentImages();
  const middle = ornament ? ornament.red.size.height : RANGE_HEIGHT;
  const bottom = view.rows.length > 1 ? 6 : 7;
  const free = height - HEADER_HEIGHT - HEADLINE_HEIGHT - middle - (view.then ? THEN_HEIGHT : 0) - 1 - geometry.height - bottom;
  const above = Math.max(0, Math.min(free / 2 + (ornament ? 2 : 0), free - MIN_SPACER));
  const drop = Math.min(HEADLINE_DROP, above / 2);

  addHeader(widget, side, headerLeft(view), headerCenter(place, view.alert), headerRight(view, side));
  // Вільне місце ділиться навколо середини; нижній відступ гнучкий, бо справжня
  // висота може бути більшою за табличну.
  const lowered = view.range ? TITLE_DROP : 0;
  const gap = above - drop - lowered; // від'ємний: заголовок займає порожній верх рядка годин
  widget.addSpacer(drop + lowered);
  addHeadline(widget, view.headline);
  widget.addSpacer(Math.max(0, gap));
  if (view.range) {
    addRange(widget, view.range, view.alert, Math.max(0, -gap));
  } else if (view.emergency) {
    addCentered(widget, (row) => addTime(row, "Екстрені відключення", 24, view.alert), RANGE_HEIGHT);
  } else {
    addCentered(widget, (row) => {
      const { red, black } = ornament;
      const layers = row.addStack();
      layers.size = red.size;
      layers.backgroundImage = red;
      const image = layers.addImage(black);
      image.imageSize = black.size;
      image.tintColor = COLORS.ornament;
    });
  }
  widget.addSpacer();
  if (view.then) addCentered(widget, (row) => addText(row, view.then, 11, COLORS.muted), THEN_HEIGHT);
  addDivider(widget);
  addChart(widget, view, geometry);
  widget.addSpacer(bottom);
  return widget;
}

// ---------- Квадратний віджет ----------
// Кільце є прозорим фоном стека, а тексти поверх нього справжні: так вони
// самі змінюють колір із темою. Кольори рисочок однакові в обох темах.

const RING_FIELD = 155; // розміри кільця задано для квадрата 155×155
const RING = { inner: 56, outer: 65, long: 52, half: 2.6 }; // long: внутрішній край довгих рисочок
const POINTER_REACH = 4.5; // ближче, у градусах, трикутник заходить на довгу рисочку
const CENTER_LIFT = 8; // на скільки центр піднято, щоб трикутник часу не торкався тексту
const CENTER_MAX = 89; // найбільша висота центру разом із відступом під ним
const CORNER_HEIGHT = 17;

const ringSegments = (view) => view.rows[0].cells.map((state, slot) => ({ slot, angle: slot * 7.5, hex: cellHex(view, state) }));

// Точка на відстані radius від центру; 0° угорі, далі за годинниковою стрілкою.
function polar(angle, radius) {
  const turn = (angle * Math.PI) / 180;
  return [Math.sin(turn) * radius, -Math.cos(turn) * radius];
}

// Рисочка з округлими кутами, повернута на angle; grow розширює її на контур.
function ringTick(angle, grow = 0, start = RING.inner) {
  const inner = start - grow;
  const outer = RING.outer + grow;
  const half = RING.half + grow;
  const cut = [[0, 1.6], [0.47, 0.47], [1.6, 0]];
  const edge = [
    ...cut.map(([x, y]) => [-half + x, outer - y]), ...cut.map(([x, y]) => [half - y, outer - x]),
    ...cut.map(([x, y]) => [half - x, inner + y]), ...cut.map(([x, y]) => [-half + y, inner + x]),
  ];
  const [sin, cos] = polar(angle, 1);
  return edge.map(([x, r]) => [x * -cos + r * sin, x * sin + r * cos]);
}

function fillShape(context, points, hex) {
  const path = new Path();
  points.forEach(([x, y], i) => (i ? path.addLine(new Point(x, y)) : path.move(new Point(x, y))));
  path.closeSubpath();
  context.addPath(path);
  context.setFillColor(color(hex));
  context.fillPath();
}

// Кут хвилини доби. Рисочка півгодини стоїть на куті свого початку, тож рисочки 00, 06,
// 12 і 18 годин точно вертикальні й горизонтальні, а весь відлік зсунуто на пів рисочки.
const ringAngle = (minute) => minute / 4 - 3.75;

// Довга рисочка, якої торкається трикутник часу: тоді вона сама стає вказівником.
function pointedSlot(minute) {
  const turn = ringAngle(minute) / 90;
  const nearest = Math.round(turn);
  return Math.abs(turn - nearest) * 90 <= POINTER_REACH ? (nearest * 12) % SLOTS : null;
}

function ringImage(view, side) {
  const scale = side / RING_FIELD;
  const place = (points) => points.map(([x, y]) => [side / 2 + x * scale, side / 2 + y * scale]);
  const pointed = pointedSlot(view.minute);
  return drawImage(side, side, (context) => {
    for (const { slot, angle, hex } of ringSegments(view)) {
      const start = slot % 12 === 0 ? RING.long : RING.inner;
      const ink = slot === pointed ? markerHex(view) : hex;
      if (ink === COLORS.off || ink === COLORS.offUnknown) fillShape(context, place(ringTick(angle, 0.4, start)), COLORS.offEdge);
      fillShape(context, place(ringTick(angle, 0, start)), ink);
    }
    if (pointed !== null) return;
    const now = ringAngle(view.minute);
    // Трикутник вузький: рівносторонній, повернутий на 120°, здається спрямованим угору.
    fillShape(context, place([polar(now, 55), polar(now + 3.4, 47), polar(now - 3.4, 47)]), markerHex(view));
  });
}

function addCorners(canvas, left, right) {
  const row = addRow(canvas, CORNER_HEIGHT);
  if (left) left(row);
  row.addSpacer();
  if (right) right(row);
}

const alertCorner = (alert) => alert && ((row) => {
  row.addImage(alertImage(alert.level)).imageSize = new Size(CORNER_HEIGHT, CORNER_HEIGHT);
});

// Лівий нижній кут: значок тривоги, а без неї номер версії.
const alertOrVersion = (alert) => alertCorner(alert) || ((row) => addText(row, `v${VERSION}`, 9, COLORS.muted));

function addCornerPlace(row, place) {
  const text = CITIES[place.city].corner(place);
  addText(row, text, text.length > 5 ? 10 : 12, COLORS.muted, "bold");
}

function addCanvas(widget) {
  const canvas = widget.addStack();
  canvas.layoutVertically();
  canvas.setPadding(8, 11, 8, 11);
  return canvas;
}

function smallWidget(place, view) {
  const widget = newWidget(place);
  const canvas = addCanvas(widget);
  canvas.backgroundImage = ringImage(view, widgetSize().height); // сторона дорівнює висоті середнього
  addCorners(canvas, (row) => {
    row.addImage(ledImage(view.status.color)).imageSize = new Size(13, 13);
  }, (row) => addCornerPlace(row, place));
  canvas.addSpacer();

  const center = canvas.addStack();
  center.layoutVertically();
  let used = 0;
  const line = (height, fill) => {
    used += height;
    addCentered(center, fill, height);
  };
  const gap = (height) => {
    used += height;
    center.addSpacer(height);
  };
  line(16, (row) => addSymbol(row, view.status.icon, 15, COLORS.main));
  if (view.emergency) {
    for (const text of ["Екстрені", "відключення"]) line(17, (row) => addText(row, text, 14, COLORS.main, "bold"));
    gap(3);
    line(13, (row) => addText(row, "графіки не діють", 9.5, COLORS.muted));
  } else {
    line(15, (row) => addText(row, view.status.text, 12, COLORS.main, "bold"));
  }
  if (view.range) {
    gap(3);
    line(20, (row) => addTime(row, `${view.range.from}–${view.range.to}`, 14, view.alert));
    const left = view.timeLeft && `${view.running ? "ще" : "через"} ${view.timeLeft}`;
    if (left) line(13, (row) => addText(row, left, left.length > 13 ? 9.5 : 10.5, COLORS.muted));
    if (view.tomorrow) line(11, (row) => addText(row, view.running ? "до завтра" : "завтра", 9, COLORS.muted, "bold"));
  } else if (!view.emergency) {
    gap(5);
    for (const text of ["до кінця дня", "без відключень"]) line(13, (row) => addText(row, text, 10, COLORS.muted));
  }
  center.addSpacer(Math.min(2 * CENTER_LIFT, CENTER_MAX - used));

  canvas.addSpacer();
  addCorners(canvas, alertOrVersion(view.alert), (row) => addText(row, view.checkedAt, 9, COLORS.muted));
  return widget;
}

function smallMessage(place, { title, details, footer, small }, alert) {
  const widget = newWidget(place);
  const canvas = addCanvas(widget);
  addCorners(canvas, null, place && ((row) => addCornerPlace(row, place)));
  canvas.addSpacer();
  const line = (text, size, ink, weight, lines) => addCentered(canvas, (row) => {
    const item = addText(row, text, size, ink, weight);
    item.lineLimit = lines; // 0 = скільки потрібно
    item.centerAlignText();
  });
  line(title, 14, COLORS.main, "bold", 0);
  canvas.addSpacer(4);
  line(small || footer || details, 10, COLORS.muted, "regular", small ? 3 : 2);
  canvas.addSpacer();
  addCorners(canvas, place ? alertOrVersion(alert) : alertCorner(alert), null);
  return widget;
}

// ---------- Екран блокування ----------
// Обидва віджети малюються одним зображенням заввишки 72 умовні пункти.
// Система знебарвлює вміст, тому стани відрізняються формою, висотою рисочок
// та непрозорими відтінками сірого.

const LOCK_HEIGHT = 72;
const INK = "FFFFFF";
const DIM = "BEBEBE";
// Є світло — високі, немає — низькі, можливе відключення — середні.
const TICKS = { on: { height: 10, hex: INK }, off: { height: 5, hex: DIM }, possible: { height: 7.5, hex: DIM } };
const TICK_AREA = 10;
const LOCK_SIDE = 4; // поля прямокутного віджета
const LOCK_TEXT = 22; // текст праворуч від значка
// Кільце одним контуром: зовнішнє коло і внутрішнє у зворотному напрямку.
const RING_SHAPE = [[10, 1], [8.4, -1]].flatMap(([radius, way]) =>
  Array.from({ length: 41 }, (_, i) => polar(way * i * 9, radius)));
const BOLT = [[3, -10], [-7, 2], [-0.8, 2], [-3, 10], [7, -2], [0.8, -2]]; // гостра з обох кінців

// Частина фігури з одного боку прямої x·nx + y·ny = limit.
function clipShape(points, nx, ny, limit) {
  const side = ([x, y]) => x * nx + y * ny - limit;
  return points.flatMap((point, i) => {
    const next = points[(i + 1) % points.length];
    const [a, b] = [side(point), side(next)];
    const kept = a >= 0 ? [point] : [];
    if ((a >= 0) === (b >= 0)) return kept;
    const share = a / (a - b);
    return [...kept, [point[0] + (next[0] - point[0]) * share, point[1] + (next[1] - point[1]) * share]];
  });
}

// draw отримує полотно: width в умовних пунктах, unit — один справжній пункт,
// fill малює фігуру, write — рядок із серединою на висоті y.
function lockCanvas(place, width, height, draw) {
  const scale = height / LOCK_HEIGHT;
  const widget = new ListWidget();
  widget.setPadding(0, 0, 0, 0);
  widget.url = scriptUrl(place, widgetKind());
  const image = drawImage(width, height, (context) => draw({
    width: width / scale,
    unit: 1 / scale,
    fill: (points, hex = INK) => fillShape(context, points.map(([x, y]) => [x * scale, y * scale]), hex),
    write: (text, y, size, weight = "bold", align = "Center", x = 0) => {
      const line = size * scale * 1.2;
      // Рядок по центру точки x: рамка однаково відходить від неї в обидва боки.
      const reach = Math.min(x * scale, width - x * scale);
      const middle = align === "Center" && x > 0;
      const left = align === "Left" ? x * scale : middle ? x * scale - reach : 0;
      context.setFont(Font[`${weight}SystemFont`](size * scale));
      context.setTextColor(color(INK));
      context[`setTextAligned${align}`]();
      const right = align === "Right" ? LOCK_SIDE * scale : 0;
      context.drawTextInRect(text, new Rect(left, y * scale - line / 2, middle ? 2 * reach : width - left - right, line + 2));
    },
  }));
  const item = widget.addImage(image);
  item.imageSize = new Size(width, height);
  // Без вирівнювання Scriptable додає праворуч гнучкий відступ у 8 пунктів,
  // вміст стає ширшим за віджет, і iOS зсуває його на 4 пункти вліво.
  item.centerAlignImage();
  return widget;
}

const placed = (points, x, y, size) => points.map(([px, py]) => [px * size + x, py * size + y]);

// Відстань від центру значка стану до його лівого краю.
const statusReach = (status, size) => ({ "bolt.fill": 7, "bolt.slash.fill": 9, "questionmark.circle": 10 }[status.icon] || 5) * size;

function threatShape(level) {
  const turn = Math.SQRT1_2;
  const { shape } = ALERT_ICONS[level] || ALERT_ICONS.red;
  return shape.map(([x, y]) => [(x - y) * turn, (x + y) * turn]);
}

const threatReach = (level, size) => -Math.min(...threatShape(level).map(([x]) => x)) * size;

function drawThreat({ fill }, level, x, y, size) {
  fill(placed(threatShape(level), x, y, size));
}

function drawStatus({ fill, write, width }, status, x, y, size) {
  if (status.icon === "questionmark") {
    if (x === width / 2) write("?", y, 20 * size);
    else write("?", y, 20 * size, "bold", "Left", x - 5 * size);
  } else if (status.icon === "questionmark.circle") {
    fill(placed(RING_SHAPE, x, y, size));
    write("?", y, 14 * size, "bold", "Center", x);
  } else if (status.icon === "bolt.slash.fill") {
    const turn = Math.SQRT1_2;
    for (const part of [clipShape(BOLT, turn, -turn, 2), clipShape(BOLT, -turn, turn, 2)]) fill(placed(part, x, y, size));
    fill(placed([[-9, -7.6], [-7.6, -9], [9, 7.6], [7.6, 9]], x, y, size));
  } else {
    fill(placed(BOLT, x, y, size));
  }
}

// Горизонтальна доба: x — лівий край, top — верх рисочок; трикутник часу над ними.
function drawBar({ fill }, view, x, top, length) {
  const pitch = length / SLOTS;
  const bottom = top + TICK_AREA;
  view.rows[0].cells.forEach((state, slot) => {
    const { height, hex } = TICKS[state];
    const left = x + slot * pitch;
    const right = left + pitch * 0.66;
    fill([[left, bottom - height], [right, bottom - height], [right, bottom], [left, bottom]], hex);
  });
  const now = x + (view.minute / DAY_MINUTES) * length;
  fill([[now, top - 0.6], [now - 2.4, top - 3.6], [now + 2.4, top - 3.6]]);
}

// Найбільший розмір, за якого жирний рядок уміщається в room умовних пунктів.
const fitSize = (text, size, room) => Math.min(size, room / (text.length * 0.62));

function rectangularWidget(place, view) {
  const { lockWidth, lockHeight } = widgetSize();
  return lockCanvas(place, lockWidth, lockHeight, (canvas) => {
    const { write, width } = canvas;
    drawBar(canvas, view, LOCK_SIDE, 57, width - 2 * LOCK_SIDE);
    const status = (y, size) => drawStatus(canvas, view.status, LOCK_SIDE + statusReach(view.status, size), y, size);
    const range = view.range && `${view.range.from} – ${view.range.to}`;
    const emergency = (y) => {
      const text = "Екстрені відключення";
      write(text, y, fitSize(text, 14, width - LOCK_TEXT - LOCK_SIDE), "bold", "Left", LOCK_TEXT);
    };
    if (view.alert) {
      drawThreat(canvas, view.alert.level, LOCK_SIDE + threatReach(view.alert.level, 0.95), 13, 0.95);
      write(view.alert.title, 13, 12, "bold", "Left", LOCK_TEXT);
      status(35, 0.75);
      if (view.emergency) {
        emergency(35);
        return;
      }
      write(range || "Без відключень", 35, range ? 15 : 13, "bold", "Left", LOCK_TEXT);
      return;
    }
    status(13, 0.8);
    if (view.emergency) {
      emergency(13);
      write("Графіки не діють", 35, 13, "medium", "Left", LOCK_SIDE);
      return;
    }
    write(view.status.text, 13, 14, "bold", "Left", LOCK_TEXT);
    if (!range) {
      write("Без відключень", 35, 14, "medium", "Left", LOCK_SIDE);
      return;
    }
    if (view.tomorrow) write("завтра", 13, 11, "medium", "Right");
    // Довгий відлік залишає проміжку часу менше місця.
    const long = view.timeLeft && view.timeLeft.length > 7;
    write(range, 35, long ? 14 : 15, "bold", "Left", LOCK_SIDE);
    if (view.timeLeft) write(view.timeLeft, 35.6, long ? 10 : 10.5, "medium", "Right");
  });
}

function circularWidget(place, view) {
  const { circle } = widgetSize();
  return lockCanvas(place, circle, circle, (canvas) => {
    const center = LOCK_HEIGHT / 2;
    const length = SLOTS * canvas.unit; // рисочка з проміжком = 1 пункт, тобто 3 пікселі
    drawBar(canvas, view, center - length / 2, 49, length);
    const label = view.emergency ? "екстр." : view.soon ? "зараз" : view.nextChange;
    const y = label ? 13.5 : 25;
    if (view.alert) {
      drawStatus(canvas, view.status, center - 9.5, y, 0.8);
      drawThreat(canvas, view.alert.level, center + 9.5, y, 0.95);
    } else {
      drawStatus(canvas, view.status, center, y, label ? 0.85 : 1.4);
    }
    if (label) canvas.write(label, 34, view.soon || view.emergency ? 14 : 17);
  });
}

function lockMessage(place, { lock, circle }, alert) {
  const { circle: side, lockWidth, lockHeight } = widgetSize();
  if (widgetKind() === "circular") {
    return lockCanvas(place, side, side, (canvas) => {
      if (alert) {
        drawThreat(canvas, alert.level, LOCK_HEIGHT / 2, 22, 1.3);
        canvas.write("—:—", 46, 15);
        return;
      }
      circle.forEach((line, i) => canvas.write(line, 36 + (i - (circle.length - 1) / 2) * 16, 13));
    });
  }
  return lockCanvas(place, lockWidth, lockHeight, (canvas) => {
    const [text, hint] = lock;
    const room = canvas.width - 2 * LOCK_SIDE;
    if (alert) {
      drawThreat(canvas, alert.level, LOCK_SIDE + threatReach(alert.level, 0.95), 26, 0.95);
      canvas.write(alert.title, 26, 12, "bold", "Left", LOCK_TEXT);
      canvas.write(text, 46, fitSize(text, 11, room - LOCK_TEXT + LOCK_SIDE), "medium", "Left", LOCK_TEXT);
      return;
    }
    canvas.write(text, 26, fitSize(text, 14, room), "bold", "Left", LOCK_SIDE);
    canvas.write(hint, 46, fitSize(hint, 11, room), "medium", "Left", LOCK_SIDE);
  });
}

function messageWidget(place, now, message, alert = null) {
  const { title, details, footer } = message;
  const kind = widgetKind();
  if (kind === "circular" || kind === "rectangular") return lockMessage(place, message, alert);
  if (kind === "small") return smallMessage(place, message, alert);
  const widget = newWidget(place);
  const { date } = kyivParts(now);
  addHeader(widget, headerSide(place, alert), (column) => {
    const first = addRow(column, 17);
    if (alert) addAnnounced(first, alert);
    addSideRow(column, false, (row) => { if (alert && alert.checked) addText(row, alert.checked, 10, COLORS.headerSecond); });
  }, headerCenter(place, alert), (column) => {
    addSideRow(column, true, (row) => addText(row, `${date.slice(8)}.${date.slice(5, 7)}`, 11, COLORS.headerSecond));
    addSideRow(column, true, () => {});
  });
  const line = (text, size, ink, weight, lines = 1) => {
    const row = addRow(widget);
    row.setPadding(0, SIDE, 0, SIDE);
    addText(row, text, size, ink, weight).lineLimit = lines;
    row.addSpacer();
  };
  widget.addSpacer();
  line(title, title.length > 32 ? 15 : 18, COLORS.main, "bold", 2);
  widget.addSpacer(5);
  line(details, 11, COLORS.muted, "regular", 2);
  widget.addSpacer();
  if (footer) line(footer, 11, COLORS.muted);
  widget.addSpacer(8);
  return widget;
}

// ============================================================
// 4. ЗАПУСК
// ============================================================

const RETRY_TEXT = "Торкніться, щоб перевірити ще раз";
const RETRY_LOCK = "Торкніться, щоб оновити";
const NO_DATA = { details: RETRY_TEXT, lock: ["Немає даних", RETRY_LOCK], circle: ["немає", "даних"] };

// Підказка щодо Parameter: details пояснює, що саме виправити.
const hint = (title, details, lockTitle, lockHint) => ({
  title, details, small: details, footer: RETRY_TEXT, lock: [lockTitle, lockHint], circle: ["адреса", "?"],
});
const noPlace = () => hint("Вкажіть чергу або адресу", "Parameter, напр. 4.2 або Хрещатик, 12", "Вкажіть адресу", "або чергу, напр. 4.2");

const ADDRESS_MESSAGES = {
  "street-missing": noPlace,
  "house-missing": () => hint("Додайте номер будинку", "Parameter, напр. Хрещатик, 12", "Додайте будинок", "Напр. Хрещатик, 12"),
  "street-unknown": () => hint("Вулицю не знайдено", "Перевірте назву в Parameter", "Вулицю не знайдено", "Перевірте Parameter"),
  "street-ambiguous": (options) => ({
    ...hint("Уточніть вулицю", options.join(", "), "Уточніть вулицю", "Додайте тип або район"),
    small: options.slice(0, 2).join(", "),
  }),
  "house-unknown": () => hint("Будинок не знайдено", "Перевірте номер у Parameter", "Будинок не знайдено", "Перевірте Parameter"),
  "entrance-needed": (options) => hint("Уточніть ввід", `Напр. ${options[0]}`, "Уточніть ввід", `Напр. ${options[0]}`),
  unconfirmed: () => ({ ...NO_DATA, title: "Адресу ще не підтверджено", footer: "Спробуємо під час наступного оновлення", lock: ["Адресу не підтверджено", RETRY_LOCK] }),
};

const LAYOUTS = {
  medium: { draw: scheduleWidget, present: "presentMedium" },
  small: { draw: smallWidget, present: "presentSmall" },
  circular: { draw: circularWidget, present: "presentAccessoryCircular" },
  rectangular: { draw: rectangularWidget, present: "presentAccessoryRectangular" },
};

// Готує дані й повертає функцію, яка малює віджет розміру widgetKind().
async function prepareWidget(now) {
  const settings = readSettings();
  let { place } = settings;
  const show = (message, alert) => () => {
    const widget = messageWidget(place, now, message, alertView(alert));
    widget.refreshAfterDate = nextRefresh(null, now, alert);
    return widget;
  };
  if (!place) return show(noPlace(), null);

  let [{ state, events, problem }, alert] = await Promise.all([loadSchedule(place, now), loadAlert(settings, now)]);
  // Поки надходив графік, інший віджет міг уже отримати відповідь про тривогу.
  if (alert.pending) alert = await loadAlert(settings, now);
  if (!state && problem) return show(ADDRESS_MESSAGES[problem.kind](problem.options), alert);
  if (!state) return show({ ...NO_DATA, title: "Не вдалося отримати дані", footer: "Успішного оновлення ще не було" }, alert);
  if (state.group) place = { ...place, group: state.group };
  if (state.today.date !== kyivParts(now).date) {
    const shown = state.today.date.split("-").reverse().join(".");
    return show({ ...NO_DATA, title: "Немає графіка на сьогодні", footer: `Останні дані: ${shown}` }, alert);
  }
  await notifyAll(place, state, events, now);
  if (state.today.unknown) {
    return show({ ...NO_DATA, title: "Немає графіка на сьогодні", footer: "Ще не опубліковано", lock: ["Немає графіка", RETRY_LOCK] }, alert);
  }
  const view = buildView(state, now, alert);
  return () => {
    const widget = LAYOUTS[widgetKind()].draw(place, view);
    widget.refreshAfterDate = nextRefresh(state, now, alert);
    return widget;
  };
}

function unsupportedWidget() {
  const widget = newWidget(null);
  const inline = config.widgetFamily === "accessoryInline";
  const text = widget.addText(inline ? "Оберіть інший віджет" : "Підтримуються: середній, малий, а також маленький і прямокутний на екрані блокування");
  if (!inline) {
    text.font = Font.regularSystemFont(12);
    text.textColor = COLORS.main;
    text.minimumScaleFactor = 0.6;
    widget.setPadding(8, 8, 8, 8);
  }
  return widget;
}

// Помилки коду викидаються: завантажувач повертає попередню версію.
async function build({ settings, trial = false } = {}) {
  for (const name of Object.keys(CONFIG)) if (settings && name in settings) CONFIG[name] = settings[name];
  const kind = widgetKind();
  if (!kind) return { widget: unsupportedWidget(), present: "presentMedium" };
  trialRun = trial;
  try {
    const draw = await prepareWidget(Date.now());
    if (trial) {
      for (trialKind of Object.keys(LAYOUTS)) draw();
      trialKind = null;
    }
    return { widget: draw(), present: LAYOUTS[kind].present };
  } finally {
    trialRun = false;
    trialKind = null;
  }
}

module.exports = { build };

if (TEST) {
  Object.assign(TEST, {
    build, kyivParts, kyivMoment, shiftDate, clock, hoursText, countdownText,
    placeOf, parseAddress, readSettings, scriptUrl, widgetKind, ringSegments, themeColor, widgetSize, readJson, writeJson,
    parseSchedule, periodsOf, offMinutes, validState, loadSchedule, buildView, placeLabels, ornamentImages, loadAlert,
  });
}

// eWidget module end
