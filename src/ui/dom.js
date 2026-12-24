import { lineHeightFor } from "../core/settings.js";
import { S, nf, t, uiLang } from "../core/state.js";
import { scheduleSave } from "../core/storage.js";
import { newCodeLesson } from "../engine/code.js";
import { newLesson } from "../engine/tracks.js";
import { renderCode, stopCodeClock } from "../features/code.js";
import { freeLessonFits, newFreeLesson, renderFree } from "../features/free.js";
import { renderShortcuts } from "../features/shortcuts.js";
import { renderSteps } from "../features/steps.js";
import { repaintPlates } from "./plate.js";
import { renderPractice } from "./practice.js";
import { renderSettings, setSetting, syncRows } from "./settings.js";
import { renderKeys } from "./stats.js";
import { renderTest, stopTick } from "./test.js";

const U = { main: null, typer: null, spans: [], kb: null, plate: null, struck: null, rows: [], nav: null, tools: null, memo: {}, tick: null, tword: [], tshown: null };

function h(tag, attrs) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style") el.style.cssText = v;
      else if (k === "value" || k === "checked" || k === "selected" || k === "disabled") el[k] = v;
      else if (k.indexOf("on") === 0 && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
  }
  for (let i = 2; i < arguments.length; i++) {
    const kids = [].concat(arguments[i]).flat(Infinity);
    for (const c of kids) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
  }
  return el;
}

function pct(x) {
  return nf(x * 100) + (uiLang() === "ar" ? "٪" : "%");
}

function bdi(text, cls) {
  const props = cls ? { class: cls } : {};
  if (!/[A-Za-z\u0600-\u06FF]/.test(String(text))) props.dir = "ltr";
  return h("bdi", props, text);
}

function glyph(ch) {
  return /[ً-ْٰ]/.test(ch) ? "ـ" + ch : ch;
}

const AR_LETTER = /[\u0621-\u063F\u0641-\u064A]/;
const SEATED = ".kk, .chip, .kchip b, .tools .ibtn[lang]";
const seats = new Map();
let seatPen = null;
let seatQueued = false;

function baselineDrop(text, style) {
  const mark = h("i", { style: "display:inline-block;width:0;height:0;vertical-align:baseline" });
  const box = h("div", { "aria-hidden": "true", style: "position:absolute;top:0;left:0;visibility:hidden;white-space:nowrap;font-size:100px;line-height:1" }, text, mark);
  box.style.fontFamily = style.fontFamily;
  box.style.fontWeight = style.fontWeight;
  document.body.append(box);
  const b = box.getBoundingClientRect();
  const drop = mark.getBoundingClientRect().bottom - (b.top + b.height / 2);
  box.remove();
  return drop;
}

function seatOf(text, style) {
  const font = style.fontWeight + " 100px " + style.fontFamily;
  const key = font + text;
  if (seats.has(key)) return seats.get(key);
  if (!seatPen) seatPen = document.createElement("canvas").getContext("2d");
  seatPen.font = font;
  const m = seatPen.measureText(text);
  const ink = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent;
  const pad = (ink - 2 * baselineDrop(text, style)) / 100;
  seats.set(key, Number.isFinite(pad) ? pad : 0);
  return seats.get(key);
}

function seatNow() {
  seatQueued = false;
  document.querySelectorAll(SEATED).forEach(el => {
    const text = el.textContent;
    if (!AR_LETTER.test(text)) {
      if (el.style.paddingBlock) el.style.paddingBlock = "";
      return;
    }
    const pad = seatOf(text, getComputedStyle(el));
    el.style.paddingBlock = pad < 0 ? "0 " + (-pad).toFixed(3) + "em" : pad.toFixed(3) + "em 0";
  });
}

function seatGlyphs() {
  if (seatQueued) return;
  seatQueued = true;
  queueMicrotask(seatNow);
}

function reseatGlyphs() {
  seats.clear();
  seatGlyphs();
}

function ensureCaret(box) {
  let c = box.querySelector(":scope > .caret");
  if (!c) {
    c = document.createElement("span");
    c.className = "caret";
    c.setAttribute("aria-hidden", "true");
    box.append(c);
  }
  return c;
}

