"use strict";
// Будує preview.html з усіма станами віджета у двох темах.
//   node tools/preview.js            розмір iPhone 12-16 (338x158)
//   node tools/preview.js 375 812    інший екран у пунктах
const fs = require("node:fs");
const path = require("node:path");
const { runWidget, at } = require("../tests/helpers/load-widget");
const data = require("../tests/fixtures/schedule");
const previewStates = require("./preview-states");
const kyivStates = previewStates.kyiv({ at });
const mediumStates = [...previewStates({ at, data }), ...kyivStates];
const compactStates = [...previewStates.compact({ at, data }), ...kyivStates];
// Приблизне тло екрана блокування; справжні кольори визначає iOS.
const WALLPAPERS = ["#1d2733", "#b9c4cf", "linear-gradient(120deg,#d9663b,#5b7fd6 55%,#e8d9a0)"];

const [width = 390, height = 844] = process.argv.slice(2).map(Number);
const SIZES = { 375: [329, 155], 390: [338, 158], 393: [338, 158], 402: [344, 162], 414: [360, 169], 428: [364, 170], 430: [364, 170], 440: [364, 170] };
const [W, H] = SIZES[width] || SIZES[390];
const D = width >= 414 ? 76 : 72;
const [LW, LH] = width >= 428 ? [172, 76] : [width < 390 ? 157 : 160, 72];

const css = (color, theme) => {
  const flat = color.light ? color[theme] : color;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(flat.hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${flat.alpha})`;
};
const svgUrl = (image) => `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${image.size.width} ${image.size.height}" font-family="Arial">${image.svg}</svg>`)}")`;
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Гнучкий відступ в iOS не менший за 8 пунктів і розтягує стек уздовж його напрямку, як у SwiftUI.
const expands = (node, axis) => {
  if (!node.children) return node.type === "spacer" && node.length === null;
  const fixed = node.size && (axis === "row" ? node.size.width : node.size.height);
  if (fixed) return false;
  return node.children.some((child) => (child.type === "spacer" ? node.direction === axis && child.length === null : expands(child, axis)));
};

function render(node, theme, parentAxis, frame = [W, H]) {
  const style = [];
  const cross = parentAxis === "row" ? "column" : "row";
  if (node.type === "spacer") {
    return `<i style="${node.length === null ? `flex:1 0 8px;min-${parentAxis === "row" ? "width" : "height"}:8px` : `flex:none;${parentAxis === "row" ? "width" : "height"}:${node.length}px`}"></i>`;
  }
  if (node.type === "text") {
    style.push(`color:${css(node.textColor, theme)}`, `font:${node.font.weight} ${node.font.size}px/1.17 Arial`, `opacity:${node.textOpacity}`);
    if (node.shadowRadius) style.push(`text-shadow:${node.shadowOffset?.x || 0}px ${node.shadowOffset?.y || 0}px ${node.shadowRadius}px ${css(node.shadowColor, theme)}`);
    if (node.centered) style.push("text-align:center");
    if (node.lineLimit === 1) style.push("white-space:pre", "overflow:hidden", "min-width:0");
    return `<span class="t" data-min="${node.minimumScaleFactor}" style="${style.join(";")}">${escape(node.text)}</span>`;
  }
  if (node.type === "image") {
    const size = node.imageSize || node.image.size;
    style.push("flex:none", `width:${size.width}px`, `height:${size.height}px`);
    if (node.tintColor) style.push(`background:${css(node.tintColor, theme)}`, `-webkit-mask:${svgUrl(node.image)} 0 0/100% 100%`);
    else style.push(`background:${svgUrl(node.image)} 0 0/100% 100%`);
    // Scriptable додає праворуч від невирівняного зображення 8 пунктів, і воно зсувається.
    if (parentAxis === "root" && !node.centered) style.push("margin-left:-4px");
    return `<b style='${style.join(";")}'></b>`;
  }
  style.push("display:flex", "box-sizing:border-box", `flex-direction:${node.direction}`, `padding:${node.padding.map((value) => `${value}px`).join(" ")}`);
  // Порядок полів Scriptable: зверху, ліворуч, знизу, праворуч.
  const [top, left, bottom, right] = node.padding;
  style.push(`padding:${top}px ${right}px ${bottom}px ${left}px`);
  style.push(`align-items:${{ start: "flex-start", center: "center", end: "flex-end" }[node.align]}`);
  if (node.type === "widget") style.push(`width:${frame[0]}px`, `height:${frame[1]}px`, `border-radius:${frame[2] ?? "22px"}`, "overflow:hidden");
  else {
    if (node.size?.width) style.push(`width:${node.size.width}px`, "flex-shrink:0");
    if (node.size?.height) style.push(`height:${node.size.height}px`, "flex-shrink:0");
    if (expands(node, parentAxis)) style.push("flex:1 1 0", "min-width:0");
    if (expands(node, cross)) style.push("align-self:stretch");
  }
  // iOS центрує вміст у стеку сталого розміру, навіть якщо він більший за стек.
  if (node.type !== "widget" && node.size?.[node.direction === "row" ? "width" : "height"]) style.push("justify-content:center");
  // iOS обрізає вміст, що виходить за стек сталої висоти.
  if (node.type !== "widget" && node.size?.height) style.push("overflow-y:clip");
  if (node.cornerRadius) style.push(`border-radius:${node.cornerRadius}px`);
  if (node.backgroundColor) style.push(`background:${css(node.backgroundColor, theme)}`);
  if (node.backgroundGradient) style.push(`background:linear-gradient(${node.backgroundGradient.colors.map((item) => css(item, theme)).join(",")})`);
  if (node.backgroundImage) style.push(`background:${svgUrl(node.backgroundImage)} 0 0/100% 100%`);
  return `<div ${node.type === "widget" ? 'class="w"' : ""} style='${style.join(";")}'>${node.children.map((child) => render(child, theme, node.type === "widget" && child.type === "image" ? "root" : node.direction)).join("")}</div>`;
}

(async () => {
  const sections = { light: "", dark: "", smallLight: "", smallDark: "" };
  const figure = (widget, theme, name, frame) => `<figure>${render(widget, theme, "column", frame)}<figcaption>${name}</figcaption></figure>`;
  const draw = (build, family) => build((options) => runWidget({ parameter: "4.2", family, screen: { width, height }, ...options }));
  for (const [name, build] of mediumStates) {
    const { widget } = await draw(build, "medium");
    for (const theme of ["light", "dark"]) sections[theme] += figure(widget, theme, name, [W, H]);
  }
  for (const [name, build] of compactStates) {
    const { widget } = await draw(build, "small");
    sections.smallLight += figure(widget, "light", name, [H, H]);
    sections.smallDark += figure(widget, "dark", name, [H, H]);
  }
  const lockSections = async (family, frame, extra = "") => {
    const widgets = [];
    for (const [name, build] of compactStates) widgets.push([name, (await draw(build, family)).widget]);
    return WALLPAPERS.map((wallpaper) => `<section class="c ${extra}" style="background:${wallpaper}">${
      widgets.map(([name, widget]) => figure(widget, "dark", name, [...frame, "0"])).join("")}</section>`).join("");
  };
  const rectangular = await lockSections("accessoryRectangular", [LW, LH]);
  const circular = await lockSections("accessoryCircular", [D, D], "q");
  const html = `<!doctype html><meta charset="utf-8"><title>eWidget</title>
