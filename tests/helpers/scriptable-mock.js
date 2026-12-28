"use strict";
// Підставні API Scriptable: записують усе, що робить скрипт, без iPhone і мережі.

class Color {
  constructor(hex, alpha = 1) {
    this.hex = String(hex).replace("#", "").toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(this.hex)) throw new Error(`Bad color: ${hex}`);
    this.alpha = alpha;
  }
  static dynamic(light, dark) {
    const color = Object.create(Color.prototype);
    color.light = light;
    color.dark = dark;
    return color;
  }
}

class Point { constructor(x, y) { this.x = x; this.y = y; } }
class Size { constructor(width, height) { this.width = width; this.height = height; } }
class Rect {
  constructor(x, y, width, height) {
    if (![x, y, width, height].every(Number.isFinite)) throw new Error("Bad rect");
    Object.assign(this, { x, y, width, height });
  }
}

const n = (value) => Math.round(value * 100) / 100;

class Path {
  constructor() { this.d = ""; this.points = []; }
  move(p) { this.points.push(p); this.d += `M${n(p.x)} ${n(p.y)}`; }
  addLine(p) { this.points.push(p); this.d += `L${n(p.x)} ${n(p.y)}`; }
  addCurve(p, a, b) { this.d += `C${n(a.x)} ${n(a.y)} ${n(b.x)} ${n(b.y)} ${n(p.x)} ${n(p.y)}`; }
  addQuadCurve(p, c) { this.d += `Q${n(c.x)} ${n(c.y)} ${n(p.x)} ${n(p.y)}`; }
  addRect(r) { this.d += `M${n(r.x)} ${n(r.y)}h${n(r.width)}v${n(r.height)}h${n(-r.width)}Z`; }
  addRoundedRect(r, cw, ch) {
    const w = n(r.width - 2 * cw), h = n(r.height - 2 * ch), a = `a${n(cw)} ${n(ch)} 0 0 1`;
    this.d += `M${n(r.x + cw)} ${n(r.y)}h${w}${a} ${n(cw)} ${n(ch)}v${h}${a} ${n(-cw)} ${n(ch)}h${-w}${a} ${n(-cw)} ${n(-ch)}v${-h}${a} ${n(cw)} ${n(-ch)}Z`;
  }
  closeSubpath() { this.d += "Z"; }
}

const fontWeights = { system: 400, regularSystem: 400, mediumSystem: 500, semiboldSystem: 600, boldSystem: 700, heavySystem: 800 };
const Font = {};
for (const [name, weight] of Object.entries(fontWeights)) Font[`${name}Font`] = (size) => ({ size, weight });

class LinearGradient {}

const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");

class DrawContext {
  constructor() {
    this.size = new Size(200, 200);
    this.opaque = true;
    this.respectScreenScale = false;
    this.commands = [];
    this.texts = [];
    this.shapes = [];
    this.align = "start";
  }
  paint(color) {
    if (color.light) throw new Error("Dynamic colors are not supported in DrawContext");
    return color;
  }
  setFillColor(color) { this.fillColor = this.paint(color); }
  setStrokeColor(color) { this.strokeColor = this.paint(color); }
  setTextColor(color) { this.textColor = this.paint(color); }
  setLineWidth(width) { this.lineWidth = width; }
  setFont(font) { this.font = font; }
  setTextAlignedLeft() { this.align = "start"; }
  setTextAlignedCenter() { this.align = "middle"; }
  setTextAlignedRight() { this.align = "end"; }
  fillStyle() { return `fill="#${this.fillColor.hex}" fill-opacity="${this.fillColor.alpha}"`; }
  strokeStyle() { return `fill="none" stroke="#${this.strokeColor.hex}" stroke-opacity="${this.strokeColor.alpha}" stroke-width="${this.lineWidth}"`; }
  fillRect(r) { this.commands.push(`<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.width)}" height="${n(r.height)}" ${this.fillStyle()}/>`); }
  ellipse(r, style) { this.commands.push(`<ellipse cx="${n(r.x + r.width / 2)}" cy="${n(r.y + r.height / 2)}" rx="${n(r.width / 2)}" ry="${n(r.height / 2)}" ${style}/>`); }
  fillEllipse(r) { this.ellipse(r, this.fillStyle()); }
  strokeEllipse(r) { this.ellipse(r, this.strokeStyle()); }
  addPath(path) { this.path = path; }
  fillPath() { this.shapes.push({ points: this.path.points, hex: this.fillColor.hex, alpha: this.fillColor.alpha }); this.commands.push(`<path d="${this.path.d}" ${this.fillStyle()}/>`); }
  strokePath() { this.commands.push(`<path d="${this.path.d}" ${this.strokeStyle()}/>`); }
  drawTextInRect(text, r) {
    const x = { start: r.x, middle: r.x + r.width / 2, end: r.x + r.width }[this.align];
    this.texts.push({ text, x: r.x, y: r.y, width: r.width, align: this.align, size: this.font.size, weight: this.font.weight });
    this.commands.push(`<text x="${n(x)}" y="${n(r.y + this.font.size * 0.95)}" font-size="${this.font.size}" font-weight="${this.font.weight}" text-anchor="${this.align}" fill="#${this.textColor.hex}" fill-opacity="${this.textColor.alpha}">${escape(text)}</text>`);
  }
  getImage() { return { size: this.size, svg: this.commands.join(""), texts: this.texts, shapes: this.shapes, count: this.commands.length }; }
}

