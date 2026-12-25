// eWidget: відключення світла та повітряні тривоги, Івано-Франківськ.
// Середній віджет для Scriptable. Parameter віджета: 4.2 або 4.2;КЛЮЧ

const TEST = typeof __EWIDGET_TEST__ === "undefined" ? null : __EWIDGET_TEST__;

// ============================================================
// 1. НАЛАШТУВАННЯ
// ============================================================

const CONFIG = {
  GROUP: "",               // черга, якщо Parameter порожній, напр. "4.2"
  THEME_COLOR: "",         // колір оформлення, напр. "34C759"; порожньо = жовтий
  NOTIFICATIONS: true,     // сповіщення про зміну графіка
  REMINDERS: true,         // нагадування перед вимкненням і поверненням світла
  REMINDER_MINUTES: 15,    // за скільки хвилин нагадувати
  QUIET_FROM: 23,          // з цієї години сповіщення без звуку
  QUIET_TO: 7,             // з цієї години звук знову є
  ALERTS_API_KEY: "",      // краще вказувати в Parameter: цей файл може потрапити в Git
  ALERTS_REGION_ID: "632", // громада Івано-Франківська
  ALERT_PREVIEW: null,     // "red" або "yellow" показує тривогу для перевірки вигляду
  PREVIEW_SIZE: "medium",  // перегляд у застосунку: "medium", "small", "circular" або "rectangular"
  REFRESH_MINUTES: 15,     // бажане оновлення без ключа тривог
  ALERT_REFRESH_IDLE: 5,   // з ключем, коли тривоги немає
  ALERT_REFRESH_ACTIVE: 2, // під час тривоги
  ...(TEST ? TEST.overrides : {}),
};

const CITY = "Івано-Франківськ";
const SITE = "https://svitlo.oe.if.ua";
const SCHEDULE_API = "https://be-svitlo.oe.if.ua/schedule-by-queue?queue=";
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

// ---------- Налаштування ----------

const KEY_SECRET = "ewidget.alertsKey";
const QUEUE_SECRET = "ewidget.queue";

function normalizeQueue(value) {
  const queue = String(value ?? "").trim().replace(",", ".");
  return /^\d{1,2}\.\d{1,2}$/.test(queue) ? queue : null;
}

function parseParameter(value) {
  const [queue, ...key] = String(value ?? "").split(";");
  return { queue: normalizeQueue(queue), alertsKey: key.join(";").trim() };
}

const readSecret = (name) => (Keychain.contains(name) ? Keychain.get(name) : "");

function writeSecret(name, value) {
  if (value) Keychain.set(name, value);
  else if (Keychain.contains(name)) Keychain.remove(name);
}

// У віджеті все визначає Parameter. Застосунок його не бачить,
// тому віджет лишає чергу й ключ у Keychain.
function readSettings() {
  if (config.runsInWidget) {
    const parameter = parseParameter(args.widgetParameter);
    const settings = {
      queue: String(args.widgetParameter ?? "").trim() ? parameter.queue : normalizeQueue(CONFIG.GROUP),
      alertsKey: parameter.alertsKey || CONFIG.ALERTS_API_KEY,
    };
    if (settings.queue) {
      writeSecret(QUEUE_SECRET, settings.queue);
      writeSecret(KEY_SECRET, settings.alertsKey);
    }
    return settings;
  }
  const query = args.queryParameters || {};
  return {
    queue: normalizeQueue(query.queue) || normalizeQueue(CONFIG.GROUP) || normalizeQueue(readSecret(QUEUE_SECRET)),
    alertsKey: CONFIG.ALERTS_API_KEY || readSecret(KEY_SECRET),
  };
}

const KINDS = { medium: "medium", small: "small", accessoryCircular: "circular", accessoryRectangular: "rectangular" };

// Розкладка: medium, small, circular, rectangular або null для непідтримуваного розміру.
function widgetKind() {
  if (config.runsInWidget) return KINDS[config.widgetFamily] || null;
  const query = args.queryParameters || {};
  const wanted = query.size || (query.queue ? "medium" : CONFIG.PREVIEW_SIZE);
  return Object.values(KINDS).includes(wanted) ? wanted : "medium";
}

function scriptUrl(queue, kind) {
  const url = URLScheme.forRunningScript();
  const query = [];
  if (queue) query.push(`queue=${encodeURIComponent(queue)}`);
  if (kind && kind !== "medium") query.push(`size=${kind}`);
  return query.length ? `${url}${url.includes("?") ? "&" : "?"}${query.join("&")}` : url;
}

