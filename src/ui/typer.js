import { S, bilingual, layoutInfo, nf, t } from "../core/state.js";
import { GEOM, LEFT_HAND } from "../data/layouts.js";
import { model } from "../engine/model.js";
import { gateOf, keyModel, skillOf, statusOf } from "../engine/skill.js";
import { charStat, layoutData } from "../engine/stats.js";
import {
  learnTrack, newLesson, setTrackK, trackActive, trackK, trackKeys
} from "../engine/tracks.js";
import { resultNodes } from "../features/code.js";
import { fingerOf } from "../input/keys.js";
import { U, glyph, go, h, icon, pct, placeCaret, render, seatGlyphs, zenActive } from "./dom.js";
import { platePic } from "./plate.js";

function buildKeyboard(opts) {
  const lay = layoutInfo();
  const root = h("div", { class: "kb" + (opts.zones || S.settings.fingerZones ? " fz" : ""), dir: "ltr" });
  const keys = {};
  const shifts = [];
  const mod = (w, label) => h("div", { class: "k mod", style: "--w:" + w }, h("span", { class: "kk" }, label));
  const spacer = w => h("div", { class: "k sp0", style: "--w:" + w });
  const key = (code, w) => {
    const isBtn = !!opts.onClick;
    const el = h(isBtn ? "button" : "div", {
      class: "k" + (code === "KeyF" || code === "KeyJ" ? " bump" : ""),
      style: "--w:" + (w || 1),
      "data-code": code,
      "data-f": fingerOf(code) || null,
      type: isBtn ? "button" : null
    }, h("span", { class: "kk" }));
    if (isBtn) el.addEventListener("click", () => opts.onClick(code));
    keys[code] = el;
    return el;
  };
  const row = (...kids) => h("div", { class: "kr" }, kids);
  root.append(row(GEOM[0].map(c => key(c)), mod(2, "⌫")));
  root.append(row(mod(1.5, "Tab"), GEOM[1].slice(0, 12).map(c => key(c)), key("Backslash", 1.5)));
  root.append(row(mod(1.75, "Caps"), GEOM[2].map(c => key(c)), mod(2.25, "Enter")));
  const sl = mod(2.25, "Shift");
  const sr = mod(2.75, "Shift");
  shifts.push(sl, sr);
  root.append(row(sl, GEOM[3].map(c => key(c)), sr));
  const space = h("div", { class: "k mod", style: "--w:6.25" }, h("span", { class: "kk" }));
  if (S.view === "learn" && !opts.onClick) root.append(row(mod(1.25, "Ctrl"), mod(1.25, "⌘"), mod(1.25, "Alt"), space, mod(1.25, "Alt"), mod(1.25, "⌘"), mod(1.25, "Fn"), mod(1.25, "Ctrl")));
  else root.append(row(spacer(3.75), space));
  const hot = root.getElementsByClassName("hint");
  const api = {
    root, keys, shifts, space, layer: -1,
    update(layer) {
      if (api.layer === layer) return;
      api.layer = layer;
      for (const code in keys) {
        const m = lay.map[code];
        keys[code].firstChild.textContent = m ? glyph(m[layer ? 1 : 0]) : "";
      }
      seatGlyphs();
    },
    clearHint() {
      while (hot.length) hot[0].classList.remove("hint");
    }
  };
  api.update(0);
  return api;
}

function setHint() {
  const kb = U.kb;
  if (!kb) return;
  kb.clearHint();
  const l = S.lesson;
  if (!l || l.done) return;
  const ch = l.chars[l.idx];
  if (ch === " ") {
    kb.space.classList.add("hint");
    kb.update(0);
    return;
  }
  const r = layoutInfo().rev[ch];
  if (!r) return;
  kb.update(r.shift ? 1 : 0);
  kb.keys[r.code].classList.add("hint");
  if (r.shift) kb.shifts[LEFT_HAND.has(r.code) ? 1 : 0].classList.add("hint");
}

function flowOn() {
  return (zenActive() || S.view === "learn") && !!S.lesson && !S.lesson.code;
}

function renderTyper(append) {
  const box = U.typer;
  const lay = layoutInfo();
  const code = !!S.lesson.code;
  const flow = flowOn();
  const keep = !!append && flow && U.flow && U.flow.parentNode === box;
  if (keep) {
    Array.from(U.flow.children).forEach(k => k.classList.add("hist"));
  } else {
    box.textContent = "";
    U.flow = null;
  }
  box.setAttribute("dir", !code && lay.lang === "ar" ? "rtl" : "ltr");
  box.setAttribute("lang", code ? "en" : lay.lang);
  if (box.parentElement) box.parentElement._after = () => flowScroll(true);
  let host = box;
  if (flow) {
    if (!U.flow) {
      U.flow = h("div", { class: "flow" });
      box.append(U.flow);
    }
    host = U.flow;
  }
  U.spans = [];
  const batch = document.createDocumentFragment();
  const fresh = [];
  let w = null;
  S.lesson.chars.forEach(ch => {
    if (!w) {
      w = h("span", { class: "w" });
      batch.append(w);
      fresh.push(w);
    }
    const sp = document.createElement("span");
    sp.textContent = ch === " " ? " " : ch;
    U.spans.push(sp);
    w.append(sp);
    if (ch === " ") w = null;
  });
  if (!code && lay.lang === "ar") {
    fresh.forEach(word => {
      const kids = Array.from(word.children);
      const body = kids.length && kids[kids.length - 1].textContent.trim() === "" ? kids.slice(0, -1) : kids;
      if (!body.length || !body.every(k => /^[!-~]$/.test(k.textContent))) return;
      const run = document.createElement("bdi");
      run.setAttribute("dir", "ltr");
      body.forEach(k => run.append(k));
      word.insertBefore(run, word.firstChild);
    });
  }
  for (let i = 0; i < U.spans.length; i++) paint(i);
  host.append(batch);
  flowScroll(true);
  caretLearn();
}