class Stack {
  constructor() { this.type = "stack"; this.children = []; this.direction = "row"; this.align = "start"; this.padding = [0, 0, 0, 0]; }
  add(child) { this.children.push(child); return child; }
  addText(text) {
    if (typeof text !== "string") throw new Error("addText expects a string");
    return this.add({ type: "text", text, textOpacity: 1, lineLimit: 0, minimumScaleFactor: 1, centerAlignText() { this.centered = true; } });
  }
  addImage(image) {
    if (!image) throw new Error("addImage expects an image");
    return this.add({ type: "image", image, centerAlignImage() { this.centered = true; } });
  }
  addSpacer(length) { return this.add({ type: "spacer", length: length ?? null }); }
  addStack() { return this.add(new Stack()); }
  setPadding(...padding) { this.padding = padding; }
  layoutHorizontally() { this.direction = "row"; }
  layoutVertically() { this.direction = "column"; }
  topAlignContent() { this.align = "start"; }
  centerAlignContent() { this.align = "center"; }
  bottomAlignContent() { this.align = "end"; }
}

const symbols = {
  "bolt.fill": '<path d="M9 1 3 9h4l-2 6 7-9H8z"/>',
  "bolt.slash.fill": '<path d="M9 1 3 9h4l-2 6 7-9H8z"/><path d="M2 2 14 14" stroke="#000" stroke-width="1.6"/>',
  "arrow.clockwise": '<path d="M13 8a5 5 0 1 1-2-4" fill="none" stroke="#000" stroke-width="1.7"/><path d="M8 4h5V-1z"/>',
  "questionmark": '<text x="8" y="13" font-size="15" font-weight="700" text-anchor="middle">?</text>',
  "questionmark.circle": '<circle cx="8" cy="8" r="7" fill="none" stroke="#000" stroke-width="1.3"/><text x="8" y="11.8" font-size="10.5" font-weight="700" text-anchor="middle">?</text>',
};