let caretWatch = null;
let caretBox = null;

function redoCaret() {
  const box = caretBox;
  if (!box || !box.isConnected) return;
  const at = box._at;
  if (!at || !at.el.isConnected) return;
  const outer = box.parentElement;
  if (outer && outer._after) outer._after();
  placeCaret(box, at.el, at.rtl);
}

function watchCaret(box) {
  if (caretBox === box) return;
  caretBox = box;
  if (typeof ResizeObserver === "undefined") return;
  if (!caretWatch) caretWatch = new ResizeObserver(redoCaret);
  caretWatch.disconnect();
  caretWatch.observe(box);
  if (box.parentElement) caretWatch.observe(box.parentElement);
}

function placeCaret(box, el, rtl) {
  if (!box) return;
  const c = ensureCaret(box);
  watchCaret(box);
  box._at = el ? { el, rtl } : null;
  if (!el) {
    c.style.opacity = "0";
    return;
  }
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const style = document.documentElement.getAttribute("data-caret") || "line";
  const x = (style !== "line" ? r.left : rtl ? r.right - 3 : r.left - 1) - b.left;
  const y = r.top - b.top + (style === "underline" ? r.height - 3 : 0);
  const jump = c._y != null && Math.abs(y - c._y) > 2;
  if (jump) c.style.transition = "none";
  c.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
  c.style.height = (style === "underline" ? 3 : r.height).toFixed(1) + "px";
  c.style.width = style === "line" ? "" : r.width.toFixed(1) + "px";
  c.style.opacity = "";
  c._y = y;
  if (jump) {
    void c.offsetWidth;
    c.style.transition = "";
  }
}

let fadeTimer = null;

function typingFade() {
  const root = document.getElementById("app");
  if (!root) return;
  root.classList.add("typing");
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => root.classList.remove("typing"), 1800);
}

function clearFade() {
  const root = document.getElementById("app");
  if (root && root.classList.contains("typing")) root.classList.remove("typing");
  clearTimeout(fadeTimer);
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function applyChrome() {
  const r = document.documentElement;
  const st = S.settings;
  const ui = uiLang();
  r.lang = ui;
  r.dir = ui === "ar" ? "rtl" : "ltr";
  if (st.theme === "system") r.removeAttribute("data-theme");
  else r.setAttribute("data-theme", st.theme);
  r.setAttribute("data-font", st.font);
  r.style.setProperty("--tsize", st.fontSize + "px");
  r.style.setProperty("--tlh", String(lineHeightFor(st.lang)));
  r.setAttribute("data-caret", st.caret);
  r.setAttribute("data-smooth", st.caretSmooth ? "1" : "0");
  r.setAttribute("data-tw", st.width);
  r.setAttribute("data-he", st.hideErrors ? "1" : "0");
  r.setAttribute("data-zen", zenActive() ? "1" : "0");
  document.title = uiLang() === "ar" ? "طَرق · مدرب الكتابة" : "Tarq · typing trainer";
}

function mountShell() {
  const root = document.getElementById("app");
  root.className = "shell";
  U.brand = h("h1", { class: "brand", "aria-label": "Tarq" });
  U.nav = h("nav", { class: "nav", "aria-label": "Tarq" });
  U.tools = h("div", { class: "tools" });
  root.append(h("header", { class: "top" }, U.brand, U.nav, U.tools));
  U.main = h("main", { id: "main" });
  root.append(U.main);
  U.quiet = h("div", { class: "quiet", role: "status", "aria-live": "polite" });
  root.append(U.quiet);
}

let quietTimer = null;

function quietNote(key) {
  if (!U.quiet) return;
  U.quiet.textContent = t(key);
  U.quiet.classList.add("on");
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => U.quiet.classList.remove("on"), 3500);
}