function flowScroll(force) {
  const f = U.flow;
  const l = S.lesson;
  if (!f || !l || !f.isConnected) return;
  const el = U.spans[Math.min(l.idx, U.spans.length - 1)];
  if (!el) return;
  const word = el.closest(".w") || el;
  if (!force && f._word === word) return;
  f._word = word;
  const lh = parseFloat(getComputedStyle(U.typer).lineHeight);
  if (!(lh > 0)) return;
  const fr = f.getBoundingClientRect();
  let y = Math.max(0, word.getBoundingClientRect().top - fr.top - lh);
  const hist = Array.from(f.querySelectorAll(".w.hist"));
  const over = Math.max(0, hist.length - 400);
  const doomed = new Set(hist.filter((x, i) => i < over || x.getBoundingClientRect().bottom - fr.top <= y - lh));
  if (doomed.size) {
    const stay = Array.from(f.children).find(k => !doomed.has(k));
    const before = stay ? stay.getBoundingClientRect().top : 0;
    doomed.forEach(x => x.remove());
    const after = stay ? stay.getBoundingClientRect().top : 0;
    y = Math.max(0, y - (before - after));
  }
  f.style.transform = "translateY(" + (-y).toFixed(1) + "px)";
}

function caretLearn() {
  const l = S.lesson;
  if (!U.typer || !l) return;
  if (U.flow) flowScroll();
  const el = l.done ? null : U.spans[l.idx];
  const inRun = !!(el && el.parentNode && el.parentNode.nodeName === "BDI");
  placeCaret(U.typer, el, !l.code && layoutInfo().lang === "ar" && !inRun);
}

function paint(i) {
  const l = S.lesson;
  const sp = U.spans[i];
  if (!sp) return;
  let c = l.chars[i] === " " ? "c sp" : "c";
  if (l.mark[i] === 1) c += " d";
  else if (l.mark[i] === 2) c += " x";
  else if (i === l.idx && !l.done) c += l.flag[i] ? " cur err" : " cur";
  sp.className = c;
}

function buildStrip() {
  const strip = document.getElementById("strip");
  if (!strip) return;
  strip.textContent = "";
  strip.hidden = false;
  strip.append(h("span", { class: "stripLabel" }, bilingual("Active keys", "المفاتيح النشطة")));
  const lid = S.settings.layout;
  const focus = S.lesson ? S.lesson.focus : null;
  const tr = learnTrack();
  if (U.kb) U.kb.root.querySelectorAll(".available").forEach(k => k.classList.remove("available"));
  trackActive(tr).forEach(ch => {
    const ref = layoutInfo().rev[ch];
    if (ref && U.kb?.keys[ref.code]) U.kb.keys[ref.code].classList.add("available");
    const st = statusOf(charStat(lid, ch, false), ch);
    let cls = "chip";
    if (ch === focus) cls += " f";
    else if (st === "steady") cls += " s";
    else if (st === "sparse") cls += " n";
    strip.append(h("button", {
      type: "button", class: cls,
      onclick: () => {
        S.keysUI.sel = ch;
        S.keysUI.tab = "kb";
        go("keys");
      }
    }, glyph(ch)));
  });
  const kk = trackK(tr);
  const ord = trackKeys(tr);
  if (kk < ord.length) strip.append(h("span", { class: "chip nx", lang: layoutInfo().lang, title: t("next.key"), "aria-label": t("next.key") + ": " + ord[kk] }, glyph(ord[kk])));
  strip.append(h("span", { class: "gap" }));
  const k = trackK(tr);
  strip.append(
    h("button", { type: "button", class: "step", "aria-label": t("step.less"), disabled: k <= (tr === "letters" ? 2 : 1), onclick: () => stepKeys(-1) }, "−"),
    h("button", { type: "button", class: "step", "aria-label": t("step.more"), disabled: k >= ord.length, onclick: () => stepKeys(1) }, "+")
  );
  seatGlyphs();
}

function stepKeys(d) {
  const tr = learnTrack();
  setTrackK(tr, trackK(tr) + d);
  newLesson();
  render();
}

function iso(x) {
  return "\u2068" + x + "\u2069";
}

function fill(str, o) {
  return str.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
}