function createScriptable(options = {}) {
  const env = {
    now: options.now ?? Date.parse("2026-12-25T08:10:00Z"),
    requests: [], logs: [], scheduled: [], removed: [], widget: null, presented: null, completed: false,
    imports: [], changes: 0, killed: false,
    files: options.files ?? new Map(), keychain: options.keychain ?? new Map(),
  };
  // Заплановані сповіщення можуть бути спільними для кількох віджетів.
  const phone = options.phone ?? { pending: options.pending ?? [] };
  Object.defineProperty(env, "pending", { get: () => phone.pending, set: (value) => { phone.pending = value; } });

  class ListWidget extends Stack {
    constructor() { super(); this.type = "widget"; this.direction = "column"; }
    async presentMedium() { this.present("medium"); }
    async presentSmall() { this.present("small"); }
    async presentAccessoryCircular() { this.present("circular"); }
    async presentAccessoryRectangular() { this.present("rectangular"); }
    present(size) { env.presented = this; env.presentedSize = size; }
  }

  class Request {
    constructor(url) { this.url = url; this.headers = {}; this.timeoutInterval = 60; }
    async loadString() {
      env.requests.push({ url: this.url, headers: this.headers, timeout: this.timeoutInterval });
      env.log?.push?.(this.url);
      const answer = await (options.respond ? options.respond(this.url, env) : { error: "offline" });
      if (answer.error) throw new Error(answer.error);
      this.response = { statusCode: answer.status ?? 200, headers: answer.headers ?? {} };
      return typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body);
    }
  }

  // Теки зберігаються разом із файлами, щоб бути спільними для кількох запусків.
  const folders = env.files.folders ??= new Set(["/documents"]);
  const parent = (path) => path.slice(0, path.lastIndexOf("/"));
  const fails = (rule, path) => (typeof rule === "function" ? rule(path) : Boolean(rule));
  // killAfter: після стількох змін на диску запуск обривається, і далі нічого не змінюється.
  const change = (path, work) => {
    if (env.killed) throw new Error("killed");
    if (fails(options.failWrites, path)) throw new Error("disk full");
    if (!folders.has(parent(path))) throw new Error(`No such folder: ${parent(path)}`);
    work();
    env.changes += 1;
    if (env.changes === options.killAfter) {
      env.killed = true;
      throw new Error("killed");
    }
  };
  const local = {
    documentsDirectory: () => "/documents",
    joinPath: (a, b) => `${a}/${b}`,
    fileExists: (path) => env.files.has(path) || folders.has(path),
    readString: (path) => {
      if (fails(options.failReads, path)) throw new Error("cannot read");
      if (!env.files.has(path)) throw new Error(`No such file: ${path}`);
      return env.files.get(path);
    },
    writeString: (path, text) => change(path, () => env.files.set(path, String(text))),
    createDirectory: (path) => change(path, () => folders.add(path)),
    listContents: (path) => {
      if (!folders.has(path)) throw new Error(`No such folder: ${path}`);
      return [...env.files.keys(), ...folders].filter((item) => parent(item) === path).map((item) => item.slice(path.length + 1));
    },
    remove: (path) => change(path, () => {
      if (!env.files.has(path) && !folders.has(path)) throw new Error(`No such file: ${path}`);
      for (const store of [env.files, folders]) {
        for (const item of [...store.keys()]) if (item === path || item.startsWith(`${path}/`)) store.delete(item);
      }
    }),
  };

  // Модуль бачить ті самі глобальні об'єкти, що й скрипт, але має власний module.
  const imported = new Map();
  const importModule = (path) => {
    if (env.killed) throw new Error("killed");
    if (!imported.has(path)) {
      const module = { exports: {} };
      const names = { ...env.globals, module };
      env.imports.push(path);
      new Function(...Object.keys(names), local.readString(path))(...Object.values(names));
      imported.set(path, module);
    }
    return imported.get(path).exports;
  };

  class Notification {
    constructor() { this.nextTriggerDate = null; this.sound = null; }
    setTriggerDate(date) { this.nextTriggerDate = date; }
    async schedule() {
      if (env.killed) throw new Error("killed");
      if (options.denyNotifications) throw new Error("Notifications are not allowed");
      env.scheduled.push(this);
      env.pending = env.pending.filter((item) => item.identifier !== this.identifier);
      if (this.nextTriggerDate) env.pending.push(this);
    }
    static async allPending() { return [...env.pending]; }
    static async removePending(ids) {
      env.removed.push(...ids);
      env.pending = env.pending.filter((item) => !ids.includes(item.identifier));
    }
    static async removeAllPending() { throw new Error("Would remove notifications of other scripts"); }
  }

  class FixedDate extends Date {
    constructor(...values) { if (values.length) super(...values); else super(env.now); }
    static now() { return env.now; }
  }

  const math = Object.create(Math);
  math.random = options.random ?? (() => 0.35);
  const write = (level) => (...parts) => env.logs.push(`${level}: ${parts.join(" ")}`);
  const screen = options.screen ?? new Size(390, 844);

  env.globals = {
    Color, Point, Size, Rect, Path, Font, LinearGradient, DrawContext, ListWidget, Request, Notification,
    Date: FixedDate, Math: math, Intl: options.intl ?? Intl,
    console: { log: write("log"), warn: write("warn"), error: write("error") },
    FileManager: { local: () => local },
    module: { exports: {} },
    importModule,
    Keychain: {
      contains: (key) => env.keychain.has(key),
      get: (key) => { if (!env.keychain.has(key)) throw new Error("No such key"); return env.keychain.get(key); },
      set: (key, value) => env.keychain.set(key, value),
      remove: (key) => env.keychain.delete(key),
    },
    Device: {
      screenSize: () => screen,
      isUsingDarkAppearance: () => { throw new Error("Not supported in widgets"); },
    },
    SFSymbol: { named: (name) => {
      if (!symbols[name]) throw new Error(`Unknown symbol: ${name}`);
      return { applyFont() {}, image: { size: new Size(16, 16), svg: symbols[name], symbol: name, texts: [] } };
    } },
    Script: { name: () => "eWidget", setWidget: (widget) => { env.widget = widget; }, complete: () => { env.completed = true; } },
    URLScheme: { forRunningScript: () => "scriptable:///run/eWidget" },
    args: { widgetParameter: options.parameter ?? null, queryParameters: options.query ?? {} },
    config: {
      runsInWidget: options.inWidget ?? true,
      widgetFamily: (options.inWidget ?? true) ? options.family ?? "medium" : null,
      runsInAccessoryWidget: (options.family ?? "").startsWith("accessory"),
    },
  };
  return env;
}

// Усі видимі тексти віджета, зокрема намальовані на зображеннях.
function textsOf(node) {
  if (!node) return [];
  const own = node.type === "text" && node.textOpacity > 0.01 ? [node.text] : [];
  const drawn = [node.image, node.backgroundImage].flatMap((image) => image?.texts?.map((item) => item.text) ?? []);
  return [...own, ...drawn, ...(node.children ?? []).flatMap(textsOf)];
}

module.exports = { createScriptable, textsOf, Color, Size };