function renderNav() {
  U.brand.textContent = "";
  const ar = uiLang() === "ar";
  const NS = "http://www.w3.org/2000/svg";
  const mark = document.createElementNS(NS, "svg");
  mark.setAttribute("viewBox", "0 0 64 64");
  mark.setAttribute("class", "mark");
  mark.setAttribute("aria-hidden", "true");
  MARK.forEach(q => {
    const el = document.createElementNS(NS, q[0]);
    for (const k in q[1]) el.setAttribute(k, String(q[1][k]));
    mark.append(el);
  });
  const wl = h("span", { class: "wl", lang: "en" }, "Tarq");
  const wa = h("span", { class: "wa", lang: "ar", dir: "rtl" }, "طَرق");
  U.brand.append(mark, h("span", { class: "wm" }, ar ? [wa, wl] : [wl, wa]));
  U.nav.textContent = "";
  renderTools();
  ["learn", "practice", "test", "shortcuts"].forEach(v => {
    U.nav.append(h("button", {
      type: "button",
      "aria-current": S.view === v ? "page" : null,
      onclick: () => go(v)
    }, icon(v), t("nav." + v)));
  });
}

const MARK = [
  ["rect", { class: "tile", x: 2, y: 2, width: 60, height: 60, rx: 16 }],
  ["rect", { class: "haft", x: 30, y: 31, width: 9, height: 24, rx: 4 }],
  ["rect", { class: "haft", x: 13, y: 39.5, width: 7, height: 7, rx: 3.5 }],
  ["path", { class: "head", d: "M20 19h8v-3h13l13 7v4l-13 6H28v-3h-8z" }],
  ["rect", { class: "head", x: 11, y: 15, width: 11, height: 19, rx: 2.5 }]
];

