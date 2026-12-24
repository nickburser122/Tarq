import { S, bilingual, nf, t } from "../core/state.js";
import { claimLease, scheduleSave } from "../core/storage.js";
import { newCodeLesson } from "../engine/code.js";
import { startFromFirstKeys } from "../engine/order.js";
import { handleChar, needsEscConfirm } from "../engine/session.js";
import { layoutData } from "../engine/stats.js";
import { resetSession } from "../engine/sessionlen.js";
import { learnTrack, newLesson, trackList } from "../engine/tracks.js";
import { LAYOUT_BY_LANG } from "../data/layouts.js";
import { codeHooks, dropdown, stopCodeClock, updateClock } from "../features/code.js";
import { codeMode, freeHooks, newFreeLesson, renderPreview } from "../features/free.js";
import { scOnKey } from "../features/shortcuts.js";
import { extraToggles, startSteps, stepsOnKey } from "../features/steps.js";
import { backspaceLesson, produceChars, shiftAccount } from "../input/keys.js";
import { isShortcut } from "../input/modifiers.js";
import { U, go, h, icon, quietNote, render, startPlacement, typingFade, zenActive, zenEsc } from "./dom.js";
import { plate, workbench } from "./plate.js";
import { endSessionIfDue } from "./session.js";
import { seg } from "./stats.js";
import { setSetting } from "./settings.js";
import { onTestKey } from "./test.js";
import {
  buildKeyboard, buildStrip, caretLearn, paint, renderTyper, setHint, updateLive, updateMeta,
  updateWhy
} from "./typer.js";

function setTrack(v) {
  S.settings.learnTracks.active = v;
  scheduleSave();
  newLesson();
  render();
}

function trackBar() {
  const tr = learnTrack();
  const box = seg(trackList().map(v => ({ v, l: t("lt." + v) })), tr, setTrack);
  box.setAttribute("aria-label", t("lt.track"));
  const note = tr === "letters" ? null : t(tr === "digits" ? "lt.uses.digits." + S.settings.digitSource : "lt.uses." + tr);
  return h("div", { class: "tracks" }, box, note ? h("p", { class: "msg", id: "trnote" }, note) : null);
}

function lessonTools() {
  const st = S.settings;
  const lang = dropdown(["en", "ar"].map(v => ({ v, l: t("o.lang." + v) })), st.lang, v => {
    if (v === st.lang) return;
    U.memo[st.lang] = st.layout;
    setSetting("layout", U.memo[v] || LAYOUT_BY_LANG[v][0]);
    S.test = null;
    render();
  }, bilingual("Language", "اللغة"));
  lang.querySelector("button").prepend(icon("globe"));
  return h("div", { class: "lessonTools" }, lang, trackBar());
}

function lessonBench() {
  const reset = bilingual("New lesson", "درس جديد");
  U.plate = plate(212);
  return h("aside", { class: "bench", "aria-label": bilingual("This lesson", "هذا الدرس") }, U.plate.root, h("span", { id: "wordCount" }), h("span", { id: "result" }), h("div", { class: "benchrow" }, h("button", { class: "ibtn", type: "button", title: reset, "aria-label": reset, onclick: restartLesson }, icon("restart")), h("button", { class: "ibtn", type: "button", title: t("tool.zen"), "aria-label": t("tool.zen"), onclick: () => document.getElementById("zenbtn").click() }, icon("zen"))));
}

function lessonDock(fresh) {
  const st = S.settings;
  return h("div", { class: "dock" }, h("button", { type: "button", "aria-pressed": String(st.keyboard), onclick: () => { st.keyboard = !st.keyboard; scheduleSave(); render(); } }, icon("practice"), bilingual("Keyboard", "لوحة المفاتيح"), h("i")),
    h("button", { type: "button", onclick: () => { S.keysUI.tab = "progress"; go("keys"); } }, icon("stats"), bilingual("Progress", "التقدم")),
    h("button", { type: "button", onclick: () => fresh ? document.querySelector(".place").showModal() : startSteps() }, icon("book"), bilingual("First steps", "الخطوات الأولى")));
}

