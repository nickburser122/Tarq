import { S } from "../core/state.js";

const recallBooks = new Map();

function recallBook(track) {
  const key = S.settings.layout + ":" + track;
  if (recallBooks.owner !== S.data) {
    recallBooks.clear();
    recallBooks.owner = S.data;
  }
  if (!recallBooks.has(key)) recallBooks.set(key, { round: 0, items: new Map() });
  return recallBooks.get(key);
}

function rememberTransitions(l) {
  const book = recallBook(l.track || "letters");
  book.round++;
  const samples = [];
  const times = [];
  for (let i = 1; i < l.chars.length; i++) {
    const pair = l.chars[i - 1] + l.chars[i];
    if (pair.includes(" ") || l.flag[i - 1]) continue;
    const dt = l.cts[i] - l.cts[i - 1];
    const valid = l.cts[i - 1] > 0 && dt >= 35 && dt < 1400;
    if (!valid && !l.flag[i]) continue;
    if (!l.flag[i]) times.push(dt);
    samples.push({ pair, dt, miss: !!l.flag[i] });
  }
  const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)] || 0;
  const mid = median(times);
  const spread = median(times.map(x => Math.abs(x - mid)));
  const limit = Math.max(mid * 1.65, mid + 3 * spread, mid + 85);
  const scores = new Map();
  for (const { pair, dt, miss } of samples) {
    const cost = miss ? 3 : times.length >= 8 && dt > limit ? Math.min(2, dt / limit) : 0;
    scores.set(pair, Math.max(scores.get(pair) || 0, cost));
  }
  for (const [pair, cost] of scores) {
    const prev = book.items.get(pair);
    if (cost) book.items.set(pair, { weight: cost + (prev ? prev.weight * 0.5 : 0), gap: 1, due: book.round });
    else if (prev && book.round > prev.due) {
      if (prev.gap >= 4) book.items.delete(pair);
      else book.items.set(pair, { weight: prev.weight * 0.75, gap: prev.gap * 2, due: book.round + prev.gap * 2 - 1 });
    }
  }
  for (const [pair, x] of book.items) if (book.round - x.due > 8) book.items.delete(pair);
}

function weaveLesson(words, tr, b) {
  const book = recallBook(tr);
  const due = Array.from(book.items).filter(([, x]) => x.due <= book.round).sort((a, b2) => b2[1].weight - a[1].weight);
  const pool = words.map((w, i) => ({ w, i }));
  const slots = new Map();
  const targets = new Set();
  const n = words.length;
  const plans = due.map(([pair]) => pair).concat(b.focusPair || []).filter(Boolean);
  for (const pair of plans) {
    if (targets.has(pair) || targets.size >= Math.min(2, Math.floor(n / 8))) continue;
    const options = pool.filter(x => x.w.includes(pair)).sort((a, b2) => a.w.length - b2.w.length);
    if (options.length < 2) continue;
    const first = options[0];
    const second = options.slice().reverse().find(x => x.w !== first.w);
    if (!second) continue;
    const k = targets.size;
    slots.set(1 + k * 2, first);
    slots.set(Math.floor(n * (k ? 0.84 : 0.58)), second);
    targets.add(pair);
    pool.splice(pool.indexOf(first), 1);
    pool.splice(pool.indexOf(second), 1);
  }
  const result = [];
  const last = new Map();
  const costs = new Map();
  const cost = w => {
    const known = costs.get(w);
    if (known !== undefined) return known;
    let score = w.length * 0.24;
    for (let j = 1; j < w.length; j++) score += book.items.get(w.slice(j - 1, j + 1))?.weight || 0;
    costs.set(w, score);
    return score;
  };
  const avg = words.reduce((s, w) => s + cost(w), 0) / n;
  let load = 0;
  for (let i = 0; i < n; i++) {
    let pick = slots.get(i);
    let best = Infinity;
    if (!pick) {
      for (const x of pool) {
        const w = x.w;
        const prev = result[i - 1] || "";
        let p = Math.abs(x.i - i) * 0.038 + Math.max(0, load + cost(w) - 2 * avg) * 0.7;
        if (!i) p += cost(w);
        if (prev[0] === w[0]) p += 0.7;
        if (prev === w || slots.get(i + 1)?.w === w) p += 40;
        if (last.has(w)) p += 8 / (i - last.get(w));
        for (const pair of targets) if (w.includes(pair) && (prev.includes(pair) || slots.get(i + 1)?.w.includes(pair))) p += 3;
        if (b.focus && i > 1 && result.slice(-2).every(y => y.includes(b.focus) === w.includes(b.focus))) p += 1.5;
        if (p < best) {
          pick = x;
          best = p;
        }
      }
    }
    if (!slots.has(i)) pool.splice(pool.indexOf(pick), 1);
    result.push(pick.w);
    last.set(pick.w, i);
    load = cost(pick.w);
  }
  return result;
}

export { recallBook, rememberTransitions, weaveLesson };