function whyRaw(l) {
  const lid = S.settings.layout;
  const L = layoutData(lid);
  const fp = l.focusPair;
  const fpp = typeof fp === "string" && fp.length === 2 ? L.pairs[fp] : null;
  if (fpp && fpp.te > 0.5 && fpp.te / (fpp.te + (fpp.tc || 0) + 3) >= 0.15) return { kind: "pairSwap", fp, rate: fpp.te / (fpp.te + (fpp.tc || 0) + 3) };
  if (typeof fp === "string" && fp.length === 2 && L.pairs[fp] && L.pairs[fp].n >= 3) {
    const d = Math.round(model(lid).pexcess[fp] / 5) * 5;
    if (d >= 10) return { kind: "pairSlow", fp, d, ms: L.pairs[fp].m, n: L.pairs[fp].n };
  }
  if (!l.focus) return null;
  const ch = l.focus;
  const s = charStat(lid, ch, false);
  if (!s || s.n < S.derived.minS) return { kind: "new", ch, n: s ? s.n : 0 };
  const sk = skillOf(lid, ch, s);
  const usual = keyModel(lid, ch, s).expected;
  const d = Math.round((sk.ms - usual) / 5) * 5;
  const gate = gateOf(ch);
  const kind = sk.upper > gate ? "gate" : d >= 15 ? "slow" : sk.acc < S.derived.targetAcc ? "acc" : "steady";
  return { kind, ch, d, ms: sk.ms, usual, gate, acc: sk.acc, n: s.n };
}

function whyInfo() {
  const l = S.lesson;
  if (!l || l.code) return null;
  if (l.drill) return { text: bilingual("Pair: ", "الثنائي: ") + iso(l.drill), detail: bilingual("One round, then adaptive lessons.", "جولة واحدة، ثم دروس تكيفية.") };
  if (l.whyRaw === undefined) l.whyRaw = whyRaw(l);
  const r = l.whyRaw;
  if (!r) return null;
  const k = iso(r.ch || r.fp);
  if (r.kind === "pairSwap") return { text: fill(t("why.pair"), { a: iso(r.fp[1]), b: iso(r.fp[0]) }), detail: fill(t("why.detailSwap"), { k, rate: pct(r.rate) }) };
  if (r.kind === "gate") return { text: fill(t("why.focus"), { k }), detail: fill(t("why.detailGate"), { k, ms: nf(r.ms), gate: nf(r.gate), acc: pct(r.acc), n: nf(r.n) }) };
  if (r.kind === "pairSlow") return { text: fill(t("why.pair"), { a: iso(r.fp[1]), b: iso(r.fp[0]) }), detail: fill(t("why.detailPair"), { k, ms: nf(r.ms), n: nf(r.n) }) };
  if (r.kind === "new") return { text: fill(t("why.focus"), { k }), detail: fill(t("why.detailNew"), { k, n: nf(r.n) }) };
  return { text: fill(t("why.focus"), { k }), detail: fill(t("why.detail"), { k, ms: nf(r.ms), u: nf(r.usual), acc: pct(r.acc), n: nf(r.n) }) };
}

function updateWhy() {
  const el = document.getElementById("why");
  if (!el) return;
  const w = whyInfo();
  el.textContent = "";
  el.hidden = !w;
  if (!w) return;
  el.setAttribute("aria-expanded", S.whyOpen ? "true" : "false");
  el.append(icon("target"), w.text);
  if (S.whyOpen) el.append(h("span", { class: "whyd" }, w.detail));
}

function updateMeta() {
  const el = document.getElementById("result");
  if (!el) return;
  const r = S.lastResult;
  el.textContent = "";
  if (!r) return;
  if (U.struck) el.append(platePic(U.struck, 32));
  el.append(h("span", null, resultNodes(r)));
}

function updateMeter() {
  const el = document.getElementById("wordCount");
  const l = S.lesson;
  if (!el || !l) return;
  if (U.plate) U.plate.sync(l);
  if (!l.gaps) {
    l.gaps = new Uint16Array(l.chars.length + 1);
    for (let i = 0; i < l.chars.length; i++) l.gaps[i + 1] = l.gaps[i] + (l.chars[i] === " " ? 1 : 0);
  }
  const count = l.gaps[l.idx];
  if (el._lesson === l && el._count === count) return;
  el._lesson = l;
  el._count = count;
  const total = l.gaps[l.chars.length] + 1;
  el.replaceChildren(h("bdi", { dir: "ltr" }, h("strong", null, nf(count)), " / " + nf(total)), bilingual(" words", " كلمة"));
}

function updateLive() {
  updateMeter();
  const el = document.getElementById("live");
  if (!el) return;
  const l = S.lesson;
  if (!S.settings.liveWpm || !l || l.done || l.idx < 6 || !l.start) {
    el.textContent = "";
    return;
  }
  const mins = (performance.now() - l.start) / 60000;
  el.textContent = mins > 0 ? nf(((l.idx - 1) / 5) / mins) + " " + t("wpm") : "";
}

export {
  buildKeyboard, buildStrip, caretLearn, iso, paint, renderTyper, setHint, updateLive, updateMeta,
  updateWhy, whyInfo, whyRaw
};
