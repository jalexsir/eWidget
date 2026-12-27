"use strict";
// Середній віджет не має змінюватися через інші розміри (FR-004).
// Якщо його вигляд змінено навмисно: UPDATE_SNAPSHOT=1 node --test tests/medium-unchanged.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { runWidget, isVersion, at } = require("./helpers/load-widget");
const states = require("../tools/preview-states")({ at, data: require("./fixtures/schedule") });

const file = path.join(__dirname, "fixtures", "medium-snapshot.json");
const update = Boolean(process.env.UPDATE_SNAPSHOT);
const saved = update ? {} : JSON.parse(fs.readFileSync(file, "utf8"));

// Замість зображення зберігається його розмір і відбиток.
// Номер версії росте з кожною зміною, тому до зліпка не входить.
const plain = (widget) => JSON.parse(JSON.stringify(widget, (key, value) => (value && typeof value.svg === "string"
  ? `${value.size.width}x${value.size.height} ${createHash("sha1").update(value.svg).digest("hex").slice(0, 12)}`
  : key === "children" ? value.filter((child) => !isVersion(child.text)) : value)));

for (const [name, build] of states) {
  test(`середній віджет без змін: ${name}`, async () => {
    for (const [width, height] of [[375, 812], [440, 956]]) {
      const { widget } = await build((options) => runWidget({ parameter: "4.2", screen: { width, height }, ...options }));
      const key = `${name} ${width}`;
      if (update) saved[key] = plain(widget);
      else assert.deepEqual(plain(widget), saved[key]);
    }
  });
}

if (update) test.after(() => fs.writeFileSync(file, `${JSON.stringify(saved)}\n`));