// ---------- Файли та мережа ----------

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
  try {
    FileManager.local().writeString(filePath(name), JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Файл ${name} не збережено: ${error.message}`);
    return false;
  }
}

async function httpGet(url, headers, timeout) {
  const request = new Request(url);
  request.headers = headers;
  request.timeoutInterval = timeout;
  const text = await request.loadString();
  return { status: request.response.statusCode, text };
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

function buildCells(intervals) {
  const cells = Array(SLOTS).fill("on");
  for (const { from, to, status } of intervals) {
    const start = parseClock(from);
    const end = parseClock(to);
    const state = Number(status) === 1 ? "off" : "possible";
    if (state === "possible") console.warn(`Невідомий статус інтервалу: ${status}`);
    const last = end <= start ? SLOTS : Math.ceil(end / SLOT);
    for (let i = Math.floor(start / SLOT); i < last; i++) if (cells[i] !== "off") cells[i] = state;
  }
  return cells;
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
const stateFile = (queue) => `ewidget-${queue}.json`;

function validDay(day) {
  return Boolean(day) && /^\d{4}-\d{2}-\d{2}$/.test(day.date) && Array.isArray(day.cells)
    && day.cells.length === SLOTS && day.cells.every((cell) => ["on", "off", "possible"].includes(cell));
}

function validState(state, queue, now) {
  return Boolean(state) && state.version === STATE_VERSION && state.queue === queue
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
  const text = days.map((day) => (day ? offPattern(day) : "none")).join("|");
  let hash = 5381;
  for (const char of text) hash = (hash * 33 + char.charCodeAt(0)) % 4294967296;
  return hash.toString(36);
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

function mergeSchedule(previous, fresh, queue, now) {
  const { date, minute } = kyivParts(now);
  const known = (day, wanted) => (day && day.date === wanted ? day : null);
  const oldToday = known(previous && previous.today, date);
  const oldTomorrow = known(previous && previous.tomorrow, shiftDate(date, 1));
  const missing = previous ? previous.missingSince : {};
  const today = confirmDay(oldToday, fresh.today, missing.today, now);
  const tomorrow = confirmDay(oldTomorrow, fresh.tomorrow, missing.tomorrow, now);
  const events = findEvents(previous, oldToday, oldTomorrow, today.day, tomorrow.day, minute);
  const state = {
    version: STATE_VERSION,
    queue,
    today: today.day,
    tomorrow: tomorrow.day,
    checkedAt: now,
    change: findChange(oldToday, previous && previous.change, today.day, now),
    shortening: findShortening(oldToday, previous && previous.shortening, today.day, minute, now),
    missingSince: { today: today.since, tomorrow: tomorrow.since },
  };
  return { state, events };
}

async function loadSchedule(queue, now) {
  const { date } = kyivParts(now);
  const readPrevious = () => {
    const saved = readJson(stateFile(queue));
    return validState(saved, queue, now) ? rollDay(saved, date) : null;
  };
  try {
    const fresh = await fetchSchedule(queue, date);
    // Стан читається після відповіді: інший віджет міг уже помітити ту саму зміну.
    const { state, events } = mergeSchedule(readPrevious(), fresh, queue, now);
    // Без збереженого стану та сама подія надсилалася б під час кожного оновлення.
    return writeJson(stateFile(queue), state) ? { state, events } : { state, events: null };
  } catch (error) {
    console.error(`Графік не отримано: ${error.message}`);
    return { state: readPrevious(), events: null };
  }
}

// ---------- Сповіщення ----------

function soundAt(ms) {
  const hour = Math.floor(kyivParts(ms).minute / 60);
  const { QUIET_FROM: from, QUIET_TO: to } = CONFIG;
  const quiet = from > to ? hour >= from || hour < to : hour >= from && hour < to;
  return quiet ? null : "default";
}

async function schedulePush(identifier, title, body, deliverAt, now) {
  const push = new Notification();
  push.identifier = identifier;
  push.threadIdentifier = "ewidget";
  push.title = title;
  push.body = body;
  push.openURL = SITE;
  push.sound = soundAt(deliverAt || now);
  if (deliverAt) push.setTriggerDate(new Date(deliverAt));
  await push.schedule();
}

function changeText({ from, to, returnAt }) {
  let text = `Було ${from ? hoursText(from) : "без відключень"}, ${to ? `стало ${hoursText(to)}` : "тепер без відключень"}`;
  if (from === to) text = `Відключення перенесено, всього ${hoursText(to)}`;
  return returnAt ? `${text}. Світло о ${clock(returnAt)}` : text;
}

async function sendChanges(queue, events, now) {
  const { today, tomorrow } = events;
  if (today) await schedulePush(`ewidget-${queue}-${today.id}`, `Графік змінено · ${queue}`, changeText(today), null, now);
  if (!tomorrow) return;
  const isNew = tomorrow.from === null;
  const appeared = tomorrow.to ? `Завтра ${hoursText(tomorrow.to)} без світла` : "Завтра без відключень 🎉";
  await schedulePush(`ewidget-${queue}-${tomorrow.id}`, `${isNew ? "Графік на завтра" : "Завтра змінено"} · ${queue}`,
    isNew ? appeared : changeText(tomorrow), null, now);
}

function plannedReminders(queue, { today, tomorrow }, now) {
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
      identifier: `ewidget-${queue}-reminder-${day.date}-${minute % DAY_MINUTES}-${cell}`,
      title: `${off ? "Відключення" : "Світло"} за ${lead} хв · ${queue}`,
      body: `Світло ${off ? "зникне" : "увімкнуть"} о ${clock(minute)}`,
      deliverAt,
    }];
  });
}

// Чіпає лише власні нагадування: інші скрипти мають свої сповіщення.
async function syncReminders(queue, state, now) {
  const wanted = CONFIG.REMINDERS ? plannedReminders(queue, state, now) : [];
  const own = (await Notification.allPending()).filter((item) => /^ewidget-[\d.]+-reminder-/.test(item.identifier));
  const outdated = own.map((item) => item.identifier).filter((id) => !wanted.some((item) => item.identifier === id));
  if (outdated.length) await Notification.removePending(outdated);
  for (const item of wanted) {
    const existing = own.find((other) => other.identifier === item.identifier);
    const planned = existing && existing.nextTriggerDate ? new Date(existing.nextTriggerDate).getTime() : 0;
    if (Math.abs(planned - item.deliverAt) > 1000) {
      await schedulePush(item.identifier, item.title, item.body, item.deliverAt, now);
    }
  }
}

// Збій сповіщень не заважає показати віджет.
async function notifyAll(queue, state, events, now) {
  const attempt = async (work) => {
    try {
      await work();
    } catch (error) {
      console.error(`Сповіщення не надіслано: ${error.message}`);
    }
  };
  if (events && CONFIG.NOTIFICATIONS) await attempt(() => sendChanges(queue, events, now));
  await attempt(() => syncReminders(queue, state, now));
}

// ---------- Повітряні тривоги ----------

const ALERT_INTERVAL = MINUTE;
const ALERT_KEEP = 15 * MINUTE;
const alertFile = () => `ewidget-alert-${CONFIG.ALERTS_REGION_ID}.json`;

function parseMoment(value) {
  const text = String(value ?? "");
  const moment = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`);
  return Number.isFinite(moment) ? moment : null;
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

async function requestAlert(key, saved, now) {
  let wait = ALERT_INTERVAL;
  try {
    const headers = { Authorization: key, Accept: "application/json" };
    const { status, text } = await httpGet(ALERTS_API + CONFIG.ALERTS_REGION_ID, headers, 5);
    if (status === 429) {
      const seconds = /(\d+)\s*second/i.exec(text);
      if (seconds) wait = Math.max(wait, (Number(seconds[1]) + 2) * 1000);
    }
    if (status !== 200) throw new Error(`код ${status}`);
    return { ...parseAlerts(JSON.parse(text)), successAt: now, nextRequestAt: now + wait, failed: false };
  } catch (error) {
    console.warn(`Тривоги не отримано: ${error.message}`);
    return { level: null, announcedAt: null, successAt: null, ...saved, nextRequestAt: now + wait, failed: true };
  }
}

async function loadAlert(settings, now) {
  if (CONFIG.ALERT_PREVIEW) {
    return { level: CONFIG.ALERT_PREVIEW, announcedAt: now - 10 * MINUTE, stale: false, checkedAt: now, nextRequestAt: null };
  }
  if (!settings.alertsKey) return { level: null, stale: false, nextRequestAt: null };
  let state = readJson(alertFile());
  const saved = state;
  // Час наступного запиту з далекого майбутнього означає зламаний файл.
  if (!state || !(state.nextRequestAt > now) || state.nextRequestAt > now + 60 * MINUTE) {
    // Позначка до запиту, щоб інший віджет не надіслав такий самий.
    writeJson(alertFile(), { ...saved, nextRequestAt: now + ALERT_INTERVAL, pending: true });
    state = await requestAlert(settings.alertsKey, saved && { ...saved, pending: false }, now);
    writeJson(alertFile(), state);
  }
  const visible = state.level && now - state.successAt <= ALERT_KEEP;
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

function powerStatus(cell, soon) {
  if (soon) return { text: "Зараз буде", color: COLORS.red, icon: "bolt.fill" };
  if (cell === "off") return { text: "Відсутнє", color: COLORS.red, icon: "bolt.slash.fill" };
  if (cell === "possible") return { text: "Можливо", color: COLORS.amber, icon: "questionmark" };
  return { text: "Є світло", color: COLORS.green, icon: "bolt.fill" };
}

function dayWord(period) {
  if (period.start >= DAY_MINUTES) return " завтра";
  return period.end > DAY_MINUTES ? " до завтра" : "";
}

const THEN_TEXT = { on: "заживлення", off: "відключення", possible: "можливе відключення" };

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
  const status = powerStatus(today.cells[Math.floor(minute / SLOT)], soon);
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
      ? `Потім ${clock(following.start)} – ${clock(following.end)} · ${THEN_TEXT[following.state]}` : null,
    rows: chartRows(state),
  };
}

