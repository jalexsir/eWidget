"use strict";
// На iPhone гнучкий відступ займає щонайменше 8 пунктів. Якщо рядок не вміщається,
// iOS зсуває весь віджет убік і обрізає шапку, тому рахуємо найменші розміри.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const states = require("../tools/preview-states")({ at, data: require("./fixtures/schedule") });

const MIN_SPACER = 8;

function minSize(node, axis, parentAxis) {
  const side = axis === "row" ? "width" : "height";
  if (node.type === "spacer") return axis === parentAxis ? node.length ?? MIN_SPACER : 0;
  if (node.type === "text") return axis === "row" ? 0 : node.font.size * 1.193;
  if (node.type === "image") return (node.imageSize || node.image.size)[side];
  const [top, left, bottom, right] = node.padding;
  const sizes = node.children.map((child) => minSize(child, axis, node.direction));
  const content = (node.direction === axis ? sizes.reduce((a, b) => a + b, 0) : Math.max(0, ...sizes))
    + (axis === "row" ? left + right : top + bottom);
  const fixed = node.size?.[side];
  if (fixed && axis === "row") assert.ok(content <= fixed + 0.01, `вміст ${content} ширший за стек ${fixed}`);
  return fixed || content;
}

const screens = [[375, 812, 329, 155], [390, 844, 338, 158], [402, 874, 344, 162], [440, 956, 364, 170]];

for (const [name, build] of states) {
  test(`вміщається без зсуву: ${name}`, async () => {
    for (const [width, height, w, h] of screens) {
      const { widget } = await build((options) => runWidget({ parameter: "4.2", screen: { width, height }, ...options }));
      assert.ok(minSize(widget, "row") <= w, `ширина ${minSize(widget, "row")} > ${w}`);
      assert.ok(minSize(widget, "column") <= h, `висота ${minSize(widget, "column")} > ${h}`);
    }
  });
}

const at1010 = (parameter, body, config = {}) => runWidget({ now: at("10:10"), parameter, respond: () => ({ body }), config });

test("діод стоїть точно під значком стану", async () => {
  const data = require("./fixtures/schedule");
  for (const body of [data.empty, data.typical, data.today("10:00-12:00/2")]) {
    const { widget } = await at1010("4.2", body);
    const [top, bottom] = widget.children[0].children[2].children;
    const place = ({ children: [indent, image] }) => [indent.length, image.imageSize.width];
    assert.deepEqual(place(top), place(bottom));
  }
});

test("шапка має однакові поля та бокові колонки", async () => {
  for (const level of [null, "red"]) {
    const { widget } = await at1010("4.2", [], { ALERT_PREVIEW: level });
    const [header] = widget.children;
    const [, left, , right] = header.padding;
    assert.ok(left >= 14 && left === right);
    assert.equal(header.children[0].size.width, header.children[2].size.width);
  }
});

test("цифри шкали мають відступ від нижнього краю", async () => {
  const data = require("./fixtures/schedule");
  for (const body of [data.empty, data.typical, data.twoDays(["09:00-11:30"], ["03:00-06:30"])]) {
    const { widget } = await at1010("4.2", body);
    assert.ok(widget.children.at(-1).length >= 6);
  }
});

test("заголовок опущено до орнаменту, а орнамент лишився на місці", async () => {
  const { widget } = await at1010("4.2", []);
  const [header, drop, headline, gap] = widget.children;
  assert.equal(drop.length, 5);
  assert.equal(header.size.height + drop.length + headline.size.height + gap.length, 72.25); // як до змін на 338×158
});

const compact = require("../tools/preview-states").small({ at, data: require("./fixtures/schedule") });

for (const [name, build] of compact) {
  test(`квадратний вміщається: ${name}`, async () => {
    for (const [width, height, , h] of screens) {
      const { widget } = await build((options) => runWidget({ parameter: "4.2", family: "small", screen: { width, height }, ...options }));
      assert.ok(minSize(widget, "row") <= h, `ширина ${minSize(widget, "row")} > ${h}`);
      assert.ok(minSize(widget, "column") <= h, `висота ${minSize(widget, "column")} > ${h}`);
      const [, left, , right] = widget.children[0].padding;
      assert.ok(left >= 12 && left === right);
    }
  });
}

test("квадратний: діод під значком стану", async () => {
  const { widget } = await runWidget({ now: at("10:10"), parameter: "4.2", family: "small", respond: () => ({ body: [] }) });
  const [top, bottom] = widget.children[0].children[0].children;
  assert.equal(top.children[0].type, "image");
  assert.equal(top.children[0].imageSize.width, bottom.children[0].imageSize.width);
});
