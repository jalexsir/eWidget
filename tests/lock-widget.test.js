"use strict";
// Екран блокування: прямокутний (R01–R08) і маленький (C01–C08) віджети.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runWidget, at } = require("./helpers/load-widget");
const data = require("./fixtures/schedule");
const states = require("../tools/preview-states").compact({ at, data });

const FAMILY = { rectangular: "accessoryRectangular", circular: "accessoryCircular" };
const run = (kind, clock, body, options = {}) =>
  runWidget({ now: at(clock), parameter: "4.2", family: FAMILY[kind], respond: () => ({ body }), ...options });
const texts = async (...args) => (await run(...args)).texts;
const image = ({ widget }) => widget.children[0].image;
const offline = { respond: () => ({ error: "offline" }) };
const alert = (level) => ({ config: { ALERT_PREVIEW: level } });
const box = (points) => {
  const [xs, ys] = ["x", "y"].map((axis) => points.map((point) => point[axis]));
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};
// Шкала малюється першою: 48 рисочок і позначка часу.
const bar = (result) => image(result).shapes.slice(0, 48).map((shape) => ({ ...box(shape.points), hex: shape.hex }));
const marker = (result) => box(image(result).shapes[48].points);

test("одне зображення потрібного розміру без власного тла", async () => {
  for (const [width, height, circle, w, h] of [[375, 812, 72, 157, 72], [390, 844, 72, 160, 72], [414, 896, 76, 160, 72], [430, 932, 76, 172, 76], [440, 956, 76, 172, 76]]) {
    for (const [kind, size] of [["circular", [circle, circle]], ["rectangular", [w, h]]]) {
      const { widget } = await run(kind, "10:10", data.typical, { screen: { width, height } });
      assert.equal(widget.children.length, 1);
      assert.deepEqual([widget.children[0].imageSize.width, widget.children[0].imageSize.height], size);
      assert.ok(!widget.addAccessoryWidgetBackground);
      // Без цього Scriptable додає праворуч 8 пунктів, і iOS зсуває вміст на 4 вліво.
      assert.equal(widget.children[0].centered, true);
    }
  }
});

for (const kind of ["rectangular", "circular"]) {
  test(`шкала (${kind}): рисочки, позначка часу й висота`, async () => {
    const result = await run(kind, "12:00", data.today("00:30-01:00", "12:00-12:30", "13:00-13:30", "20:00-21:00/2"));
    const ticks = bar(result);
    // Є світло — високі, немає — низькі, можливе відключення — середні.
    const slots = (test) => ticks.flatMap((tick, slot) => (test(tick.bottom - tick.top) ? [slot] : []));
    assert.deepEqual(slots((tall) => tall < 6), [1, 24, 26]);
    assert.deepEqual(slots((tall) => tall >= 6 && tall < 9), [40, 41]);
    assert.equal(ticks[0].hex, "FFFFFF");
    assert.equal(ticks[24].hex, "BEBEBE");
    assert.equal(ticks[40].hex, "BEBEBE");
    ticks.slice(1).forEach((tick, i) => assert.ok(tick.left > ticks[i].right));

    const { left, right, top } = marker(result);
    assert.ok(Math.abs((left + right) / 2 - ticks[24].left) < 0.3);
    assert.ok(ticks[0].bottom - top <= image(result).size.height * 0.2);
    assert.ok(ticks[0].bottom - ticks[0].top >= 9.5);

    const place = async (clock) => { const { left: a, right: b } = marker(await run(kind, clock, data.empty)); return (a + b) / 2; };
    assert.ok(Math.abs(await place("00:00") - ticks[0].left) < 0.3);
    assert.ok(Math.abs(await place("23:59") - ticks[47].right) < 1.5);
  });
}

test("R01–R04 і R06: рядки прямокутного", async () => {
  assert.deepEqual(await texts("rectangular", "10:10", data.today("17:00-20:30")), ["Є світло", "17:00 – 20:30", "6г 50хв"]);
  assert.deepEqual(await texts("rectangular", "10:10", data.typical), ["Відсутнє", "09:00 – 11:30", "1г 20хв"]);
  assert.deepEqual(await texts("rectangular", "10:10", data.empty), ["Є світло", "Без відключень"]);
  assert.deepEqual(await texts("rectangular", "10:10", data.today("10:00-12:00/2")), ["?", "Можливо", "10:00 – 12:00", "1г 50хв"]);
  assert.deepEqual(await texts("rectangular", "16:41", data.twoDays([], ["05:30-07:00"])), ["Є світло", "завтра", "05:30 – 07:00", "12г 49хв"]);
});

test("R05: тривога разом зі станом світла", async () => {
  const on = await run("rectangular", "10:10", data.today("17:00-20:30"), alert("red"));
  const off = await run("rectangular", "10:10", data.today("09:00-11:30"), alert("yellow"));
  assert.deepEqual(on.texts, ["Ракетна небезпека!", "17:00 – 20:30"]);
  assert.deepEqual(off.texts, ["Дронова небезпека!", "09:00 – 11:30"]);
  assert.equal(image(on).shapes.length, 49 + 2); // ракета й блискавка
  assert.equal(image(off).shapes.length, 49 + 4); // дрон і перекреслена блискавка
  assert.deepEqual(await texts("rectangular", "10:10", data.empty, alert("red")), ["Ракетна небезпека!", "Без відключень"]);
});