// ---------- Наступне оновлення ----------

function nextRefresh(state, now, alert) {
  const { date, minute } = kyivParts(now);
  const times = [now + CONFIG.REFRESH_MINUTES * MINUTE, kyivMoment(date, DAY_MINUTES)];
  if (alert && alert.nextRequestAt) {
    const interval = alert.level ? CONFIG.ALERT_REFRESH_ACTIVE : CONFIG.ALERT_REFRESH_IDLE;
    times.push(Math.max(now + interval * MINUTE, alert.nextRequestAt));
  }
  if (alert && alert.pending) times.push(alert.nextRequestAt);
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

const THEME = themeColor();
const COLORS = {
  background: themed("FFFFFF", "2B2B2D"),
  main: themed("14141E", "FFFFFF"),
  muted: themed("4C566B", "AEB6C8"),
  divider: themed("D1D1D6", "4A4A4D"),
  ornament: themed("4A4E5A", "F2F2F4"),
  danger: color("FF3B30"),
  drone: themed("000000", "FFD60A"),
  droneShadow: themed("FFD60A", "000000"),
  headerMain: color("2B2100"),
  headerSecond: THEME ? themed("4C566B", "3C4557") : color("5E4A00"),
  status: color("000000"),
  on: THEME || "FFD60A",
  off: "000000",
  possible: "FFB020",
  green: "34D058",
  red: "E5484D",
  amber: "FFB020",
};
const HEADER_GRADIENT = THEME ? [mixHex(THEME, 0.2), mixHex(THEME, -0.1)] : ["FADE4C", "F0BC44"];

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
const LABEL_HEIGHT = 10;
const RULER_HEIGHT = 5;
const DIGITS_HEIGHT = 13;
const BAR_INSET = 8;
const NAME_X = 4;
const LABEL_FONT = 8.5;
const textWidth = (text, size) => text.length * size * 0.58;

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
      row.cells.forEach((cell, slot) =>
        drawCube(context, geometry.x(slot * SLOT) + 0.25, geometry.cubeY(i), geometry.pitch - 0.5, CUBE_HEIGHT, COLORS[cell]));
    });
    fillRounded(context, geometry.x(view.minute) - 1.4, geometry.cubeY(0), 2.8, CUBE_HEIGHT, 0.8, color(view.status.color));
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
        const text = hoursText(period.end - period.start);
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