<style>body{margin:12px;background:#8896a9;color:#fff;font:12px Arial}section{display:grid;grid-template-columns:repeat(3,${W}px);gap:10px 14px;margin-bottom:16px}
section.c{grid-template-columns:repeat(5,${LW}px);width:max-content;padding:12px;border-radius:12px}section.q{grid-template-columns:repeat(7,1fr)}.c figure>div{margin:auto}
section.s{grid-template-columns:repeat(5,${H}px)}
figure{margin:0;text-align:center}figure>div{text-align:left}figcaption{margin-top:3px}h2{margin:4px 0 8px}.bad{outline:1px solid magenta}</style>
<h2>Світла тема, ${W}×${H}</h2><section>${sections.light}</section><h2>Темна тема, ${W}×${H}</h2><section>${sections.dark}</section>
<h2>Квадратний, ${H}×${H}</h2><section class="s">${sections.smallLight}</section><section class="s">${sections.smallDark}</section>
<h2>Прямокутний, ${LW}×${LH}</h2>${rectangular}<h2>Маленький, ${D}×${D}</h2>${circular}<p id="report"></p>
<script>
let bad=0;
for(const t of document.querySelectorAll(".t")){const min=+t.dataset.min,full=parseFloat(t.style.fontSize);let size=full;
 while(t.scrollWidth>t.clientWidth+1&&size>full*min){size-=.25;t.style.fontSize=size+"px"}
 if(t.scrollWidth>t.clientWidth+1&&t.style.opacity!=="0"){t.classList.add("bad");bad++}}
for(const w of document.querySelectorAll(".w")){if(w.scrollHeight>w.clientHeight+1||w.scrollWidth>w.clientWidth+1){w.classList.add("bad");bad++}}
document.getElementById("report").textContent="Обрізаних елементів: "+bad;
</script>`;
  const target = path.join(__dirname, "..", "preview.html");
  fs.writeFileSync(target, html);
  console.log(`${mediumStates.length + 3 * compactStates.length} станів: ${target}`);
})();