test("R07 і R08: повідомлення без шкали", async () => {
  const noQueue = await run("rectangular", "10:10", null, { parameter: "" });
  assert.deepEqual(noQueue.texts, ["Вкажіть адресу", "або чергу, напр. 4.2"]);
  assert.equal(image(noQueue).shapes.length, 0);
  assert.deepEqual(await texts("rectangular", "10:10", null, offline), ["Немає даних", "Торкніться, щоб оновити"]);
  assert.deepEqual(await texts("rectangular", "10:10", null, { ...offline, ...alert("red") }), ["Ракетна небезпека!", "Немає даних"]);
});

test("C01–C05: маленький", async () => {
  const on = await run("circular", "10:10", data.today("17:00-20:30"));
  const off = await run("circular", "10:10", data.today("09:00-11:30"));
  const clear = await run("circular", "10:10", data.empty);
  assert.deepEqual([on.texts, off.texts, clear.texts], [["17:00"], ["11:30"], []]);
  assert.deepEqual([on, off, clear].map((result) => image(result).shapes.length), [50, 52, 50]);
  const files = new Map();
  await run("circular", "15:10", data.today("15:00-18:00"), { files });
  assert.deepEqual(await texts("circular", "16:59", data.today("15:00-17:00"), { files }), ["зараз"]);
  assert.deepEqual(await texts("circular", "10:10", data.today("10:00-12:00/2")), ["?", "12:00"]);
});

test("C06: значок стану й поруч ракета або дрон", async () => {
  const body = data.today("17:00-20:30");
  const [red, yellow] = await Promise.all(["red", "yellow"].map((level) => run("circular", "10:10", body, alert(level))));
  for (const result of [red, yellow]) {
    assert.deepEqual(result.texts, ["17:00"]);
    assert.equal(image(result).shapes.length, 51);
  }
  assert.notDeepEqual(image(red).shapes[50].points, image(yellow).shapes[50].points);
});

test("C07 і C08: повідомлення без шкали", async () => {
  assert.deepEqual(await texts("circular", "10:10", null, { parameter: "" }), ["адреса", "?"]);
  assert.deepEqual(await texts("circular", "10:10", null, offline), ["немає", "даних"]);
  const alarm = await run("circular", "10:10", null, { ...offline, ...alert("red") });
  assert.deepEqual(alarm.texts, ["—:—"]);
  assert.equal(image(alarm).shapes.length, 1);
});

// Ширина з запасом: цифри iOS приблизно на 11 % ширші за Arial.
const widthOf = ({ text, size, weight }) => [...text].reduce((sum, char) =>
  sum + (/\d/.test(char) ? 0.65 : /[:., ]/.test(char) ? 0.28 : weight >= 700 ? 0.6 : 0.56), 0) * size;

test("прямокутний: значок, текст і шкала мають спільний лівий край", async () => {
  for (const body of [data.today("17:00-20:30"), data.typical, data.empty]) {
    const result = await run("rectangular", "10:10", body);
    const icon = image(result).shapes.slice(49).map((shape) => box(shape.points).left);
    const second = image(result).texts[1];
    for (const left of [Math.min(...icon), bar(result)[0].left, second.x]) assert.ok(Math.abs(left - 4) < 0.1, String(left));
  }
});

for (const [name, build] of states) {
  test(`екран блокування вміщає: ${name}`, async () => {
    for (const [width, height] of [[375, 812], [414, 896], [440, 956]]) {
      for (const [kind, family] of Object.entries(FAMILY)) {
        const result = await build((options) => runWidget({ parameter: "4.2", family, screen: { width, height }, ...options }));
        const { size, shapes, texts: lines } = image(result);
        const inside = (x, y) => (kind === "circular"
          ? Math.hypot(x - size.width / 2, y - size.height / 2) <= size.width / 2 + 0.01
          : x >= 1.5 && x <= size.width - 1.5 && y >= 0 && y <= size.height);
        for (const { points, hex, alpha } of shapes) {
          assert.equal(alpha, 1);
          assert.match(hex, /^(..)\1\1$/);
          for (const { x, y } of points) assert.ok(inside(x, y), `${kind} ${x}, ${y}`);
        }
        const spans = lines.map((line) => {
          const w = widthOf(line);
          const left = { start: line.x, middle: line.x + (line.width - w) / 2, end: line.x + line.width - w }[line.align];
          return { text: line.text, left, right: left + w, top: line.y, bottom: line.y + line.size };
        });
        for (const span of spans) assert.ok(span.left >= 3.99 && span.right <= size.width - 3.99, `${kind}: ${span.text} ${span.right}`);
        for (const a of spans) for (const b of spans) {
          if (a !== b && a.top < b.bottom && b.top < a.bottom) assert.ok(a.right <= b.left || b.right <= a.left, `${a.text} / ${b.text}`);
        }
      }
    }
  });
}


test("блискавка гостра зверху й знизу та не торкається країв", async () => {
  for (const kind of ["rectangular", "circular"]) {
    for (const body of [data.empty, data.today("17:00-20:30")]) {
      const result = await run(kind, "10:10", body);
      const { points } = image(result).shapes[49];
      const { top, bottom } = box(points);
      for (const edge of [top, bottom]) assert.equal(points.filter((point) => Math.abs(point.y - edge) < 0.01).length, 1);
      assert.ok(top >= 4);
    }
  }
});