function renderPractice() {
  if (S.lesson && (S.lesson.code || S.lesson.free)) newLesson();
  U.typer = h("div", { class: "typer", id: "typer", tabindex: "0", role: "textbox", "aria-readonly": "true", "aria-label": t("a.typer") });
  const stage = h("div", { class: "stage", "data-focus": S.focused ? "1" : "0" },
    U.typer, h("div", { class: "fh" }, h("span", null, t("click"))));
  const kbwrap = h("div", { class: "kbwrap" + (S.settings.keyboard ? "" : " off") });
  const lidP = S.settings.layout;
  const LP = layoutData(lidP);
  const fresh = !LP.placed && !Object.keys(LP.chars).length && !S.data.lessons.some(l => l.lid === lidP);
  U.main.append(...[
    lessonTools(),
    h("div", { class: "cfg extras" }, ...extraToggles()),
    fresh ? h(
      "dialog",
      { class: "place", onkeydown: e => e.stopPropagation(), "aria-label": bilingual("First steps", "الخطوات الأولى") },
      h("button", { type: "button", class: "ibtn close", "aria-label": bilingual("Close", "إغلاق"), onclick: e => e.currentTarget.closest("dialog").close() }, icon("close")),
      workbench(),
      h("div", null, h("h2", null, bilingual("Where do you want to start?", "من أين تريد أن تبدأ؟")), h("div", { class: "choices" },
      h("button", { type: "button", class: "btn go", onclick: startSteps }, t(S.data.onboard === "steps" && S.data.onboardStep > 0 ? "fs.resume" : "fs.new")),
      h("button", { type: "button", class: "btn", onclick: () => {
        startFromFirstKeys();
        newLesson();
        render();
      } }, t("fs.first")),
      h("button", { type: "button", class: "btn", onclick: () => {
        S.data.onboard = "done";
        startPlacement();
      } }, t("fs.know")),
      h("span", { class: "msg" }, t("pl.note"))))) : null,
    h(
      "div",
      { class: "card pcard" },
      h("div", { class: "lessonHead" }, h("div", { class: "strip", id: "strip" })),
      stage,
      h("div", { class: "footline" }, h("button", { type: "button", class: "why", id: "why", hidden: true, "aria-expanded": "false", onmousedown: e => e.preventDefault(), onclick: () => {
        S.whyOpen = !S.whyOpen;
        updateWhy();
      } }),
      h("span", { id: "live", class: "live" }))
    ),
    lessonBench(),
    kbwrap, lessonDock(fresh)
  ].filter(Boolean));
  const hw = hwNote();
  if (hw) U.main.prepend(hw);
  U.kb = buildKeyboard({});
  kbwrap.append(U.kb.root);
  buildStrip();
  renderTyper();
  updateMeta();
  updateWhy();
  updateLive();
  setHint();
}

const hooks = {
  painted(i, j) {
    paint(i);
    paint(j);
    caretLearn();
    setHint();
    updateLive();
  },
  finished() {
    if (U.plate) U.struck = U.plate.marks();
    if (endSessionIfDue(newLesson)) return;
    newLesson();
    if (U.typer) {
      renderTyper(zenActive());
      buildStrip();
      updateMeta();
      updateWhy();
      updateLive();
      setHint();
    }
  }
};

function setFocused(v) {
  S.focused = v;
  const st = document.querySelector(".stage");
  if (st) st.setAttribute("data-focus", v ? "1" : "0");
}

