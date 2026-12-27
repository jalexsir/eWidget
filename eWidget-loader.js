// eWidget-loader: завантажувач віджета eWidget (відключення світла й повітряні
// тривоги, Івано-Франківськ і Київ). Це єдиний файл, який вставляють на телефон.
//
// Вставте весь цей файл у новий скрипт Scriptable один раз. Далі скрипт сам
// завантажує нові версії віджета з https://github.com/jalexsir/eWidget
//
// УВАГА: код віджета оновлюється без підтвердження. Він має доступ до вказаної
// адреси та ключа тривог. Якщо ви не довіряєте репозиторію, не встановлюйте скрипт.
//
// Раніше ви змінювали CONFIG у старому скрипті? Перенесіть свої значення в SETTINGS.
// Parameter віджета лишається таким самим:
//   4.2, 4.2;КЛЮЧ або 4.2 КЛЮЧ          черга, Івано-Франківськ
//   Хрещатик, 12 або Хрещатик, 12;КЛЮЧ  адреса, Київ

// Власні значення замість стандартних; усі назви є в CONFIG файлу eWidget.js.
const SETTINGS = {
  // THEME_COLOR: "34C759",  // колір оформлення
  // REMINDER_MINUTES: 15,   // за скільки хвилин нагадувати
  // REMINDERS: false,       // без нагадувань
};

const CHECK_MINUTES = 60;     // як часто віджет шукає нову версію
const UPDATE_NOTICES = false; // true: сповіщати, коли оновлення не вдалося (для розробника)
const BRANCH = "main";        // інша гілка потрібна лише для перевірки змін

// ============================================================
// Далі нічого змінювати не потрібно
// ============================================================

const API = 1; // версія угоди: specs/004-auto-update-loader/contracts/module-api.md
const REPOSITORY = "jalexsir/eWidget";
const HOME = `https://github.com/${REPOSITORY}`;
const MINUTE = 60000;
const APP_CHECK_MINUTES = 5;
const RETRY_MINUTES = 5;
const KEEP_FILES = 60 * MINUTE;

// ---------- Збережений стан ----------

const files = FileManager.local();
const folder = files.joinPath(files.documentsDirectory(),
  `ewidget-loader${BRANCH === "main" ? "" : `-${BRANCH.replace(/[^A-Za-z0-9-]/g, "-")}`}`);
const pathOf = (name) => files.joinPath(folder, name);
const STATE = "state.json";
const BACKUP = "state.backup.json";
const MODULE_FILE = /^module-(\d+)-[a-z0-9]+\.js$/;

function parseState(text) {
  const state = JSON.parse(text);
  const valid = state.version === 1 && Number.isFinite(state.checkedAt)
    && [state.active, state.previous].every((item) => !item || MODULE_FILE.test(item.file));
  if (!valid) throw new Error("невідомий формат");
  return state;
}

function readState() {
  let state = { version: 1, active: null, previous: null, rejected: null, trial: null, checkedAt: 0, seen: null, noticed: null };
  for (const name of [STATE, BACKUP]) {
    try {
      state = { ...state, ...parseState(files.readString(pathOf(name))) };
      break;
    } catch (error) {
      // Файлу ще немає або його пошкоджено: далі копія, потім порожній стан.
    }
  }
  const existing = [state.active, state.previous].filter((item) => item && files.fileExists(pathOf(item.file)));
  return { ...state, active: existing[0] || null, previous: existing[1] || null };
}

function writeFile(name, text) {
  if (!files.fileExists(folder)) files.createDirectory(folder, true);
  files.writeString(pathOf(name), text);
}

// Стан читається безпосередньо перед записом, бо поруч може працювати інший віджет.
// Копія записується першою: за будь-якого переривання один із файлів цілий.
function updateState(change) {
  const state = { ...readState(), ...change };
  try {
    for (const name of [BACKUP, STATE]) writeFile(name, JSON.stringify(state));
    return true;
  } catch (error) {
    console.error(`Стан оновлень не збережено: ${error.message}`);
    return false;
  }
}

