"use strict";
// На iPhone гнучкий відступ займає щонайменше 8 пунктів. Якщо рядок не вміщається,
// iOS зсуває весь віджет убік і обрізає шапку, тому рахуємо найменші розміри.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const previewStates = require("../tools/preview-states");
const kyivStates = previewStates.kyiv({ at });
const states = [...previewStates({ at, data: require("./fixtures/schedule") }), ...kyivStates];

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

// iOS обрізає все, що виходить за стек сталої висоти: v1.07 зрізала низ літер заголовка.
test("заголовок над годинами не обрізано знизу", async () => {
  const LINE = 1.193;
  for (const [name, build] of states) {
    for (const [width, height] of screens) {
      const { widget } = await build((options) => runWidget({ parameter: "4.2", screen: { width, height }, ...options }));
      const headline = widget.children[2];
      if (!headline.size?.height) continue; // повідомлення без графіка
      const items = headline.children.filter((item) => item.type === "text");
      assert.ok(items.length, `${name}: текст лежить просто в рядку, без зсуву вниз`);
      for (const item of items) assert.ok(item.font.size * LINE <= headline.size.height, `${name}: ${item.text}`);
    }
  }
});

test("найдовший підпис із номером версії вміщається в шапку", async () => {
  const states = kyivStates.map(([, build]) => (screen) => build((options) => runWidget({ screen, ...options })));
  states.push((screen) => runWidget({ now: at("10:10"), parameter: "22.22", screen, respond: () => ({ body: [] }) }));
  let checked = 0;
  for (const [width, height, w] of screens) {
    for (const build of states) {
      const [header] = (await build({ width, height })).widget.children;
      const [left, center, right] = header.children;
      const [caption, version] = center.children[1].children.filter((item) => item.type === "text");
      if (!version) continue; // тривога або немає місця
      const room = w - header.padding[1] - header.padding[3] - left.size.width - right.size.width - 2 * MIN_SPACER;
      const longest = { ...caption, text: caption.text.replace(/^група \S+/, "група 60.6") };
      const wide = textWidth(longest) + textWidth(version);
      assert.ok(wide <= room, `${longest.text}: ${wide} > ${room}`);
      checked += 1;
    }
  }
  assert.ok(checked >= screens.length);
});

// ---------- Квадратний віджет ----------

const compact = [...previewStates.compact({ at, data: require("./fixtures/schedule") }), ...kyivStates];
const small = (build, screen) => build((options) => runWidget({ parameter: "4.2", family: "small", screen, ...options }));
// Ширина з запасом: цифри iOS приблизно на 11 % ширші за Arial.
const textWidth = ({ text, font }) => [...text].reduce((sum, char) =>
  sum + (/\d/.test(char) ? 0.65 : /[:. ]/.test(char) ? 0.3 : 0.6), 0) * font.size;

for (const [name, build] of compact) {
  test(`квадратний вміщається: ${name}`, async () => {
    for (const [width, height, , side] of screens) {
      const { widget } = await small(build, { width, height });
      assert.ok(minSize(widget, "row") <= side);
      assert.ok(minSize(widget, "column") <= side, `висота ${minSize(widget, "column")} > ${side}`);
      const [canvas] = widget.children;
      assert.equal(canvas.padding[0], canvas.padding[2]);
      assert.equal(canvas.padding[1], canvas.padding[3]);
      if (!canvas.backgroundImage) continue; // повідомлення без кільця

      const scale = side / 155;
      const [top, , center, , bottom] = canvas.children;
      assert.equal(top.size.height, bottom.size.height);
      // Рядки центру не заходять на рисочки кільця (внутрішній радіус 56).
      const total = minSize(center, "column");
      let y = -total / 2;
      for (const row of center.children) {
        const h = minSize(row, "column", "column");
        const item = row.children?.find((child) => child.type === "text" || child.type === "image");
        const w = !item ? 0 : item.type === "text" ? textWidth(item) : item.imageSize.width;
        assert.ok(Math.hypot(w / 2, Math.max(Math.abs(y), Math.abs(y + h))) <= 56 * scale, `рядок ${item?.text} у ${name}`);
        y += h;
      }
      // Написи в кутах не торкаються кільця (зовнішній радіус 65).
      const [pad, padSide] = canvas.padding;
      for (const row of [top, bottom]) {
        for (const item of row.children.filter((child) => child.type !== "spacer")) {
          const [w, h] = item.type === "text" ? [textWidth(item), item.font.size] : [item.imageSize.width, item.imageSize.height];
          const dx = side / 2 - padSide - w, dy = side / 2 - pad - top.size.height / 2 - h / 2;
          assert.ok(Math.hypot(dx, dy) >= 65 * scale, `кут ${item.text ?? "значок"}: ${Math.hypot(dx, dy)}`);
        }
      }
    }
  });
}

test("квадратний: трикутник часу не торкається тексту центру", async () => {
  // Середні ширини знаків SF, виміряні на iPhone: «без відключень» 10,5 має 80 пунктів.
  const inkWidth = ({ text, font }) => [...text].reduce((sum, char) =>
    sum + (/\d/.test(char) ? 0.65 : /[:. ]/.test(char) ? 0.3 : 0.55), 0) * font.size;
  for (const [name, build] of compact) {
    for (const [width, height, , side] of screens) {
      const [canvas] = (await small(build, { width, height })).widget.children;
      if (!canvas.backgroundImage) continue;
      const center = canvas.children[2];
      let y = -minSize(center, "column") / 2;
      for (const row of center.children) {
        const h = minSize(row, "column", "column");
        const item = row.children?.find((child) => child.type === "text" && child.textOpacity !== 0);
        if (item) {
          const reach = Math.hypot(inkWidth(item) / 2, Math.abs(y + h / 2) + item.font.size * 0.36);
          assert.ok(reach <= 47 * side / 155, `${name}, ${side}: ${item.text} ${reach}`);
        }
        y += h;
      }
    }
  }
});

// ---------- Нові тексти Києва ----------

test("середній: «Екстрені відключення» та підказки не ширші за віджет", async () => {
  const texts = (node) => (node.type === "text" ? [node] : (node.children ?? []).flatMap(texts));
  for (const [name, build] of kyivStates) {
    for (const [width, height, w] of screens) {
      const { widget } = await build((options) => runWidget({ screen: { width, height }, ...options }));
      for (const item of widget.children.slice(1).flatMap(texts)) {
        const room = (w - 28) * (item.lineLimit || 1) / item.minimumScaleFactor;
        assert.ok(textWidth(item) <= room, `${name}: ${item.text}`);
      }
      const title = widget.children.slice(1).flatMap(texts).find((item) => item.text === "Екстрені відключення");
      if (title) assert.ok(textWidth(title) <= w - 16, `${textWidth(title)} > ${w}`);
    }
  }
});

test("екран блокування: тексти Києва вміщаються", async () => {
  for (const [name, build] of kyivStates) {
    for (const family of ["accessoryRectangular", "accessoryCircular"]) {
      for (const [width, height] of [[375, 812], [390, 844], [440, 956]]) {
        const { widget } = await build((options) => runWidget({ family, screen: { width, height }, ...options }));
        const [{ image }] = widget.children;
        for (const { text, x, size, weight, align } of image.texts) {
          const wide = textWidth({ text, font: { size } });
          const room = align === "middle" ? image.size.width : image.size.width - x;
          assert.ok(wide <= room + 0.5, `${name}, ${family}: ${text} ${wide} > ${room}, ${weight}`);
        }
      }
    }
  }
});