function restartLesson() {
  if (U.typer && !U.typer.isConnected) {
    resetSession();
    if (S.view === "practice") newFreeLesson();
    else if (S.view === "code") newCodeLesson();
    else newLesson();
    render();
    return;
  }
  if (S.view === "practice" && !codeMode()) {
    newFreeLesson();
    if (U.typer) {
      renderTyper();
      renderPreview();
      setHint();
    }
    return;
  }
  if (codeMode()) {
    stopCodeClock();
    if (S.view === "practice") newFreeLesson();
    else newCodeLesson();
    if (U.typer) renderTyper();
    updateClock();
    return;
  }
  newLesson();
  if (U.typer) {
    renderTyper();
    buildStrip();
    updateWhy();
    updateLive();
    setHint();
  }
}

function noteHardware() {
  if (S.data.hw) return;
  S.data.hw = true;
  scheduleSave();
  const note = document.querySelector(".hwnote");
  if (note) note.remove();
}

function hwNote() {
  if (S.data.hw || !window.matchMedia) return null;
  if (!window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(max-width: 520px)").matches) return null;
  return h("p", { class: "hwnote", role: "note" }, t("hw"));
}

function zenToggleKey(e) {
  if ((e.key !== "z" && e.key !== "Z") || isShortcut(e) || S.focused) return false;
  if (["learn", "practice", "test", "code"].indexOf(S.view) < 0) return false;
  const first = S.view === "test" ? (S.test && S.test.strokes === 0 && S.test.words[0] ? S.test.words[0][0] : null) : (S.lesson && S.lesson.idx === 0 && !S.lesson.done ? S.lesson.chars[0] : null);
  if (first == null) return false;
  return first !== "z" && first !== "Z";
}

function onKeyDown(e) {
  if (typeof e.key !== "string") return;
  if (e.key === "Tab") U.tabbed = true;
  if ((S.view === "settings" || S.view === "keys") && e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const box = e.target;
    e.preventDefault();
    if (box && box.tagName === "INPUT" && box.value) {
      box.value = "";
      box.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    go(S.back || "learn");
    return;
  }
  if (zenToggleKey(e)) {
    e.preventDefault();
    S.settings.zen = !S.settings.zen;
    scheduleSave();
    render();
    return;
  }
  if (S.view === "shortcuts" || S.view === "steps" || S.view === "learn" || S.view === "practice" || S.view === "test" || S.view === "code") claimLease();
  if (S.view === "shortcuts") {
    scOnKey(e);
    return;
  }
  if (S.view === "steps") {
    stepsOnKey(e);
    return;
  }
  if (S.view !== "learn" && S.view !== "practice" && S.view !== "test" && S.view !== "code") return;
  const tg = e.target;
  if (tg && (tg.tagName === "INPUT" || tg.tagName === "SELECT" || tg.tagName === "TEXTAREA")) return;
  if (U.tabbed && (e.key === " " || e.key === "Enter") && tg && (tg.tagName === "BUTTON" || tg.tagName === "SUMMARY" || tg.tagName === "A" || tg.tagName === "LABEL")) return;
  if (e.key.length === 1) U.tabbed = false;
  if (S.view === "test") {
    onTestKey(e);
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    if (zenActive()) {
      zenEsc();
      return;
    }
    if (S.view === "learn" && needsEscConfirm(S.lesson)) {
      const now = performance.now();
      if (!(U.escAt && now - U.escAt < 2000)) {
        U.escAt = now;
        quietNote("lt.escAsk");
        return;
      }
    }
    U.escAt = 0;
    restartLesson();
    return;
  }
  if (isShortcut(e)) return;
  if (e.key === "Backspace") {
    e.preventDefault();
    backspaceLesson();
    return;
  }
  const out = produceChars(e);
  if (!out) return;
  noteHardware();
  if (!S.focused) setFocused(true);
  if (document.activeElement && document.activeElement.tagName === "BUTTON") document.activeElement.blur();
  e.preventDefault();
  if (e.repeat) return;
  shiftAccount(e);
  typingFade();
  const ts = e.timeStamp || performance.now();
  for (const ch of out.split("")) handleChar(ch, ts, codeMode() ? codeHooks : S.view === "practice" ? freeHooks : hooks);
}

export { hooks, hwNote, noteHardware, onKeyDown, renderPractice, setFocused };