const ICONS = {
  close: [["path", { d: "M6 6l12 12M18 6L6 18" }]],
  sun: [["circle", { cx: 12, cy: 12, r: 4 }], ["path", { d: "M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" }]],
  learn: [["path", { d: "M2 9l10-5 10 5-10 5zM6 11v6q6 4 12 0v-6M22 9v7" }]],
  practice: [["rect", { x: 2, y: 5, width: 20, height: 14, rx: 3 }], ["path", { d: "M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8" }]],
  test: [["path", { d: "M3 17a10 10 0 1 1 18 0M12 15l5-6M5 11l1 1M12 6v2" }], ["circle", { cx: 12, cy: 15, r: 1.4 }]],
  shortcuts: [["path", { d: "M9 9H6a3 3 0 1 1 3-3v12a3 3 0 1 1-3-3h12a3 3 0 1 1-3 3V6a3 3 0 1 1 3 3Z" }]],
  globe: [["circle", { cx: 12, cy: 12, r: 9.5 }], ["path", { d: "M2.5 12h19M12 2.5c-5 5-5 14 0 19 5-5 5-14 0-19Z" }]],
  restart: [["path", { d: "M3 5v6h6M3.5 10a8.5 8.5 0 1 1 1.6 7" }]],
  zen: [["path", { d: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" }]],
  target: [["circle", { cx: 12, cy: 12, r: 9 }], ["circle", { cx: 12, cy: 12, r: 5 }], ["circle", { cx: 12, cy: 12, r: 1 }]],
  book: [["path", { d: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14" }]],
  moon: [["path", { d: "M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2z" }]],
  stats: [["path", { d: "M5 20v-8M12 20V4M19 20v-5" }]],
  sliders: [["path", { d: "M4 7h9M19 7h1M4 17h1M11 17h9" }], ["circle", { cx: 16, cy: 7, r: 2.2 }], ["circle", { cx: 8, cy: 17, r: 2.2 }]],
  system: [["rect", { x: 3, y: 4.5, width: 18, height: 12, rx: 2.5 }], ["path", { d: "M8.5 20h7M12 16.5V20" }]]
};

function icon(name) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  (ICONS[name] || []).forEach(p => {
    const el = document.createElementNS(NS, p[0]);
    for (const k in p[1]) el.setAttribute(k, String(p[1][k]));
    svg.append(el);
  });
  return svg;
}

function setTheme(v) {
  S.settings.theme = v;
  applyChrome();
  scheduleSave();
  renderTools();
  repaintPlates();
  if (S.view === "settings") syncRows();
}

const ZEN_VIEWS = ["learn", "practice", "test", "code"];

function zenActive() {
  return !!S.settings.zen && ZEN_VIEWS.indexOf(S.view) >= 0;
}

function zenEsc() {
  const now = performance.now();
  if (U.zenAt && now - U.zenAt < 2000) {
    U.zenAt = 0;
    S.settings.zen = false;
    scheduleSave();
    applyChrome();
    renderTools();
    return;
  }
  U.zenAt = now;
  quietNote("zen.escAsk");
}

function renderTools() {
  U.tools.textContent = "";
  const cur = S.settings.theme;
  const themeNext = cur === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark") : cur === "dark" ? "light" : "system";
  const themeBtn = h("button", {
    type: "button", class: "ibtn",
    title: t("tool.theme") + " · " + t("o.theme." + themeNext), "aria-label": t("tool.theme") + " · " + t("o.theme." + themeNext),
    onclick: () => setTheme(themeNext)
  }, icon(cur === "system" ? (themeNext === "dark" ? "moon" : "sun") : themeNext === "system" ? "system" : "sun"));
  const other = uiLang() === "ar" ? "en" : "ar";
  const ib = (v, ic, key) => h("button", {
    type: "button", class: "ibtn", title: t(key), "aria-label": t(key),
    "aria-current": S.view === v ? "page" : null, onclick: () => go(v)
  }, icon(ic));
  const zenBtn = h("button", {
    type: "button", class: "ibtn", id: "zenbtn", title: t("tool.zen"), "aria-label": t("tool.zen"),
    onclick: () => {
      S.settings.zen = true;
      scheduleSave();
      render();
    }
  }, icon("zen"));
  U.tools.append(ib("keys", "stats", "nav.stats"), themeBtn, zenBtn, h("button", {
    type: "button", class: "ibtn", lang: other,
    title: t("tool.lang"), "aria-label": t("tool.lang"),
    onclick: () => { setSetting("ui", other); render(); }
  }, other === "ar" ? "ع" : "EN"), ib("settings", "sliders", "nav.settings"));
  seatGlyphs();
}

function startPlacement() {
  S.view = "test";
  S.test = null;
  S.testOv = { mode: "time", amt: 60, list: "1000", punct: false, num: false };
  render();
}

function go(view) {
  stopCodeClock();
  if (view !== "settings" && view !== "keys") S.back = view;
  const was = S.view;
  S.view = view;
  S.testOv = null;
  if (view === "practice") {
    if (!freeLessonFits()) newFreeLesson();
  } else if (view === "code" && (!S.lesson || !S.lesson.code || S.lesson.done)) newCodeLesson();
  else if (view !== "code" && S.lesson && (S.lesson.code || S.lesson.free)) newLesson();
  if (view === "learn" && S.lesson && S.lesson.done) newLesson();
  if (view === "test" && (was === "test" || !S.test || !S.test.done || S.test.place)) S.test = null;
  render();
  window.scrollTo(0, 0);
  if (document.activeElement && document.activeElement.tagName === "BUTTON") document.activeElement.blur();
}

function render() {
  clearFade();
  applyChrome();
  renderNav();
  stopTick();
  U.main.textContent = "";
  U.main.dataset.view = S.view;
  U.typer = null;
  U.kb = null;
  U.plate = null;
  if (S.view === "learn") renderPractice();
  else if (S.view === "practice") renderFree();
  else if (S.view === "steps") renderSteps();
  else if (S.view === "test") renderTest();
  else if (S.view === "code") renderCode();
  else if (S.view === "shortcuts") renderShortcuts();
  else if (S.view === "keys") renderKeys();
  else renderSettings();
  seatGlyphs();
}

export {
  U, applyChrome, zenActive, zenEsc, bdi, clamp01, clearFade, glyph, go, h, icon, mountShell, pct, placeCaret, quietNote, redoCaret, render,
  renderNav, reseatGlyphs, seatGlyphs, startPlacement, typingFade
};
