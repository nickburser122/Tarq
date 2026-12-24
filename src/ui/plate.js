import { h } from "./dom.js";

const TAU = Math.PI * 2;

function layout(n) {
  const rings = Math.max(1, Math.round(Math.sqrt(n / 3)));
  const at = [];
  let left = n;
  for (let k = 0; k < rings; k++) {
    const count = k === rings - 1 ? left : Math.min(left, Math.round((n * (2 * k + 1)) / (rings * rings)));
    const rad = (k + 0.5) / rings;
    for (let i = 0; i < count; i++) {
      const a = k * 0.61 - Math.PI / 2 + (TAU * i) / count;
      at.push([Math.cos(a) * rad, Math.sin(a) * rad, a]);
    }
    left -= count;
  }
  return { at, r: Math.min(0.27, 0.46 / rings) };
}

function tones() {
  const css = getComputedStyle(document.documentElement);
  const get = k => css.getPropertyValue(k).trim() || "#888888";
  return {
    hi: get("--m-hi"), mid: get("--m-mid"), lo: get("--m-lo"),
    dentLo: get("--d-lo"), dentHi: get("--d-hi"), missLo: get("--x-lo"), missHi: get("--x-hi")
  };
}

function plate(size) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = h("canvas", { width: Math.round(size * dpr), height: Math.round(size * dpr) });
  const spark = h("i", { class: "strike" });
  const root = h("div", { class: "plate", "aria-hidden": "true" }, canvas, spark);
  const ctx = canvas.getContext("2d");
  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mid = canvas.width / 2;
  const outer = mid * 0.98;
  const inner = outer * 0.87;
  let marks = new Uint8Array(0);
  let geo = layout(1);
  let tone = null;
  let lesson = null;
  let seen = 0;

  const disc = (r, from, to, teeth) => {
    const g = ctx.createLinearGradient(mid - r * 0.7, mid - r * 0.7, mid + r * 0.7, mid + r * 0.7);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    ctx.fillStyle = g;
    ctx.beginPath();
    if (teeth) {
      const steps = teeth * 8;
      for (let i = 0; i < steps; i++) {
        const a = (TAU * i) / steps;
        const d = r * (0.985 + 0.015 * Math.cos(a * teeth));
        ctx.lineTo(mid + Math.cos(a) * d, mid + Math.sin(a) * d);
      }
      ctx.closePath();
    } else ctx.arc(mid, mid, r, 0, TAU);
    ctx.fill();
  };

  const dent = i => {
    const p = geo.at[i];
    if (!p) return;
    const miss = marks[i] === 2;
    const r = geo.r * inner;
    const x = mid + p[0] * inner;
    const y = mid + p[1] * inner;
    const g = ctx.createLinearGradient(x - r * 0.75, y - r * 0.75, x + r * 0.75, y + r * 0.75);
    g.addColorStop(0, miss ? tone.missLo : tone.dentLo);
    g.addColorStop(0.55, miss ? tone.missHi : tone.mid);
    g.addColorStop(1, miss ? tone.missHi : tone.dentHi);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, miss ? r * 0.6 : r, miss ? p[2] : 0, 0, TAU);
    ctx.fill();
  };

  const paint = () => {
    tone = tones();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    disc(outer, tone.hi, tone.lo, size >= 100 ? 64 : 0);
    disc(outer * 0.945, tone.lo, tone.hi);
    disc(outer * 0.93, tone.hi, tone.mid);
    const guide = Math.max(0.5, dpr * 0.75);
    for (let i = 0; i < marks.length; i++) {
      if (marks[i]) {
        dent(i);
        continue;
      }
      const p = geo.at[i];
      ctx.fillStyle = tone.dentLo;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(mid + p[0] * inner, mid + p[1] * inner, guide, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  };

  const flash = i => {
    const p = geo.at[i];
    if (calm || !p || !spark.animate) return;
    spark.style.left = 50 + p[0] * 42.6 + "%";
    spark.style.top = 50 + p[1] * 42.6 + "%";
    spark.animate(
      [{ opacity: 0.9, transform: "translate(-50%,-50%) scale(.5)" }, { opacity: 0, transform: "translate(-50%,-50%) scale(1.9)" }],
      { duration: 300, easing: "cubic-bezier(.2,.7,.3,1)" }
    );
  };

  const show = next => {
    marks = Uint8Array.from(next);
    geo = layout(Math.max(1, marks.length));
    paint();
  };

  const sync = l => {
    if (l !== lesson) {
      lesson = l;
      seen = 0;
      show(new Uint8Array(l.chars.length));
    }
    if (l.idx === seen) return;
    if (l.idx === seen + 1) {
      marks[seen] = l.flag[seen] ? 2 : 1;
      dent(seen);
      flash(seen);
    } else {
      for (let i = 0; i < marks.length; i++) marks[i] = i < l.idx ? (l.flag[i] ? 2 : 1) : 0;
      paint();
    }
    seen = l.idx;
  };

  root._repaint = paint;
  return { root, show, sync, marks: () => marks.slice() };
}

function platePic(marks, size) {
  const p = plate(size);
  p.show(marks);
  return p.root;
}

function repaintPlates() {
  document.querySelectorAll(".plate").forEach(p => p._repaint && p._repaint());
}

function strokeMarks(log) {
  const out = [];
  let bad = 0;
  for (let i = 0; i < log.length - 1 && out.length < 600; i++) {
    out.push(log[i][3] > bad ? 2 : 1);
    bad = log[i][3];
  }
  return out;
}

function lessonMarks(rec) {
  const n = Math.max(1, Math.min(260, Math.round(rec.n) || 1));
  const out = new Uint8Array(n).fill(1);
  let miss = Math.min(n, Math.round((1 - rec.acc) * n));
  let seed = (Math.floor(rec.ts / 1000) >>> 0) || 1;
  while (miss > 0) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    let i = seed % n;
    while (out[i] === 2) i = (i + 1) % n;
    out[i] = 2;
    miss--;
  }
  return out;
}

const HAMMER = '<svg viewBox="0 0 210 260" class="hammer" focusable="false"><path class="wood" d="M100 70C99 122 97 176 93 232q-1 14 15 14t15-14C120 176 119 122 118 70Z"/><path class="grain" d="M106 96c-1 46-2 88-4 132M112 104c1 40 2 76 3 116"/><path class="steel" d="M31 26h21q6 0 6 6v50q0 6-6 6H31q-6 0-6-6V32q0-6 6-6Z"/><path class="steel lo" d="M58 38h24v38H58Z"/><path class="steel" d="M81 30h50l54 23q7 4 0 8l-54 23H81Z"/><path class="shine" d="M32 34v46M88 38h41l42 18"/><path class="wood" d="M100 22h18v9h-18Z"/></svg>';

function workbench() {
  const marks = new Uint8Array(108);
  marks.fill(1, 0, 73);
  marks[31] = 2;
  marks[58] = 2;
  const tool = h("div", { class: "tool" });
  tool.innerHTML = HAMMER;
  return h("div", { class: "workbench", "aria-hidden": "true" }, platePic(marks, 260), tool);
}

export { lessonMarks, plate, platePic, repaintPlates, strokeMarks, workbench };
