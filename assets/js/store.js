// Learner progress, kept in this browser (localStorage). Export/import as JSON for backup or assessor review.
const KEY = "trcn-cpd-v1";

function safeRead() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
let state = Object.assign({ profile: {}, stage: "Beginner", lang: "ha", modules: {} }, safeRead());

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable: keep in memory */ }
  window.dispatchEvent(new CustomEvent("trcn:store"));
}

export const store = {
  get: () => state,
  stage: () => state.stage || "Beginner",
  setStage(s) { state.stage = s; save(); },
  lang: () => state.lang || "ha",
  setLang(l) { state.lang = l; save(); },
  profile: () => state.profile || {},
  setProfile(p) { state.profile = Object.assign({}, state.profile, p); save(); },
  mod(id) { return (state.modules[id] = state.modules[id] || { visited: false, sections: {}, acts: {}, pauses: {}, quiz: {}, signoff: {} }); },
  touch(id, section) { const m = this.mod(id); m.visited = true; if (section) m.sections[section] = true; save(); },
  setAct(id, code, patch) { const m = this.mod(id); m.acts[code] = Object.assign({}, m.acts[code], patch); save(); },
  setPause(id, key, patch) { const m = this.mod(id); m.pauses[key] = Object.assign({}, m.pauses[key], patch); save(); },
  setQuiz(id, i, patch) { const m = this.mod(id); m.quiz[i] = Object.assign({}, m.quiz[i], patch); save(); },
  setSignoff(id, patch) { const m = this.mod(id); m.signoff = Object.assign({}, m.signoff, patch); save(); },
  quizScore(id, total) {
    const q = this.mod(id).quiz; if (!total) return null;
    const marked = Object.values(q).filter(x => x.result);
    if (marked.length < total) return null;
    return Math.round(100 * marked.filter(x => x.result === "right").length / total);
  },
  status(id, module) {
    const m = state.modules[id];
    if (!m || !m.visited) return "new";
    const stage = this.stage();
    const order = ["Beginner", "Proficient", "Mentor", "Distinguished"];
    const needed = (module?.activities || []).filter(a => order.indexOf(a.stage) <= order.indexOf(stage));
    const actsDone = needed.every(a => m.acts[a.code]?.done);
    const score = this.quizScore(id, module?.quiz?.length);
    return actsDone && score !== null && score >= 80 ? "done" : "started";
  },
  export() { return JSON.stringify(state, null, 2); },
  import(json) { state = Object.assign({ modules: {} }, JSON.parse(json)); save(); },
  reset() { state = { profile: {}, stage: "Beginner", lang: "ha", modules: {} }; save(); }
};
