"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createScriptable, textsOf } = require("./scriptable-mock");

const file = path.join(__dirname, "..", "..", "Svitlo.if.widget.js");
const AsyncFunction = (async () => {}).constructor;

// Виконує скрипт із підставними API. main() запускає сам тест.
async function loadWidget(options = {}) {
  const env = createScriptable(options);
  const api = { overrides: options.config ?? {} };
  const globals = { ...env.globals, __EWIDGET_TEST__: api };
  await new AsyncFunction(...Object.keys(globals), fs.readFileSync(file, "utf8"))(...Object.values(globals));
  return { api, env };
}

async function runWidget(options = {}) {
  const loaded = await loadWidget(options);
  await loaded.api.main();
  const widget = loaded.env.widget ?? loaded.env.presented;
  return { ...loaded, widget, texts: textsOf(widget), text: textsOf(widget).join(" | ") };
}

// Київський час 25.12.2026 (UTC+2).
const at = (clock, date = "2026-12-25") => Date.parse(`${date}T${clock}:00+02:00`);

module.exports = { loadWidget, runWidget, at };
