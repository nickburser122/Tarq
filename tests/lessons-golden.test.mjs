import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { S, base, fresh, stats, tracks } from "./helpers.mjs";

const LID = "en-qwerty";
const LETTERS = "abcdefghijklmnopqrstuvwxyz ".split("");
const EXPECTED = [
  "b47f1e0322315113",
  "f5b9da6065dbaaeb",
  "d864d5bac90cc9ed",
  "34c3620a43c52036",
  "a47b92a32f78960e",
  "4adc2bd593ca0bb5",
  "a203253f24638ade",
  "2afda68890571e36",
  "202fca99280859ef",
  "a99e91f109559143",
  "5be5d552ae2d5857",
  "6865661bdad29da8"
];

const NOW = 1700000000000;

function lessonsFor(k, seed) {
  const realNow = Date.now;
  Date.now = () => NOW;
  try {
    return lessonsAt(k, seed);
  } finally {
    Date.now = realNow;
  }
}

function lessonsAt(k, seed) {
  fresh(LID, { text: seed === 3 ? "auto" : "real", wordLevel: seed === 2 ? "wide" : "balanced" });
  base.seedRng(seed * 100 + k);
  stats.layoutData(LID).k = k;
  LETTERS.forEach(c => {
    const s = stats.charStat(LID, c, true);
    s.n = 40;
    s.a = 40;
    s.e = 2;
    s.t = Array.from({ length: 30 }, () => 150 + base.rnd() * 350);
    s.o = Array.from({ length: 30 }, () => (base.rnd() < 0.07 ? 1 : 0));
    s.ls = Date.now() - 86400000 * (1 + Math.floor(base.rnd() * 20));
  });
  const L = stats.layoutData(LID);
  const top = "etaoinshrdl".split("");
  top.forEach((a, i) => top.forEach((b, j) => {
    if (i !== j && (i + j) % 3 === 0) L.pairs[a + b] = { m: 200 + ((i * 37 + j * 11) % 300), n: 12 };
  }));
  const out = [];
  for (let i = 0; i < 4; i++) {
    tracks.newLesson();
    out.push(S.lesson.chars.join(""));
  }
  return crypto.createHash("sha1").update(out.join("|")).digest("hex").slice(0, 16);
}

test("lesson text for fixed data and seeds does not change", () => {
  const got = [];
  for (const k of [3, 8, 15, 26]) {
    for (const seed of [1, 2, 3]) got.push(lessonsFor(k, seed));
  }
  assert.deepEqual(got, EXPECTED);
});