const MOTIFS = [
  ["..#..", ".#.#.", "#...#", ".#.#.", "..#.."], // ромб
  ["..#..", ".###.", "#####", ".###.", "..#.."], // суцільний ромб
  ["..#..", "..#..", "#####", "..#..", "..#.."], // хрест
  ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"], // X
  ["#.#.#", ".###.", "#####", ".###.", "#.#.#"], // зірка
  ["#####", "#...#", "#...#", "#...#", "#####"], // квадрат
  ["#.#.#", ".#.#.", "#.#.#", ".#.#.", "#.#.#"], // решітка
];
const STITCH = [".", ".", "#", ".", "."];

function ornamentImage() {
  const step = 6.3;
  const columns = [STITCH];
  for (let i = 0; i < 5; i++) columns.push(MOTIFS[Math.floor(Math.random() * MOTIFS.length)], STITCH);
  const lines = [0, 1, 2, 3, 4].map((row) => columns.map((motif) => motif[row]).join(""));
  return drawImage(lines[0].length * step, 5 * step, (context) => {
    lines.forEach((line, row) => [...line].forEach((mark, column) => {
      if (mark !== "#") return;
      fillRounded(context, column * step + 0.3, row * step + 0.3, step - 0.6, step - 0.6, 1.4, color("FFFFFF", 0.8));
      fillRounded(context, column * step + 0.3, row * step + step / 2, step - 0.6, step / 2 - 0.3, 1.2, color("FFFFFF", 0.9));
    }));
  });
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
const THEN_HEIGHT = 15;
const HEADLINE_DROP = 5;
const headerSide = (alert) => Math.floor((widgetSize().width - 2 * SIDE - (alert ? 118 : 143)) / 2);

function newWidget(queue) {
  const widget = new ListWidget();
  widget.setPadding(0, 0, 0, 0);
  widget.spacing = 0;
  widget.backgroundColor = COLORS.background;
  widget.url = scriptUrl(queue, widgetKind());
  return widget;
}

// Бокові колонки однакової ширини, тому центр завжди посередині.
function addHeader(widget, side, left, center, right) {
  const header = addRow(widget, HEADER_HEIGHT);
  const gradient = new LinearGradient();
  gradient.colors = HEADER_GRADIENT.map((hex) => color(hex));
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

function headerCity(queue) {
  return (column) => {
    const line = (text, size, ink, weight) => {
      const row = addRow(column, 17);
      row.addSpacer();
      addText(row, text, size, ink, weight);
      row.addSpacer();
    };
    line(CITY, 14, COLORS.headerMain, "bold");
    line(`черга ${queue || "?"}`, 10.5, COLORS.headerSecond);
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

const headerCenter = (queue, alert) => (alert ? headerAlert(alert) : headerCity(queue));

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
      addText(row, view.total, view.oldTotal ? 10 : 11, COLORS.headerMain, "bold");
      if (view.oldTotal) {
        row.addSpacer(2);
        addText(row, strikethrough(view.oldTotal), 9.5, COLORS.headerSecond);
      }
    };
    fill(first);
    addSideRow(column, false, (row) => addText(row, view.second, 10, COLORS.headerSecond));
  };
}

// Ширина напису жирним 11 пт: за нею діод стає точно під значком стану.
const STATUS_WIDTHS = { "Є світло": 47, "Відсутнє": 50, "Зараз буде": 62, "Можливо": 52 };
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

function addHeadline(widget, parts) {
  const length = parts.reduce((sum, part) => sum + part.text.length, 0);
  const size = Math.min(13.4, 560 / length);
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

function addRange(widget, range, alert) {
  addCentered(widget, (row) => {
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
  }, RANGE_HEIGHT);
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

function scheduleWidget(queue, view) {
  const { width, height } = widgetSize();
  const widget = newWidget(queue);
  const side = headerSide(view.alert);
  const geometry = chartGeometry(width - 2 * CHART_SIDE, view.rows.length);
  const ornament = view.range ? null : ornamentImage();
  const middle = ornament ? ornament.size.height : RANGE_HEIGHT;
  const bottom = view.rows.length > 1 ? 6 : 7;
  const free = height - HEADER_HEIGHT - HEADLINE_HEIGHT - middle - (view.then ? THEN_HEIGHT : 0) - 1 - geometry.height - bottom;
  const above = Math.max(0, Math.min(free / 2 + (ornament ? 2 : 0), free - MIN_SPACER));
  const drop = Math.min(HEADLINE_DROP, above / 2);

  addHeader(widget, side, headerLeft(view), headerCenter(queue, view.alert), headerRight(view, side));
  // Вільне місце ділиться навколо середини; нижній відступ гнучкий, бо справжня
  // висота може бути більшою за табличну.
  widget.addSpacer(drop);
  addHeadline(widget, view.headline);
  widget.addSpacer(above - drop);
  if (view.range) {
    addRange(widget, view.range, view.alert);
  } else {
    addCentered(widget, (row) => {
      const image = row.addImage(ornament);
      image.imageSize = ornament.size;
      image.tintColor = COLORS.ornament;
    });
  }
  widget.addSpacer();
  if (view.then) addCentered(widget, (row) => addText(row, view.then, 12, COLORS.muted), THEN_HEIGHT);
  addDivider(widget);
  addChart(widget, view, geometry);
  widget.addSpacer(bottom);
  return widget;
}

// ---------- Квадратний віджет ----------
// Кільце є прозорим фоном стека, а тексти поверх нього справжні: так вони
// самі змінюють колір із темою. Кольори рисочок однакові в обох темах.

const RING_FIELD = 155; // розміри кільця задано для квадрата 155×155
const RING = { inner: 56, outer: 65, half: 2.6 };
const CORNER_HEIGHT = 17;

const ringSegments = (cells) => cells.map((state, slot) => ({ slot, angle: slot * 7.5, hex: COLORS[state] }));

// Точка на відстані radius від центру; 0° угорі, далі за годинниковою стрілкою.
function polar(angle, radius) {
  const turn = (angle * Math.PI) / 180;
  return [Math.sin(turn) * radius, -Math.cos(turn) * radius];
}

// Рисочка з округлими кутами, повернута на angle; grow розширює її на контур.
function ringTick(angle, grow = 0) {
  const inner = RING.inner - grow;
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

function ringImage(view, side) {
  const scale = side / RING_FIELD;
  const place = (points) => points.map(([x, y]) => [side / 2 + x * scale, side / 2 + y * scale]);
  return drawImage(side, side, (context) => {
    for (const { angle, hex } of ringSegments(view.rows[0].cells)) {
      const middle = angle + 3.75;
      // Сірий контур, щоб чорні рисочки було видно на темному тлі.
      if (hex === COLORS.off) fillShape(context, place(ringTick(middle, 0.4)), "77777C");
      fillShape(context, place(ringTick(middle)), hex);
    }
    const now = view.minute / 4;
    fillShape(context, place([polar(now, 54.5), polar(now + 4.5, 48), polar(now - 4.5, 48)]), view.status.color);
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

function addCanvas(widget) {
  const canvas = widget.addStack();
  canvas.layoutVertically();
  canvas.setPadding(8, 11, 8, 11);
  return canvas;
}

function smallWidget(queue, view) {
  const widget = newWidget(queue);
  const canvas = addCanvas(widget);
  canvas.backgroundImage = ringImage(view, widgetSize().height); // сторона дорівнює висоті середнього
  addCorners(canvas, (row) => {
    row.addImage(ledImage(view.status.color)).imageSize = new Size(13, 13);
  }, (row) => addText(row, queue, 12, COLORS.muted, "bold"));
  canvas.addSpacer();

  const center = canvas.addStack();
  center.layoutVertically();
  const line = (height, fill) => addCentered(center, fill, height);
  line(16, (row) => addSymbol(row, view.status.icon, 15, COLORS.main));
  line(15, (row) => addText(row, view.status.text, 12, COLORS.main, "bold"));
  if (view.nextChange) {
    line(30, (row) => addTime(row, view.nextChange, 27, view.alert));
    if (view.timeLeft) line(13, (row) => addText(row, `${view.running ? "ще" : "через"} ${view.timeLeft}`, 10.5, COLORS.muted));
    if (view.tomorrow) line(11, (row) => addText(row, "завтра", 9, COLORS.muted, "bold"));
  } else {
    center.addSpacer(5);
    for (const text of ["до кінця дня", "без відключень"]) line(13, (row) => addText(row, text, 10.5, COLORS.muted));
  }

  canvas.addSpacer();
  addCorners(canvas, alertCorner(view.alert), (row) => addText(row, view.checkedAt, 9, COLORS.muted));
  return widget;
}

function smallMessage(queue, title, details, footer, alert) {
  const widget = newWidget(queue);
  const canvas = addCanvas(widget);
  addCorners(canvas, null, queue && ((row) => addText(row, queue, 12, COLORS.muted, "bold")));
  canvas.addSpacer();
  const line = (text, size, ink, weight, lines) => addCentered(canvas, (row) => {
    const item = addText(row, text, size, ink, weight);
    item.lineLimit = lines; // 0 = скільки потрібно
    item.centerAlignText();
  });
  // Нерозривний пробіл не дає номеру черги перейти на окремий рядок.
  line(title.replace(" віджета, напр. ", ", напр.\u00a0"), 14, COLORS.main, "bold", 0);
  canvas.addSpacer(4);
  line(footer || details, 10, COLORS.muted, "regular", 2);
  canvas.addSpacer();
  addCorners(canvas, alertCorner(alert), null);
  return widget;
}

// ---------- Екран блокування ----------
// Обидва віджети малюються одним зображенням заввишки 72 умовні пункти.
// Система знебарвлює вміст, тому стани відрізняються формою, висотою рисочок
// та непрозорими відтінками сірого.

const LOCK_HEIGHT = 72;
const INK = "FFFFFF";
const DIM = "BEBEBE";
const TICKS = { on: { height: 6, hex: DIM }, off: { height: 10, hex: INK }, possible: { height: 10, hex: DIM } };
const TICK_AREA = 10;
const LOCK_SIDE = 4; // поля прямокутного віджета
const LOCK_TEXT = 22; // текст праворуч від значка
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
function lockCanvas(queue, width, height, draw) {
  const scale = height / LOCK_HEIGHT;
  const widget = new ListWidget();
  widget.setPadding(0, 0, 0, 0);
  widget.url = scriptUrl(queue, widgetKind());
  const image = drawImage(width, height, (context) => draw({
    width: width / scale,
    unit: 1 / scale,
    fill: (points, hex = INK) => fillShape(context, points.map(([x, y]) => [x * scale, y * scale]), hex),
    write: (text, y, size, weight = "bold", align = "Center", x = 0) => {
      const line = size * scale * 1.2;
      const left = align === "Left" ? x * scale : 0;
      context.setFont(Font[`${weight}SystemFont`](size * scale));
      context.setTextColor(color(INK));
      context[`setTextAligned${align}`]();
      const right = align === "Right" ? LOCK_SIDE * scale : 0;
      context.drawTextInRect(text, new Rect(left, y * scale - line / 2, width - left - right, line + 2));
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
const statusReach = (status, size) => ({ "bolt.fill": 7, "bolt.slash.fill": 9 }[status.icon] || 5) * size;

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

function rectangularWidget(queue, view) {
  const { lockWidth, lockHeight } = widgetSize();
  return lockCanvas(queue, lockWidth, lockHeight, (canvas) => {
    const { write, width } = canvas;
    drawBar(canvas, view, LOCK_SIDE, 57, width - 2 * LOCK_SIDE);
    const status = (y, size) => drawStatus(canvas, view.status, LOCK_SIDE + statusReach(view.status, size), y, size);
    const range = view.range && `${view.range.from} – ${view.range.to}`;
    if (view.alert) {
      drawThreat(canvas, view.alert.level, LOCK_SIDE + threatReach(view.alert.level, 0.95), 13, 0.95);
      write(view.alert.title, 13, 12, "bold", "Left", LOCK_TEXT);
      status(35, 0.75);
      write(range || "Без відключень", 35, range ? 15 : 13, "bold", "Left", LOCK_TEXT);
      return;
    }
    status(13, 0.8);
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

function circularWidget(queue, view) {
  const { circle } = widgetSize();
  return lockCanvas(queue, circle, circle, (canvas) => {
    const center = LOCK_HEIGHT / 2;
    const length = SLOTS * canvas.unit; // рисочка з проміжком = 1 пункт, тобто 3 пікселі
    drawBar(canvas, view, center - length / 2, 49, length);
    const label = view.soon ? "зараз" : view.nextChange;
    const y = label ? 13.5 : 25;
    if (view.alert) {
      drawStatus(canvas, view.status, center - 9.5, y, 0.8);
      drawThreat(canvas, view.alert.level, center + 9.5, y, 0.95);
    } else {
      drawStatus(canvas, view.status, center, y, label ? 0.85 : 1.4);
    }
    if (label) canvas.write(label, 34, view.soon ? 14 : 17);
  });
}

function lockMessage(queue, title, alert) {
  const { circle, lockWidth, lockHeight } = widgetSize();
  const failed = title.startsWith("Помилка");
  if (widgetKind() === "circular") {
    return lockCanvas(queue, circle, circle, (canvas) => {
      if (alert) {
        drawThreat(canvas, alert.level, LOCK_HEIGHT / 2, 22, 1.3);
        canvas.write("—:—", 46, 15);
        return;
      }
      const lines = failed ? ["помилка"] : queue ? ["немає", "даних"] : ["черга", "?"];
      lines.forEach((line, i) => canvas.write(line, 36 + (i - (lines.length - 1) / 2) * 16, 13));
    });
  }
  return lockCanvas(queue, lockWidth, lockHeight, (canvas) => {
    const text = failed ? "Помилка" : queue ? "Немає даних" : "Вкажіть чергу";
    if (alert) drawThreat(canvas, alert.level, LOCK_SIDE + threatReach(alert.level, 0.95), 26, 0.95);
    if (alert) canvas.write(alert.title, 26, 12, "bold", "Left", LOCK_TEXT);
    else canvas.write(text, 26, 14, "bold", "Left", LOCK_SIDE);
    const second = alert ? text : queue || failed ? "Торкніться, щоб оновити" : "Parameter, напр. 4.2";
    canvas.write(second, 46, 11, "medium", "Left", alert ? LOCK_TEXT : LOCK_SIDE);
  });
}

function messageWidget(queue, now, title, details, footer, alert = null) {
  const kind = widgetKind();
  if (kind === "circular" || kind === "rectangular") return lockMessage(queue, title, alert);
  if (kind === "small") return smallMessage(queue, title, details, footer, alert);
  const widget = newWidget(queue);
  const { date } = kyivParts(now);
  addHeader(widget, headerSide(alert), (column) => {
    const first = addRow(column, 17);
    if (alert) addAnnounced(first, alert);
    addSideRow(column, false, (row) => { if (alert && alert.checked) addText(row, alert.checked, 10, COLORS.headerSecond); });
  }, headerCenter(queue, alert), (column) => {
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

async function createWidget(now) {
  const settings = readSettings();
  const { queue } = settings;
  const message = (title, footer, alert) => {
    const widget = messageWidget(queue, now, title, RETRY_TEXT, footer, alertView(alert));
    widget.refreshAfterDate = nextRefresh(null, now, alert);
    return widget;
  };
  if (!queue) return message("Вкажіть чергу в Parameter віджета, напр. 4.2", null);

  let [{ state, events }, alert] = await Promise.all([loadSchedule(queue, now), loadAlert(settings, now)]);
  // Поки надходив графік, інший віджет міг уже отримати відповідь про тривогу.
  if (alert.pending) alert = await loadAlert(settings, now);
  if (!state) return message("Не вдалося отримати дані", "Успішного оновлення ще не було", alert);
  if (state.today.date !== kyivParts(now).date) {
    const shown = state.today.date.split("-").reverse().join(".");
    return message("Немає графіка на сьогодні", `Останні дані: ${shown}`, alert);
  }
  await notifyAll(queue, state, events, now);
  const view = buildView(state, now, alert);
  const layouts = { medium: scheduleWidget, small: smallWidget, circular: circularWidget, rectangular: rectangularWidget };
  const widget = layouts[widgetKind()](queue, view);
  widget.refreshAfterDate = nextRefresh(state, now, alert);
  return widget;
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

function errorWidget(error, now) {
  const widget = messageWidget(null, now, "Помилка віджета", String(error.message || error), RETRY_TEXT);
  widget.refreshAfterDate = new Date(now + 5 * MINUTE);
  return widget;
}

async function main() {
  const now = Date.now();
  let widget;
  try {
    widget = widgetKind() ? await createWidget(now) : unsupportedWidget();
  } catch (error) {
    console.error(`Помилка віджета: ${error.message}`);
    widget = errorWidget(error, now);
  }
  if (config.runsInWidget) Script.setWidget(widget);
  else if (widgetKind() === "small") await widget.presentSmall();
  else if (widgetKind() === "circular") await widget.presentAccessoryCircular();
  else if (widgetKind() === "rectangular") await widget.presentAccessoryRectangular();
  else await widget.presentMedium();
  Script.complete();
}

if (TEST) {
  Object.assign(TEST, {
    main, kyivParts, kyivMoment, shiftDate, clock, hoursText, countdownText,
    readSettings, scriptUrl, widgetKind, ringSegments, themeColor, widgetSize, readJson, writeJson,
    parseSchedule, periodsOf, offMinutes, validState, loadSchedule, buildView, placeLabels, ornamentImage, loadAlert,
  });
} else {
  await main();
}
