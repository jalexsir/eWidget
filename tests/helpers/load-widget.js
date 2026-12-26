"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createScriptable, textsOf } = require("./scriptable-mock");

const file = path.join(__dirname, "..", "..", "eWidget.js");

// Виконує модуль із підставними API. build() викликає сам тест.
async function loadWidget(options = {}) {
  const env = createScriptable(options);
  const api = { overrides: options.config ?? {} };
  const globals = { ...env.globals, __EWIDGET_TEST__: api };
  new Function(...Object.keys(globals), fs.readFileSync(file, "utf8"))(...Object.values(globals));
  return { api, env };
}

// Номер версії росте з кожною зміною, тому тексти повертаються без нього; його перевіряє version.test.js.
const withoutVersion = (texts) => texts.map((text) => text.replace(/ \(v\d+\.\d\d\)$/, "")).filter((text) => !/^v\d+\.\d\d$/.test(text));

async function runWidget(options = {}) {
  const loaded = await loadWidget(options);
  const { widget, present } = await loaded.api.build();
  // Те саме робить loader.js.
  if (loaded.env.globals.config.runsInWidget) loaded.env.globals.Script.setWidget(widget);
  else await widget[present]();
  const texts = withoutVersion(textsOf(widget));
  return { ...loaded, widget, texts, text: texts.join(" | ") };
}

// Київський час 25.12.2026 (UTC+2).
const at = (clock, date = "2026-12-25") => Date.parse(`${date}T${clock}:00+02:00`);

module.exports = { loadWidget, runWidget, withoutVersion, at };