function removeFile(name) {
  try {
    files.remove(pathOf(name));
  } catch (error) {
    // Файл уже видалив інший віджет.
  }
}

// Свіжі файли не чіпаємо: їх міг щойно завантажити інший віджет.
function removeOldFiles(now) {
  const { active, previous } = readState();
  const used = [active, previous].map((item) => item && item.file);
  for (const name of files.fileExists(folder) ? files.listContents(folder) : []) {
    const match = MODULE_FILE.exec(name);
    if (match && !used.includes(name) && Math.abs(now - Number(match[1])) > KEEP_FILES) removeFile(name);
  }
}

function readModule(version) {
  try {
    return version && files.readString(pathOf(version.file));
  } catch (error) {
    return null;
  }
}

// ---------- Журнал і сповіщення ----------

const nameOf = ({ version, revision }) => `v${version} (${revision.slice(0, 7)})`;

// Текст помилки створює завантажений код, тому параметр і ключ із нього вилучаються.
function reasonOf(error) {
  const secret = (name) => (Keychain.contains(name) ? Keychain.get(name) : "");
  const parameter = String(args.widgetParameter || "");
  const query = args.queryParameters || {};
  const values = [
    parameter, ...parameter.split(/[;|]/), ...parameter.split(/[;|\s]+/).filter((part) => part.length > 7), query.queue, query.address, SETTINGS.GROUP, SETTINGS.ALERTS_API_KEY,
    secret("ewidget.queue"), secret("ewidget.alertsKey"),
  ].map((value) => String(value || "").trim()).filter(Boolean);
  let text = String((error && error.message) || error);
  for (const value of [...values, ...values.map(encodeURIComponent)].sort((a, b) => b.length - a.length)) {
    text = text.split(value).join("…");
  }
  return text.replace(/\s+/g, " ").trim().slice(0, 200);
}

// Одне беззвучне сповіщення на версію. Позначка записується до надсилання.
async function notifyOnce(print, name, title, body, url) {
  if (readState().noticed === print || !updateState({ noticed: print })) return;
  try {
    const push = new Notification();
    push.identifier = `ewidget-loader-${name}`;
    push.threadIdentifier = "ewidget";
    push.title = title;
    push.body = body;
    push.openURL = url;
    push.sound = null;
    await push.schedule();
  } catch (error) {
    console.error(`Сповіщення не надіслано: ${reasonOf(error)}`);
  }
}

async function notifyFailed(print, version) {
  if (!UPDATE_NOTICES) return;
  const { active } = readState();
  await notifyOnce(print, "failed", `Оновлення v${version} не встановлено`,
    active ? `Працює v${active.version}` : "Робочої версії ще немає", HOME);
}

// ---------- GitHub ----------

async function download(url, timeout, headers = {}) {
  const request = new Request(url);
  request.headers = headers;
  request.timeoutInterval = timeout;
  const text = String(await request.loadString());
  const { statusCode } = request.response;
  if (statusCode !== 200) throw new Error(`код ${statusCode}`);
  return text;
}

async function latestRevision() {
  try {
    const refs = await download(`${HOME}/info/refs?service=git-upload-pack`, 4);
    const line = refs.split("\n").find((item) => item.endsWith(` refs/heads/${BRANCH}`));
    return /([0-9a-f]{40}) refs/.exec(line)[1];
  } catch (error) {
    const branch = BRANCH.split("/").map(encodeURIComponent).join("/");
    const text = await download(`https://api.github.com/repos/${REPOSITORY}/commits/${branch}`, 4, { Accept: "application/vnd.github.sha" });
    if (!/^[0-9a-f]{40}$/.test(text.trim())) throw new Error("невідома відповідь GitHub");
    return text.trim();
  }
}

