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
  return { date: `${part.year}-${part.month}-${part.day}`, minute: Number(part.hour) * 60 + Number(part.minute) };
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

function scriptUrl(queue) {
  const url = URLScheme.forRunningScript();
  return queue ? `${url}${url.includes("?") ? "&" : "?"}queue=${encodeURIComponent(queue)}` : url;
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

// Середній віджет у пунктах за розміром екрана (specs/.../research.md, R9).
const WIDGET_SIZES = [
  [375, 812, 329, 155], [390, 844, 338, 158], [393, 852, 338, 158], [402, 874, 344, 162],
  [414, 896, 360, 169], [428, 926, 364, 170], [430, 932, 364, 170], [440, 956, 364, 170],
];

function widgetSize() {
  const screen = Device.screenSize();
  const width = Math.min(screen.width, screen.height);
  const nearest = WIDGET_SIZES.reduce((best, item) =>
    (Math.abs(item[0] - width) < Math.abs(best[0] - width) ? item : best));
  return { width: nearest[2], height: nearest[3] };
}

// ============================================================
// 4. ЗАПУСК
// ============================================================

async function main() {
}

if (TEST) {
  Object.assign(TEST, {
    main, kyivParts, kyivMoment, shiftDate, clock, hoursText, countdownText,
    readSettings, scriptUrl, themeColor, widgetSize, readJson, writeJson,
  });
} else {
  await main();
}