async function downloadModule(revision) {
  const text = await download(`https://raw.githubusercontent.com/${REPOSITORY}/${revision}/eWidget.js`, 7);
  if (text.length < 1024 || text.length > 1048576) throw new Error("неприпустимий розмір");
  const header = /^\/\/ eWidget module api=(\d+) version=(\d+\.\d\d)(?=\s)/.exec(text);
  if (!header) throw new Error("це не модуль віджета");
  if (!text.trimEnd().endsWith("\n// eWidget module end")) throw new Error("файл неповний");
  return { text, revision, api: Number(header[1]), version: header[2] };
}

// Довжина й 53-бітний хеш.
function printOf(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}

// ---------- Модуль ----------

const modules = new Map(); // пробна й справжня побудова мають спільний екземпляр

async function buildModule(file, trial) {
  if (!modules.has(file)) modules.set(file, importModule(pathOf(file)));
  const module = modules.get(file);
  if (!module || typeof module.build !== "function") throw new Error("немає build");
  const built = await module.build({ settings: { ...SETTINGS }, trial });
  if (!built || !built.widget || typeof built.widget.addText !== "function") throw new Error("результат не є віджетом");
  if (!String(built.present).startsWith("present") || typeof built.widget[built.present] !== "function") {
    throw new Error("немає методу перегляду");
  }
  return built;
}

// ---------- Оновлення ----------

function needsCheck({ active, checkedAt }, now) {
  const interval = (config.runsInWidget ? CHECK_MINUTES : APP_CHECK_MINUTES) * MINUTE;
  return !active || now < checkedAt || now - checkedAt >= interval;
}

async function reject(candidate, print, error) {
  const { revision, version, api } = candidate;
  const reason = reasonOf(error);
  updateState({ rejected: { print, revision, version, reason }, trial: null, seen: revision });
  if (api === API) {
    console.warn(`Версію ${nameOf(candidate)} відхилено: ${reason}`);
    await notifyFailed(print, version);
  } else {
    console.warn(`Версія ${nameOf(candidate)} потребує нового завантажувача: замініть скрипт на eWidget-loader.js з репозиторію`);
    await notifyOnce(print, "outdated", "Потрібно оновити скрипт", "Нова версія віджета потребує заміни скрипта в Scriptable", `${HOME}#update-loader`);
  }
}

// Повертає щойно встановлену версію або null.
async function installUpdate(now, force) {
  const inApp = !config.runsInWidget;
  const revision = await latestRevision();
  const { active, rejected, seen } = readState();
  const wasRejected = rejected && rejected.revision === revision;
  const already = () => console.log(`Версію ${nameOf({ ...rejected, revision })} вже відхилено: ${rejected.reason}`);
  if (revision === seen && active && !force && !(inApp && wasRejected)) {
    if (wasRejected) already();
    else console.log("Оновлень немає");
    return null;
  }

  const candidate = await downloadModule(revision);
  const { text, version } = candidate;
  const print = printOf(text);
  const { active: current, trial } = readState();
  if (text === readModule(current)) {
    updateState({ trial: null, seen: revision });
    console.log("Оновлень немає");
    return null;
  }
  if (rejected && rejected.print === print && !inApp) {
    updateState({ rejected: { ...rejected, revision }, seen: revision });
    already();
    return null;
  }

  // Лічильник перерваних проб: iOS може зупинити віджет, який завис.
  const attempts = trial && trial.print === print ? trial.attempts : 0;
  const file = `module-${now}-${Math.random().toString(36).slice(2, 10) || "0"}.js`;
  try {
    if (candidate.api !== API) throw new Error("потрібен новий завантажувач");
    if (attempts >= 2 && !inApp) throw new Error("пробний запуск перервано двічі");
    new Function(text); // лише перевірка синтаксису
  } catch (error) {
    await reject(candidate, print, error);
    return null;
  }
  writeFile(file, text);
  updateState({ trial: { print, attempts: attempts + 1 } });
  try {
    await buildModule(file, true);
  } catch (error) {
    removeFile(file);
    await reject(candidate, print, error);
    return null;
  }

  const latest = readState();
  const installed = { file, revision, version };
  // Той самий текст міг щойно встановити інший віджет: тоді лишається його файл.
  const same = text === readModule(latest.active);
  updateState({ ...(same ? {} : { active: installed, previous: latest.active }), rejected: null, trial: null, seen: revision });
  console.log(`Оновлено: ${latest.active && !same ? `${nameOf(latest.active)} → ` : ""}${nameOf(installed)}`);
  return installed;
}

async function checkForUpdate(now, force = false) {
  updateState({ checkedAt: now });
  let installed = null;
  try {
    installed = await installUpdate(now, force);
  } catch (error) {
    console.warn(`Оновлення не перевірено: ${reasonOf(error)}`);
  }
  try {
    removeOldFiles(now);
  } catch (error) {
    console.warn(`Старі версії не видалено: ${reasonOf(error)}`);
  }
  return installed;
}

// ---------- Показ ----------

// installed показується, навіть якщо записати стан не вдалося.
async function buildSaved(installed) {
  const { active, previous } = readState();
  const versions = [installed, active, previous].filter((item, i, all) =>
    item && all.findIndex((other) => other && other.file === item.file) === i);
  let failure = null;
  for (const version of versions) {
    try {
      const built = await buildModule(version.file, false);
      if (failure) await rollBack(failure, version);
      console.log(`Працює версія ${nameOf(version)}`);
      return built;
    } catch (error) {
      if (!failure) failure = { version, error };
      else console.warn(`Версія ${nameOf(version)} не працює: ${reasonOf(error)}`);
    }
  }
  if (failure) console.error(`Версія ${nameOf(failure.version)} не працює: ${reasonOf(failure.error)}`);
  return null;
}

async function rollBack({ version, error }, working) {
  const reason = reasonOf(error);
  console.warn(`Версія ${nameOf(version)} не працює: ${reason}. Повернуто ${nameOf(working)}`);
  const text = readModule(version);
  const { active } = readState();
  if (!text || !active || active.file !== version.file) return; // інший віджет уже змінив версію
  const print = printOf(text);
  updateState({ active: working, previous: null, rejected: { print, revision: version.revision, version: version.version, reason } });
  await notifyFailed(print, version.version);
}

function fallbackWidget(hasVersion, now) {
  const [title, details, short] = hasVersion
    ? ["Віджет не запустився", `Спробуємо ще раз за ${RETRY_MINUTES} хвилин`, "Помилка віджета"]
    : ["Віджет ще не завантажено", "Під'єднайтеся до інтернету й запустіть скрипт у Scriptable", "Немає віджета"];
  const onLockScreen = config.runsInWidget && String(config.widgetFamily).startsWith("accessory");
  const widget = new ListWidget();
  const line = (text, font) => {
    const item = widget.addText(text);
    item.font = font;
    item.minimumScaleFactor = 0.6;
  };
  if (onLockScreen) {
    line(short, Font.mediumSystemFont(12));
  } else {
    line(title, Font.boldSystemFont(15));
    widget.addSpacer(5);
    line(details, Font.regularSystemFont(12));
  }
  widget.url = URLScheme.forRunningScript();
  widget.refreshAfterDate = new Date(now + RETRY_MINUTES * MINUTE);
  return { widget, present: "presentMedium" };
}

async function findWidget() {
  const now = Date.now();
  const due = needsCheck(readState(), now);
  let built = await buildSaved(due ? await checkForUpdate(now) : null);
  if (!built && !due) {
    const installed = await checkForUpdate(now, true);
    if (installed) built = await buildSaved(installed);
  }
  return built || fallbackWidget(Boolean(readState().active), now);
}

try {
  const { widget, present } = await findWidget();
  if (config.runsInWidget) Script.setWidget(widget);
  else await widget[present]();
} finally {
  Script.complete();
}
