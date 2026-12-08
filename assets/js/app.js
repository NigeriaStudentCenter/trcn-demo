import { marked } from "../vendor/marked.esm.js";
import DOMPurify from "../vendor/purify.es.mjs";
import { store } from "./store.js";
import { tiltAll } from "./tilt.js";
import { createClassroom2D } from "./classroom2d.js";
import { lite } from "./lite.js";
import { preHowto, mountAll } from "./howto.js";
import { askTutor, feedback, gradeQuiz, aiOnline } from "./ai.js";
import { lms } from "./lms.js";
import * as tts from "./voice.js";

const CFG = window.TRCN_CONFIG || {};
const STAGES = ["Beginner", "Proficient", "Mentor", "Distinguished"];
const LEAD_STAGE_BLURB = {
  Beginner: "Core leadership duties, with appropriate guidance",
  Proficient: "Works independently and achieves agreed outcomes",
  Mentor: "Coaches and develops colleagues and other leaders",
  Distinguished: "Innovative leadership with impact beyond the school"
};
const STAGE_BLURB = {
  Beginner: "New to the standard: shows it in their own classroom",
  Proficient: "Secure, consistent practice with evidence of impact",
  Mentor: "Supports, trains and guides colleagues",
  Distinguished: "Leads at school, state or national level"
};
const DOMAIN_ACCENT = ["#34d399", "#38bdf8", "#fbbf24", "#c084fc", "#fb7185"];
const DOMAIN_ICON = ["📘", "🧑🏾‍🏫", "⚖️", "🎓", "🌱"];
const LEAD_ICON = ["🚀", "📚", "⚙️", "🤝", "🌱"];
const NUM_WORD = ["zero", "one", "two", "three", "four", "five", "six"];
// Two courses share the platform: Teaching standards (ids "1.1") and School Leadership (ids "L1.1").
const TRACKS = {
  teaching: { url: () => CFG.dataUrl || "content/modules.json", label: "Teaching",
    eyebrow: "TRCN Professional Standards · 2026 edition", h1: "Grow as a teacher, <span>standard by standard.</span>",
    who: "Nigerian teachers", std: "TRCN Professional Standards for the Teaching Profession" },
  leadership: { url: () => CFG.leadershipUrl || "content/leadership.json", label: "Leadership",
    eyebrow: "TRCN School Leadership Standards · 2026 edition", h1: "Grow as a school leader, <span>standard by standard.</span>",
    who: "head teachers, principals and aspiring school leaders", std: "TRCN Professional Standards for School Leadership" },
};
const trackOf = id => /^L/i.test(id || "") ? "leadership" : "teaching";
let TRACK = (() => { try { return localStorage.getItem("trcn-track") === "leadership" ? "leadership" : "teaching"; } catch { return "teaching"; } })();
const DATAS = {};
const domainIcon = i => (TRACK === "leadership" ? LEAD_ICON : DOMAIN_ICON)[i] || "";
const LANGS = { ha: "Hausa", yo: "Yoruba", ig: "Igbo" };
const SEC_ICONS = ["", "🎯", "✅", "📖", "🇳🇬", "🛠️", "🎬", "🧾", "🧠", "✍️"];

let DATA = null, bg = null, currentModule = null, classroom = null, tutorHistory = [];
const app = document.getElementById("app");

// ---------- learning in Hausa, Yoruba or Igbo ----------
// Translations live in content/i18n/<lang>/<course>/<id>.json as { strings: { "path": "text" } }, one file per
// module or SKE part, loaded only when needed. Long markdown is split into "path~0", "path~1" … and rejoined here.
// English is the master edition; a translation that is missing (or a string missing from it) falls back to English.
const LEARN = { en: "English", ha: "Hausa", yo: "Yorùbá", ig: "Igbo" };
const SPEECH = { en: "en-NG", ha: "ha-NG", yo: "yo-NG", ig: "ig-NG" };
const TR = {};             // "<lang>/<course>/<id>" -> strings | null (not translated yet)
const trKey = (course, id) => `${store.learn()}/${course}/${id}`;
async function loadTr(course, id) {
  const k = trKey(course, id);
  if (k in TR) return TR[k];
  try {
    const r = await fetch(`content/i18n/${k}.json`);
    TR[k] = r.ok ? (await r.json()).strings : null;
  } catch { TR[k] = null; }
  return TR[k];
}
function overlay(obj, strings) {
  if (!strings) return obj;
  const out = structuredClone(obj), joined = {};
  for (const [k, v] of Object.entries(strings)) {
    const m = k.match(/^(.*)~(\d+)$/);
    if (m) { (joined[m[1]] = joined[m[1]] || [])[+m[2]] = v; continue; }
    setPath(out, k, v);
  }
  for (const [k, parts] of Object.entries(joined)) if (parts.every(x => typeof x === "string")) setPath(out, k, parts.join(""));
  return out;
}
function setPath(o, path, v) {
  const ks = path.split("."); let cur = o;
  for (let i = 0; i < ks.length - 1; i++) { cur = cur?.[ks[i]]; if (cur == null) return; }
  if (cur && typeof cur[ks.at(-1)] === "string") cur[ks.at(-1)] = v;
}
// Returns the translated item if it is ready; otherwise starts loading it and calls rerender when it arrives.
function localized(course, id, obj, rerender) {
  if (store.learn() === "en") return { obj, state: "en" };
  const k = trKey(course, id);
  if (!(k in TR)) { loadTr(course, id).then(() => { if (TR[k] !== undefined) rerender(); }); return { obj, state: "loading" }; }
  return TR[k] ? { obj: overlay(obj, TR[k]), state: "draft" } : { obj, state: "missing" };
}
function langBanner(state) {
  const L = LEARN[store.learn()];
  if (state === "en") return "";
  if (state === "loading") return `<div class="lang-banner no-print">🌐 Loading the ${L} version…</div>`;
  if (state === "missing") return `<div class="lang-banner no-print">🌐 This part is not translated into ${L} yet, so it is shown in English. <button class="link-btn" data-learn="en">Switch to English</button></div>`;
  return `<div class="lang-banner draft no-print">🌐 <b>${L}</b> · draft translation, under review by language experts. If anything is unclear, the English is the official version. <button class="link-btn" data-learn="en">Read in English</button></div>`;
}
const UI = {
  play: { en: "▶ Play", ha: "▶ Kunna", yo: "▶ Bẹ̀rẹ̀", ig: "▶ Malite" },
  pause: { en: "⏸ Pause", ha: "⏸ Dakata", yo: "⏸ Dúró", ig: "⏸ Kwụsị" },
  pp: { en: "Pause point", ha: "Wurin tsayawa", yo: "Ibi ìdúró", ig: "Ebe nkwụsị" },
  think: { en: "stop and think", ha: "tsaya ka yi tunani", yo: "dúró kí o ronú", ig: "kwụsị ma chee echiche" },
  model: { en: "Reveal model response", ha: "Nuna amsar misali", yo: "Fi ìdáhùn àpẹẹrẹ hàn", ig: "Gosi azịza ihe nlereanya" },
  modelH: { en: "Model response.", ha: "Amsar misali.", yo: "Ìdáhùn àpẹẹrẹ.", ig: "Azịza ihe nlereanya." },
  go: { en: "Continue ▶", ha: "Ci gaba ▶", yo: "Tẹ̀síwájú ▶", ig: "Gaa n'ihu ▶" },
  typeFirst: { en: "Type your answer before revealing the model response…", ha: "Rubuta amsarka kafin ka buɗe amsar misali…", yo: "Kọ ìdáhùn rẹ kí o tó ṣí ìdáhùn àpẹẹrẹ…", ig: "Dee azịza gị tupu ị meghee azịza ihe nlereanya…" },
  scene: { en: "Scene", ha: "Fage", yo: "Ìran", ig: "Ihe nkiri" },
  subs: { en: "Subtitles", ha: "Rubutun ƙasa", yo: "Àkọlé", ig: "Ndepụta okwu" },
  noVoice: { en: "This device has no voice for this language, so the simulation shows subtitles only.", ha: "Wannan na'ura ba ta da muryar wannan harshe, don haka za a nuna rubutu kawai.", yo: "Ẹ̀rọ yìí kò ní ohùn fún èdè yìí, nítorí náà àkọlé nìkan ni yóò hàn.", ig: "Ngwaọrụ a enweghị olu maka asụsụ a, ya mere ọ ga-egosi naanị ndepụta okwu." },
};
const ui = k => UI[k][store.learn()] || UI[k].en;
function bindLearnLinks(root = app) {
  $$("[data-learn]", root).forEach(b => b.onclick = () => setLearn(b.dataset.learn));
}
function setLearn(l) { store.setLearn(l); const sel = $("#learnSelect"); if (sel) sel.value = l; document.documentElement.lang = l === "en" ? "en" : l; route(); }

// ---------- helpers ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const md = s => DOMPurify.sanitize(marked.parse(preHowto(s)));
const stageIdx = s => STAGES.indexOf(s);
const upTo = s => STAGES.slice(0, stageIdx(s) + 1);
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const debounce = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const hasModule = id => !!DATA.modules[id];

function reveal() {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
  $$(".reveal", app).forEach(el => io.observe(el));
}
function setNav(key) { $$("#mainnav a").forEach(a => a.classList.toggle("active", a.dataset.nav === key)); }
function domainProgress(d) {
  const mods = d.modules.filter(m => hasModule(m.id));
  if (!mods.length) return 0;
  return Math.round(100 * mods.filter(m => store.status(m.id, DATA.modules[m.id]) === "done").length / mods.length);
}

// ---------- views ----------
function viewHome() {
  setNav("home"); bg.setMode("hero");
  const total = DATA.domains.reduce((n, d) => n + d.modules.length, 0);
  const T = TRACKS[TRACK], other = TRACK === "teaching" ? "leadership" : "teaching", nd = DATA.domains.length;
  app.innerHTML = `
  <section class="hero"><div class="wrap hero-inner">
    <div>
      <span class="eyebrow">${T.eyebrow}</span>
      <h1>${T.h1}</h1>
      <p class="lead">An interactive CPD course for ${T.who}: ${total} modules across the ${NUM_WORD[nd] || nd} domains of the ${T.std}, with video simulations, an Online Tutor, and an assessor sign-off for every standard.</p>
      <div class="hero-cta">
        <a class="btn btn-primary" href="#/domains">Start the course →</a>
        <a class="btn" href="#/dashboard">Set up my profile</a>
      </div>
      <div class="stats">
        <div class="stat"><b>${total}</b><span>modules</span></div>
        <div class="stat"><b>${nd}</b><span>domains</span></div>
        <div class="stat"><b>4</b><span>career stages</span></div>
        <div class="stat"><b>4</b><span>languages</span></div>
      </div>
    </div>
    <div class="hero-card tilt">
      <h3>Choose your career stage</h3>
      <p class="muted small">Every module adapts its outcomes, activities and evidence to the stage you are working towards.</p>
      <div class="stage-ladder">
        ${STAGES.map(s => `<div class="rung" data-stage="${s}" style="cursor:pointer"><i style="color:var(--c);background:var(--c)"></i><div><b>${s}</b><small>${(TRACK === "leadership" ? LEAD_STAGE_BLURB : STAGE_BLURB)[s]}</small></div></div>`).join("")}
      </div>
    </div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="section-head reveal"><div><h2>${(NUM_WORD[nd] || String(nd)).replace(/^./, c => c.toUpperCase())} domains, one professional journey</h2><p class="muted">Each domain is a set of modules, one for each TRCN standard.</p></div><a class="btn" href="#/domains">See all modules</a></div>
    <div class="grid grid-4">${DATA.domains.map(domainCard).join("")}</div>
    <a class="card track-promo reveal" href="#/track/${other}"><span class="eyebrow">Also on this site</span><h3>${other === "leadership" ? "School Leadership Standards CPD" : "Teaching Standards CPD"} →</h3><p class="muted small">${other === "leadership" ? "33 modules for head teachers, principals and aspiring leaders, across the five TRCN school leadership domains." : "72 modules for classroom teachers, across the four domains of the TRCN teaching standards."}</p></a>
  </div></section>

  <section class="section"><div class="wrap">
    <h2 class="reveal">How every module works</h2>
    <div class="grid grid-3" style="margin-top:1.2rem">
      ${[
        ["🎯", "The standard, by stage", "See exactly what TRCN expects at Beginner, Proficient, Mentor and Distinguished, and the outcomes for your stage."],
        ["🇳🇬", "Nigerian examples", "Real classroom situations from Kano to Lagos, Enugu to Maiduguri: large classes, multigrade schools, and more."],
        ["🛠️", "Practical activities", "Tasks you do in your own classroom, with space to record evidence as you go."],
        ["🎬", "3D video simulations", "Step into a 3D classroom, follow the script, and stop at pause points to answer and compare with a model response."],
        ["🧠", "Knowledge check + Online Tutor", "Answer the questions, get feedback, and ask the Online Tutor anything about the module."],
        ["✍️", "Assessor sign-off", "A printable sign-off sheet, pre-filled from your work, for your assessor to sign."]
      ].map(([i, t, d]) => `<div class="card feature reveal"><div class="ico">${i}</div><div><h3>${t}</h3><p class="muted small">${d}</p></div></div>`).join("")}
    </div>
  </div></section>`;
  $$(".rung", app).forEach(r => r.onclick = () => { store.setStage(r.dataset.stage); syncStage(); location.hash = "#/domains"; });
  tiltAll(app); reveal();
}

function domainCard(d, i) {
  const p = domainProgress(d);
  return `<a class="card tilt domain-card reveal" style="--accent:${DOMAIN_ACCENT[i]}" href="#/domain/${d.n}">
    <div class="glow"></div>
    <div class="lift"><span class="num">${d.n}</span><h3>${esc(d.name)}</h3><p class="muted small">${d.modules.length} modules · ${d.subthemes.length} sub-themes</p></div>
    <div class="meta"><span>${domainIcon(i)} ${p}% complete</span><span>→</span></div>
    <div class="progress" style="margin-top:.6rem"><i style="width:${p}%"></i></div>
  </a>`;
}

function viewDomains() {
  setNav("domains"); bg.setMode("calm");
  app.innerHTML = `<div class="wrap page-head"><h1>The course</h1><p class="lead muted">Choose a domain. Your stage is <b>${esc(store.stage())}</b>; change it any time from the top bar.</p></div>
  <div class="wrap"><div class="grid grid-4" style="padding-bottom:4rem">${DATA.domains.map(domainCard).join("")}</div></div>`;
  tiltAll(app); reveal();
}

function viewDomain(n) {
  setNav("domains"); bg.setMode("calm");
  const d = DATA.domains.find(x => x.n === +n);
  if (!d) return viewNotFound();
  const i = d.n - 1;
  const bySub = {};
  d.modules.forEach(m => (bySub[m.subtheme || "Modules"] = bySub[m.subtheme || "Modules"] || []).push(m));
  const ov = d.overview ? d.overview.replace(/^# .*\n/, "") : "";
  app.innerHTML = `<div class="wrap page-head">
    <div class="crumbs"><a href="#/domains">Course</a> / Domain ${d.n}</div>
    <h1 style="--accent:${DOMAIN_ACCENT[i]}">Domain ${d.n}: ${esc(d.name)}</h1>
    <div style="max-width:520px"><div class="progress"><i style="width:${domainProgress(d)}%"></i></div><p class="muted small">${domainProgress(d)}% of modules complete at your stage</p></div>
  </div>
  <div class="wrap" style="padding-bottom:4rem">
    ${Object.entries(bySub).map(([sub, mods]) => `
      <div class="subtheme reveal"><h3>${esc(sub)}</h3></div>
      <div class="grid grid-3">${mods.map(m => moduleCard(m)).join("")}</div>`).join("")}
    ${ov ? `<details class="card" style="margin-top:2.5rem"><summary><b>About this domain</b></summary><div class="md overview-md">${md(ov)}</div></details>` : ""}
  </div>`;
  tiltAll(app); reveal();
}

function moduleCard(m) {
  const avail = hasModule(m.id);
  const st = avail ? store.status(m.id, DATA.modules[m.id]) : "locked";
  const badge = { new: `<span class="badge">Not started</span>`, started: `<span class="badge" style="color:#fde68a">In progress</span>`, done: `<span class="badge done">✓ Complete</span>`, locked: `<span class="badge locked">🔒 Full course</span>` }[st];
  return `<a class="card tilt module-card reveal" href="#/module/${m.id}">
    <span class="id">STANDARD ${m.id}</span><h3>${esc(m.title)}</h3>
    <div class="row">${badge}<span>Open →</span></div></a>`;
}

function viewLocked(id) {
  const meta = DATA.domains.flatMap(d => d.modules).find(m => m.id === id);
  app.innerHTML = `<div class="wrap page-head"><div class="card lock-card"><h1 style="font-size:2rem">🔒 ${esc(meta ? `${meta.id} ${meta.title}` : "Module")}</h1>
  <p class="lead muted">This module is part of the full course.</p><p><a class="btn btn-primary" href="${esc(CFG.fullCourseUrl)}/#/module/${esc(id)}">Open it on ${esc(CFG.fullCourseUrl.replace(/^https?:\/\//, ""))} →</a></p>
  <p class="muted small">The demo includes one complete module from each domain: ${Object.keys(DATA.modules).map(k => `<a href="#/module/${k}">${k}</a>`).join(" · ")}</p></div></div>`;
}

// ---------- module ----------
function viewModule(id) {
  setNav("domains"); bg.setMode("calm");
  if (!hasModule(id)) return viewLocked(id);
  const loc = localized(trackOf(id), id, DATA.modules[id], () => { if (location.hash === `#/module/${id}`) { const y = scrollY; viewModule(id); scrollTo(0, y); } });
  const m = loc.obj;
  currentModule = m;
  store.touch(id);
  studyId = id;
  const stage = store.stage();
  const s = m.sections;
  const titles = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.heading]));
  const toc = Object.keys(s).map(k => `<a href="#sec-${k}" data-sec="${k}"><span>${SEC_ICONS[k] || "•"}</span>${esc(shortTitle(titles[k]))}</a>`).join("");
  const dom = DATA.domains.find(d => d.n === m.domain);

  app.innerHTML = `
  <div class="wrap module-hero">
    <div class="crumbs"><a href="#/domains">Course</a> / <a href="#/domain/${m.domain}">Domain ${m.domain}: ${esc(dom?.name)}</a> / ${m.id}</div>
    <span class="eyebrow">${esc(m.subtheme || "Module")}</span>
    <h1 style="font-size:clamp(1.8rem,3.6vw,2.8rem)">Module ${m.id}: ${esc(m.title)}</h1>
    <p class="standard">${esc(m.standard)}</p>
    <p class="study-time" id="studyTime"></p>
    ${lms.readinessBanner?.() || ""}
    ${langBanner(loc.state)}
  </div>
  <div class="wrap module-layout">
    <nav class="toc no-print" id="toc">${toc}<div class="toc-progress"><div class="progress"><i id="tocBar" style="width:0%"></i></div></div></nav>
    <div id="msecs">
      ${s[1] ? secStandard(m, stage) : ""}
      ${s[2] ? secOutcomes(m, stage) : ""}
      ${s[3] ? secMd(3, s[3]) : ""}
      ${s[4] ? secExamples(m, stage) : ""}
      ${s[5] ? secActivities(m, stage) : ""}
      ${s[6] && m.video ? secVideo(m) : ""}
      ${s[7] ? secEvidence(m, stage) : ""}
      ${s[8] ? secQuiz(m) : ""}
      ${s[9] ? secSignoff(m, stage) : ""}
      ${pager(m)}
    </div>
  </div>`;

  bindStandard(m); bindActivities(m); bindQuiz(m); bindGlossary(m); bindSignoff(m);
  if (m.video) bindVideo(m);
  watchSections(m);
  paintStudyTime();
  bindLearnLinks();
  if (loc.state !== "loading") window.scrollTo(0, 0);
}

function shortTitle(t) {
  return (t || "").replace(/^Video simulation:.*/i, "Video simulation").replace(/^Assessor sign-off.*/i, "Assessor sign-off").replace(/^Knowledge check.*/i, "Knowledge check").replace(/^Evidence and justification/i, "Evidence").replace(/^Nigerian classroom examples|^Nigerian examples/i, "Nigerian examples");
}
function secHead(n, title) { return `<h2><span class="n">${n}</span>${esc(title)}</h2>`; }

function secStandard(m, stage) {
  const intro = m.sections[1].md.split(/\n\s*\n/).filter(p => !p.trim().startsWith("|") && !p.trim().startsWith(">") && !/^\*\*(Domain|Standard)/.test(p.trim())).join("\n\n");
  const notes = m.notes.map(n => `<div class="callout ${/Facilitator/.test(n) ? "safe" : ""}">${md(n.replace(/^(Course note\.|Facilitator note\.)/, "**$1**"))}</div>`).join("");
  return `<section class="msec" id="sec-1">${secHead(1, "The standard")}
    <div class="md">${md(intro)}</div>
    <div class="stage-cards" id="stageCards">${STAGES.map(st => `
      <div class="stage-card ${st === stage ? "on" : stageIdx(st) > stageIdx(stage) ? "dim" : ""}" data-stage="${st}" tabindex="0" role="button" aria-pressed="${st === stage}">
        <small class="muted">${stageIdx(st) + 1} of 4</small><h4>${st}</h4><p>${esc(m.expectations[st] || "")}</p></div>`).join("")}</div>
    <p class="muted small" style="margin-top:.6rem">Tap a stage to switch. Stage expectations are close paraphrases of the TRCN 2026 web edition.</p>
    ${notes}
  </section>`;
}
function bindStandard() {
  $$("#stageCards .stage-card").forEach(c => {
    const go = () => { store.setStage(c.dataset.stage); syncStage(); route(); };
    c.onclick = go; c.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
  });
}

function secOutcomes(m, stage) {
  const list = upTo(stage).map(st => `<div class="example" data-stage="${st}" style="--c:var(--c)"><b style="color:var(--c)">${st}</b><p style="margin:.4rem 0 0">${esc((m.outcomes[st] || "").replace(/^All \w+ outcomes, plus:\s*/, ""))}</p></div>`).join("");
  return `<section class="msec" id="sec-2">${secHead(2, "Learning outcomes")}
    <p class="muted">At <b>${esc(stage)}</b> you meet the outcomes for your stage and every stage below it.</p>
    <div class="examples">${list}</div></section>`;
}

function secMd(n, s) {
  return `<section class="msec" id="sec-${n}">${secHead(n, shortTitle(s.heading))}<div class="md">${md(s.md)}</div></section>`;
}

function secExamples(m, stage) {
  if (!m.examples.length) return secMd(4, m.sections[4]);
  const intro = m.sections[4].md.split(/\n\s*\n/).filter(p => !/^\*\*Example/.test(p.trim())).join("\n\n");
  return `<section class="msec" id="sec-4">${secHead(4, "Nigerian classroom examples")}
    ${intro ? `<div class="md muted">${md(intro)}</div>` : ""}
    <div class="examples">${m.examples.map(e => `<article class="example" data-stage="${e.stage}" style="${e.stage === stage ? "box-shadow:0 0 0 2px var(--c)" : ""}">
      <div class="letter">${e.letter}</div><h3>${esc(e.title)}</h3>${e.stage ? `<span class="badge" style="color:var(--c)">${e.stage}</span>` : ""}
      <p style="margin-top:.6rem">${esc(e.text)}</p></article>`).join("")}</div></section>`;
}

function secActivities(m, stage) {
  if (!m.activities.length) return secMd(5, m.sections[5]);
  const mine = m.activities.filter(a => stageIdx(a.stage) <= stageIdx(stage));
  const higher = m.activities.filter(a => stageIdx(a.stage) > stageIdx(stage));
  const prog = store.mod(m.id).acts;
  const card = a => `<div class="activity ${prog[a.code]?.done ? "done" : ""}" data-stage="${a.stage}" data-code="${esc(a.code)}">
      <div class="code">${esc(a.code)}</div>
      <div><h3 style="margin:0">${esc(a.name || "Activity")}</h3><p style="margin:.3rem 0 0">${esc(a.task)}</p>
        <p class="muted small" style="margin:.3rem 0 0">${esc(a.stage)}${a.type ? " · " + esc(a.type) : ""}${a.time ? " · ⏱ " + esc(a.time) : ""}</p>
        <textarea placeholder="Evidence notes: what you did, what happened, where the evidence is kept…">${esc(prog[a.code]?.notes || "")}</textarea>
      </div>
      <label class="check"><input type="checkbox" ${prog[a.code]?.done ? "checked" : ""}> Done</label>
    </div>`;
  return `<section class="msec" id="sec-5">${secHead(5, "Activities")}
    <p class="muted">Complete the activities for <b>${esc(stage)}</b> and every stage below it. Your notes save automatically in this browser and feed your sign-off sheet.</p>
    <div class="activities">${mine.map(card).join("")}</div>
    ${higher.length ? `<details style="margin-top:1rem"><summary class="muted">Higher-stage activities (${higher.length})</summary><div class="activities" style="margin-top:.8rem;opacity:.75">${higher.map(card).join("")}</div></details>` : ""}
  </section>`;
}
function bindActivities(m) {
  $$(".activity", app).forEach(el => {
    const code = el.dataset.code;
    const ta = $("textarea", el), cb = $("input[type=checkbox]", el);
    ta.oninput = debounce(() => store.setAct(m.id, code, { notes: ta.value }));
    cb.onchange = () => { store.setAct(m.id, code, { done: cb.checked }); el.classList.toggle("done", cb.checked); };
  });
}

// ---------- video ----------
function secVideo(m) {
  const v = m.video;
  return `<section class="msec" id="sec-6">${secHead(6, "Video simulation")}
    <h3 style="font-family:var(--display);font-size:1.5rem">“${esc(v.title)}”</h3>
    ${v.purpose ? `<p><b>Purpose.</b> ${esc(v.purpose)}</p>` : ""}
    <div class="player" id="player">
      <div class="stage3d" id="stage3d">
        <div class="stage-hud"><span class="scene-title" id="sceneTitle">Press play</span><div class="subtitle" id="subtitle">Step into the classroom. The scene plays line by line and stops at each pause point for you to answer.</div></div>
      </div>
      <div class="player-bar no-print">
        <button class="btn btn-primary btn-sm" id="vPlay">${ui("play")}</button>
        <button class="btn btn-sm" id="vPrev" aria-label="Previous line">⏮</button>
        <button class="btn btn-sm" id="vNext" aria-label="Next line">⏭</button>
        <div class="scene-dots" id="sceneDots">${v.scenes.map((s, i) => `<button data-i="${i}" title="Scene ${s.n}: ${esc(s.title)}">${s.n}</button>`).join("")}</div>
        <span class="sp"></span>
        <label class="check sub-lang">${ui("subs")} <select id="vLang" aria-label="${ui("subs")}">${Object.entries(LEARN).map(([k, v]) => `<option value="${k}" ${store.learn() === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <label class="check"><input type="checkbox" id="vVoice"> Voice</label>
        <select id="vWho" class="voice-pick" aria-label="Choose the voice" hidden></select>
        <button class="btn btn-sm" id="vScript">📄 Script</button>
      </div>
      <div class="script" id="script">${v.scenes.map(s => `
        <h4>Scene ${s.n}: ${esc(s.title)} ${s.duration ? `<span class="muted small">(${esc(s.duration)})</span>` : ""}</h4>
        ${s.narration ? `<p class="muted"><em>${esc(s.narration)}</em></p>` : ""}
        ${s.lines.map(l => `<p class="ln">${l.who ? `<span class="who">${esc(l.who)}:</span> ` : ""}${esc(l.text)}</p>`).join("")}
        ${s.pauses.map(p => `<div class="pp"><b>⏸ ${ui("pp")} ${p.n}.</b> ${esc(p.question)}<details><summary class="muted small">${ui("modelH")}</summary>${esc(p.model)}</details></div>`).join("")}`).join("")}
        ${v.using ? `<p><b>Using the video.</b> ${esc(v.using)}</p>` : ""}
      </div>
    </div>
    ${v.production ? `<details style="margin-top:.8rem"><summary class="muted">Production notes (for filming)</summary><p>${esc(v.production)}</p></details>` : ""}
    ${v.notes.map(n => `<div class="callout safe">${esc(n)}</div>`).join("")}
  </section>`;
}

function bindVideo(m) {
  const v = m.video;
  const steps = [];
  v.scenes.forEach((s, si) => {
    steps.push({ si, kind: "title", text: s.narration, scene: s });
    s.lines.forEach(l => steps.push({ si, kind: "line", who: l.who, text: l.text }));
    s.pauses.forEach(p => steps.push({ si, kind: "pause", pause: p }));
  });
  const cast = [...new Set(v.scenes.flatMap(s => s.lines.map(l => l.who)).filter(w => w && !/^(class|pupils|students|all|everyone)$/i.test(w)))];
  const stageEl = $("#stage3d");
  if (classroom) classroom.dispose();
  classroom = makeClassroom(stageEl);
  classroom.setCast(cast);

  let i = -1, playing = false, timer = null, typing = null;
  const sub = $("#subtitle"), title = $("#sceneTitle"), playBtn = $("#vPlay");
  const voice = $("#vVoice");

  // Voice in the learner's language when the device has one; otherwise subtitles only (never English audio
  // over Hausa/Yoruba/Igbo subtitles, which would confuse).
  // English uses the site-wide voice (a female African English voice where the device has one).
  const L = store.learn();
  const pickVoice = () => tts.voiceFor(L);
  // Resolves when the line has been spoken (natural Nigerian voice first, device voice as fallback).
  async function say(text) {
    if (!voice.checked || !text) return false;
    if (await tts.speakNatural(text, L)) return true;
    if (!voice.checked) return false;
    return tts.speakAsync(text, L);
  }
  const who = $("#vWho");
  function fillVoices() {
    const list = L === "en" ? tts.englishVoices() : [];
    who.hidden = !voice.checked || L !== "en";
    const cur = tts.naturalOn() ? tts.NATURAL : tts.voiceFor("en")?.name;
    who.innerHTML = `<option value="${tts.NATURAL}" ${cur === tts.NATURAL ? "selected" : ""}>Ezinne · Nigerian (natural)</option>` + list.slice(0, 25).map(v => `<option value="${esc(v.name)}" ${v.name === cur ? "selected" : ""}>${esc(v.name.replace(/^(Microsoft|Google|Apple)\s+/, "").replace(/\s*\(.*?\)\s*-?/, " ").trim())} · ${esc(v.lang)}</option>`).join("");
  }
  who.onchange = () => { tts.choose(who.value); say("Good morning, class."); };
  if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged", fillVoices);
  voice.addEventListener("change", () => {
    fillVoices();
    if (voice.checked && L !== "en" && !tts.naturalOn(L) && !pickVoice()) sub.innerHTML = `<em>${esc(ui("noVoice"))}</em>`;
    if (!voice.checked) tts.stop();
  });
  $("#vLang").onchange = e => setLearn(e.target.value);
  function typeText(html, plain) {
    clearInterval(typing); sub.innerHTML = ""; let k = 0;
    const prefix = html.prefix || "";
    typing = setInterval(() => { k += 2; sub.innerHTML = prefix + esc(plain.slice(0, k)); if (k >= plain.length) clearInterval(typing); }, 18);
  }
  let turn = 0, spoken = Promise.resolve(false);
  function show(n) {
    clearTimeout(timer); tts.stop();
    i = Math.max(0, Math.min(steps.length - 1, n));
    const st = steps[i], s = v.scenes[st.si];
    $$("#sceneDots button").forEach((b, k) => b.classList.toggle("on", k === st.si));
    title.textContent = `${ui("scene")} ${s.n}: ${s.title}`;
    $(".pause-overlay", stageEl)?.remove();
    if (st.kind === "title") {
      classroom?.setScene({ ...s, label: ui("scene") }, s.n);
      typeText({ prefix: `<em>` }, st.text || s.title); spoken = say(st.text || s.title);
    } else if (st.kind === "line") {
      classroom?.speak(st.who || null);
      typeText({ prefix: st.who ? `<b>${esc(st.who)}:</b> ` : "<em>" }, st.text); spoken = say(st.text);
    } else {
      classroom?.speak(null); playing = false; playBtn.textContent = ui("play");
      pauseCard(st.pause);
      return;
    }
    // With the voice on, move to the next line when the speaker finishes; otherwise use a reading-time pause.
    const me = ++turn, next = steps[i + 1];
    if (next?.text && voice.checked) tts.prefetch(next.text, L);
    if (!playing) return;
    if (voice.checked) spoken.then(done => { if (me === turn && playing) timer = setTimeout(() => show(i + 1), done ? 450 : Math.max(2600, (st.text || "").length * 55)); });
    else timer = setTimeout(() => show(i + 1), Math.max(2600, (st.text || "").length * 55));
  }
  function pauseCard(p) {
    const key = `p${p.n}`, saved = store.mod(m.id).pauses[key] || {};
    sub.innerHTML = `<b>⏸ ${ui("pp")} ${p.n}</b>`;
    const ov = document.createElement("div");
    ov.className = "pause-overlay";
    ov.innerHTML = `<div class="pause-card"><div class="tag">${ui("pp")} ${p.n} · ${ui("think")}</div><h3 style="margin:.4rem 0">${esc(p.question)}</h3>
      <textarea placeholder="${esc(ui("typeFirst"))}">${esc(saved.answer || "")}</textarea>
      <div class="actions" style="display:flex;flex-wrap:wrap;gap:.5rem">
        <button class="btn btn-sm" data-a="model">${ui("model")}</button>
        <button class="btn btn-sm" data-a="ai">${aiOnline() ? "🎓 Tutor feedback" : "🔎 Quick feedback"}</button>
        <span style="flex:1"></span>
        <button class="btn btn-primary btn-sm" data-a="go">${ui("go")}</button>
      </div><div class="out"></div></div>`;
    stageEl.appendChild(ov);
    const ta = $("textarea", ov), out = $(".out", ov);
    ta.oninput = debounce(() => store.setPause(m.id, key, { answer: ta.value }));
    $("[data-a=model]", ov).onclick = () => { out.innerHTML = `<div class="model-answer"><b>${ui("modelH")}</b> ${esc(p.model)}</div>`; store.setPause(m.id, key, { seen: true }); };
    $("[data-a=ai]", ov).onclick = async e => {
      e.target.disabled = true; out.innerHTML = `<div class="ai-answer typing"></div>`;
      try { const r = await feedback({ question: p.question, answer: ta.value, model: p.model, module: m }); out.innerHTML = `<div class="ai-answer">${esc(r)}</div>`; }
      catch (err) { out.innerHTML = `<div class="ai-answer">The Online Tutor isn't reachable right now (${esc(err.message)}). Compare with the model response instead.</div>`; }
      e.target.disabled = false;
    };
    $("[data-a=go]", ov).onclick = () => { ov.remove(); playing = true; playBtn.textContent = ui("pause"); show(i + 1); };
    ta.focus({ preventScroll: true });
  }
  playBtn.onclick = () => {
    playing = !playing; playBtn.textContent = playing ? ui("pause") : ui("play");
    if (playing) show(i < 0 || i >= steps.length - 1 ? 0 : i + 1); else { clearTimeout(timer); turn++; tts.stop(); }
  };
  $("#vNext").onclick = () => show(i + 1);
  $("#vPrev").onclick = () => show(i - 1);
  $$("#sceneDots button").forEach(b => b.onclick = () => show(steps.findIndex(s => s.si === +b.dataset.i)));
  $("#vScript").onclick = () => $("#script").classList.toggle("on");
}

function secEvidence(m, stage) {
  if (!m.evidence.length) return secMd(7, m.sections[7]);
  const rows = m.evidence.filter(e => !STAGES.some(s => e.stage.startsWith(s)) || STAGES.filter(s => e.stage.startsWith(s)).some(s => stageIdx(s) <= stageIdx(stage)));
  return `<section class="msec" id="sec-7">${secHead(7, "Evidence and justification")}
    <p class="muted">How the activities meet each element of the standard, up to <b>${esc(stage)}</b>. Your assessor uses this table.</p>
    <div style="overflow:auto"><table class="t"><thead><tr><th>Stage</th><th>Element of the standard</th><th>Activities</th><th>Evidence</th><th>Why this meets it</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${esc(r.stage)}</td><td>${esc(r.element)}</td><td>${esc(r.activities)}</td><td>${esc(r.evidence)}</td><td>${esc(r.why)}</td></tr>`).join("")}</tbody></table></div></section>`;
}

// ---------- quiz + glossary ----------
function secQuiz(m) {
  const qs = m.quiz, saved = store.mod(m.id).quiz;
  const score = store.quizScore(m.id, qs.length);
  const lang = store.lang();
  return `<section class="msec" id="sec-8">${secHead(8, "Knowledge check and glossary")}
    <div style="display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap;margin-bottom:1rem">
      <div class="score-ring" id="scoreRing" style="--v:${score ?? 0}"><span>${score === null ? "–" : score + "%"}</span></div>
      <div><h3 style="margin:0">Pass mark 70%</h3><p class="muted small" style="margin:.2rem 0 0" id="scoreMsg">${scoreMsg(score, qs.length, saved)}</p></div>
    </div>
    <div class="quiz">${qs.map((q, i) => {
      const s = saved[i] || {};
      return `<div class="qcard ${s.result || ""}" data-i="${i}"><b>${i + 1}. ${esc(q.q)}</b>
        <textarea placeholder="Your answer…">${esc(s.answer || "")}</textarea>
        <div class="actions">
          <button class="btn btn-sm" data-a="reveal">Show answer</button>
          <button class="btn btn-sm" data-a="ai">${aiOnline() ? "🎓 Tutor marking" : "🔎 Quick check"}</button>
          <button class="btn btn-sm" data-a="right">✓ I got it</button>
          <button class="btn btn-sm" data-a="wrong">✗ Not yet</button>
        </div><div class="out">${s.revealed ? `<div class="model-answer"><b>Answer.</b> ${esc(q.a)}</div>` : ""}</div></div>`;
    }).join("")}</div>
    ${m.glossary.length ? `<h3 style="margin-top:2rem">Glossary (draft for the language panels)</h3>
      <div class="lang-tabs" id="langTabs">${Object.entries(LANGS).map(([k, v]) => `<button data-l="${k}" class="${k === lang ? "on" : ""}">${v}</button>`).join("")}</div>
      <div class="gloss" id="gloss">${m.glossary.map(g => `<div class="gcard"><h4>${esc(g.en)} <button class="btn btn-sm" data-say="${esc(g.en)}" title="Listen (English)" style="padding:.1rem .45rem">🔊</button></h4><dl>
        ${Object.entries(LANGS).map(([k, v]) => `<dt style="${k === lang ? "color:var(--gold)" : ""}">${v}</dt><dd class="${/panel to agree/i.test(g[k]) ? "tbd" : ""}" style="${k === lang ? "font-weight:800" : ""}">${esc(g[k])}</dd>`).join("")}
      </dl></div>`).join("")}</div>
      <p class="muted small">Terms marked “panel to agree” are awaiting the Hausa, Yoruba and Igbo language panels.</p>` : ""}
  </section>`;
}
function scoreMsg(score, total, saved) {
  const marked = Object.values(saved).filter(x => x.result).length;
  if (score === null) return `${marked} of ${total} questions marked. Answer and mark every question to get your score.`;
  return score >= 70 ? "Passed. Your score is recorded on the sign-off sheet." : "Not yet at the pass mark. Review the module and try again.";
}
function bindQuiz(m) {
  $$(".qcard", app).forEach(card => {
    const i = +card.dataset.i, q = m.quiz[i], ta = $("textarea", card), out = $(".out", card);
    ta.oninput = debounce(() => store.setQuiz(m.id, i, { answer: ta.value }));
    const mark = r => { store.setQuiz(m.id, i, { result: r }); card.classList.remove("right", "wrong"); card.classList.add(r); updateScore(m); };
    card.onclick = async e => {
      const a = e.target.dataset?.a; if (!a) return;
      if (a === "reveal") { out.innerHTML = `<div class="model-answer"><b>Answer.</b> ${esc(q.a)}</div>`; store.setQuiz(m.id, i, { revealed: true }); }
      if (a === "right" || a === "wrong") mark(a);
      if (a === "ai") {
        e.target.disabled = true; out.innerHTML = `<div class="ai-answer typing"></div>`;
        try { const r = await gradeQuiz({ question: q.q, answer: ta.value, model: q.a, module: m }); out.innerHTML = `<div class="ai-answer">${esc(r.text)}</div>`; mark(r.right ? "right" : "wrong"); }
        catch (err) { out.innerHTML = `<div class="ai-answer">Tutor marking isn't available (${esc(err.message)}). Use “Show answer” and mark yourself.</div>`; }
        e.target.disabled = false;
      }
    };
  });
}
function updateScore(m) {
  const score = store.quizScore(m.id, m.quiz.length);
  const ring = $("#scoreRing"); if (!ring) return;
  ring.style.setProperty("--v", score ?? 0); ring.querySelector("span").textContent = score === null ? "–" : score + "%";
  $("#scoreMsg").textContent = scoreMsg(score, m.quiz.length, store.mod(m.id).quiz);
  const sc = $("#soScore"); if (sc) sc.value = score === null ? "" : score;
}
function bindGlossary(m) {
  $$("#langTabs button").forEach(b => b.onclick = () => { store.setLang(b.dataset.l); const y = scrollY; viewModule(m.id); scrollTo(0, y); });
  $$("[data-say]", app).forEach(b => b.onclick = () => tts.speak(b.dataset.say, b.dataset.sayLang || "en"));
}

// ---------- sign-off ----------
function secSignoff(m, stage) {
  const p = store.profile(), so = store.mod(m.id).signoff || {}, acts = store.mod(m.id).acts;
  const score = store.quizScore(m.id, m.quiz.length);
  const rows = (m.evidence.length ? m.evidence : []).filter(r => STAGES.filter(s => r.stage.startsWith(s)).every(s => stageIdx(s) <= stageIdx(stage)));
  const evNotes = r => (r.activities.match(/[BPMD]\d/g) || []).map(c => acts[c]?.notes ? `${c}: ${acts[c].notes}` : "").filter(Boolean).join("\n");
  const f = (k, v) => `<input type="text" data-f="${k}" value="${esc(so[k] ?? v ?? "")}">`;
  return `<section class="msec" id="sec-9">${secHead(9, "Assessor sign-off")}
    <p class="muted no-print">This sheet is pre-filled from your profile and your work in this module. Your assessor reviews the evidence, completes the outcome and signs. Print it or save it as PDF.</p>
    <div class="so-actions no-print">
      <button class="btn btn-gold" id="soPrint">🖨 Print / save as PDF</button>
      <button class="btn" id="soJson">⬇ Download record (JSON)</button>
    </div>
    <div class="signoff" id="signoffSheet">
      <div class="so-head"><div><h2 style="margin:0">Assessor sign-off: Module ${m.id}</h2>
        <p style="margin:.2rem 0 0"><b>${esc(DATA.title || "TRCN Professional Standards CPD")}</b> · Domain ${m.domain}: ${esc(DATA.domains.find(d => d.n === m.domain)?.name)}</p>
        <p style="margin:.2rem 0 0"><b>${esc(m.standard || m.title)}</b></p></div>
        <div class="seal">TRCN<br>CPD<br>2026</div></div>
      <table><tbody>
        <tr><th style="width:38%">Teacher's full name</th><td>${f("name", p.name)}</td></tr>
        <tr><th>TRCN registration number</th><td>${f("trcn", p.trcn)}</td></tr>
        <tr><th>School and LGA / State</th><td>${f("school", p.school)}</td></tr>
        <tr><th>Subject(s) and class(es)</th><td>${f("subjects", p.subjects)}</td></tr>
        <tr><th>Stage claimed</th><td>${f("stage", stage)}</td></tr>
        <tr><th>Language of the module</th><td>${f("language", p.language || "English")}</td></tr>
      </tbody></table>
      <h3>Evidence seen</h3>
      <table><thead><tr><th>Stage</th><th>Element</th><th>Evidence seen (teacher's notes; assessor to verify)</th><th style="width:12%">Met?</th></tr></thead><tbody>
        ${rows.map((r, k) => `<tr><td>${esc(r.stage)}</td><td>${esc(r.element)} <span style="color:#4b6b5d">(${esc(r.activities)})</span></td>
          <td style="white-space:pre-wrap;font-size:.85rem">${esc(evNotes(r)) || `<span style="color:#8aa99a">${esc(r.evidence)}</span>`}</td>
          <td><select data-f="met${k}"><option></option>${["Yes", "No"].map(o => `<option ${so["met" + k] === o ? "selected" : ""}>${o}</option>`).join("")}</select></td></tr>`).join("")}
      </tbody></table>
      <p><b>Knowledge check score:</b> <input type="text" id="soScore" data-f="score" value="${esc(so.score ?? (score ?? ""))}" style="width:5rem;display:inline-block"> % (pass mark 70%)</p>
      <div class="outcome-opts"><b>Outcome</b>
        ${["Met at stage claimed", "Met at a different stage", "Not yet met"].map(o => `<label><input type="radio" name="outcome" value="${o}" ${so.outcome === o ? "checked" : ""}> ${o}</label>`).join("")}
        <label>Stage awarded / evidence still needed: ${f("outcomeNote", "")}</label>
      </div>
      <p style="margin-top:1rem"><b>Assessor's comments</b></p>
      <textarea data-f="comments" style="width:100%;min-height:80px;border:1px solid #b9cfc4;border-radius:8px;padding:.5rem;background:#fff;color:#13251d">${esc(so.comments || "")}</textarea>
      <p style="margin-top:1rem;font-size:.9rem"><i>Assessor:</i> I confirm I have seen the evidence above, that it is the teacher's own work, and that my judgement follows the course assessment rules. <i>Teacher:</i> I confirm the evidence is my own work from the last 12 months, with learners' personal details removed.</p>
      <table><thead><tr><th></th><th>Assessor</th><th>Teacher</th></tr></thead><tbody>
        <tr><th>Name</th><td>${f("aName", "")}</td><td>${f("tName", p.name)}</td></tr>
        <tr><th>TRCN registration number</th><td>${f("aTrcn", "")}</td><td>${f("tTrcn", p.trcn)}</td></tr>
        <tr><th>Role / stage</th><td>${f("aRole", "")}</td><td>${f("tRole", stage)}</td></tr>
        <tr><th>Signature</th><td><canvas class="sigpad" data-sig="aSig"></canvas><button class="btn btn-sm no-print" data-clear="aSig" style="color:#13251d">Clear</button></td>
            <td><canvas class="sigpad" data-sig="tSig"></canvas><button class="btn btn-sm no-print" data-clear="tSig" style="color:#13251d">Clear</button></td></tr>
        <tr><th>Date</th><td>${f("aDate", "")}</td><td>${f("tDate", new Date().toLocaleDateString("en-GB"))}</td></tr>
      </tbody></table>
      <p style="font-size:.8rem;color:#4b6b5d">Check this sign-off wording against the official TRCN 2026 Professional Standards PDF before use. Record kept by the teacher in their CPD portfolio.</p>
    </div>
  </section>`;
}
function bindSignoff(m) {
  const sheet = $("#signoffSheet"); if (!sheet) return;
  sheet.addEventListener("input", debounce(e => {
    const k = e.target.dataset?.f; if (k) store.setSignoff(m.id, { [k]: e.target.value });
    if (e.target.name === "outcome") store.setSignoff(m.id, { outcome: e.target.value });
  }, 250));
  sheet.addEventListener("change", e => { if (e.target.name === "outcome") store.setSignoff(m.id, { outcome: e.target.value }); if (e.target.dataset?.f) store.setSignoff(m.id, { [e.target.dataset.f]: e.target.value }); });
  $$(".sigpad", sheet).forEach(cv => sigPad(cv, m));
  $$("[data-clear]", sheet).forEach(b => b.onclick = () => { const cv = $(`[data-sig=${b.dataset.clear}]`, sheet); cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); store.setSignoff(m.id, { [b.dataset.clear]: "" }); });
  $("#soPrint").onclick = () => window.print();
  $("#soJson").onclick = () => {
    const rec = { module: m.id, title: m.title, standard: m.standard, stage: store.stage(), profile: store.profile(), progress: store.mod(m.id), exported: new Date().toISOString() };
    download(`TRCN-CPD-${m.id}-record.json`, JSON.stringify(rec, null, 2));
  };
}
function sigPad(cv, m) {
  const key = cv.dataset.sig, ctx = cv.getContext("2d");
  const fit = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * 2; cv.height = r.height * 2; ctx.scale(2, 2); ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "#0b2a1f";
    const saved = store.mod(m.id).signoff?.[key]; if (saved) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = saved; } };
  requestAnimationFrame(fit);
  let down = false;
  const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { down = true; cv.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pt(e)); };
  cv.onpointermove = e => { if (!down) return; ctx.lineTo(...pt(e)); ctx.stroke(); };
  cv.onpointerup = () => { down = false; store.setSignoff(m.id, { [key]: cv.toDataURL("image/png") }); };
}
function download(name, text) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function pager(m) {
  const all = DATA.domains.flatMap(d => d.modules).map(x => x.id);
  const k = all.indexOf(m.id), prev = all[k - 1], next = all[k + 1];
  return `<div class="no-print" style="display:flex;justify-content:space-between;gap:1rem;margin-top:2rem">
    ${prev ? `<a class="btn" href="#/module/${prev}">← ${prev}</a>` : "<span></span>"}
    ${next ? `<a class="btn btn-primary" href="#/module/${next}">Next: ${next} →</a>` : `<a class="btn btn-primary" href="#/dashboard">My progress →</a>`}</div>`;
}

function watchSections(m) {
  const links = $$("#toc a");
  const seen = new Set();
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const n = e.target.id.replace("sec-", "");
    links.forEach(a => a.classList.toggle("active", a.dataset.sec === n));
    seen.add(n); store.touch(m.id, n);
    const bar = $("#tocBar"); if (bar) bar.style.width = Math.round(100 * Object.keys(store.mod(m.id).sections).length / Object.keys(m.sections).length) + "%";
  }), { rootMargin: "-30% 0px -60% 0px" });
  $$(".msec", app).forEach(s => io.observe(s));
}

// ---------- dashboard ----------
function viewDashboard() {
  setNav("dashboard"); bg.setMode("calm");
  const p = store.profile();
  const all = DATA.domains.flatMap(d => d.modules).filter(m => hasModule(m.id));
  const done = all.filter(m => store.status(m.id, DATA.modules[m.id]) === "done").length;
  app.innerHTML = `<div class="wrap page-head"><h1>My progress</h1>
    <p class="lead muted">${done} of ${all.length} modules complete at <b>${esc(store.stage())}</b>. Your work is saved in this browser only; download a backup to move it to another device.</p></div>
  <div class="wrap" style="padding-bottom:4rem">
    <div class="card" style="margin-bottom:1.5rem"><h2>My profile</h2><p class="muted small">Used to pre-fill your sign-off sheets.</p>
      <form class="profile-form" id="profileForm">
        ${[["name", "Full name"], ["trcn", "TRCN registration number"], ["school", "School and LGA / State"], ["subjects", "Subject(s) and class(es)"]].map(([k, l]) => `<label>${l}<input name="${k}" value="${esc(p[k] || "")}"></label>`).join("")}
        <label>Language I am taking the course in<select name="language">${["English", "Hausa", "Yoruba", "Igbo"].map(x => `<option ${p.language === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <label>Stage I am working towards<select name="stage">${STAGES.map(x => `<option ${store.stage() === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      </form></div>
    ${(() => {
      const ids = all.map(m => m.id), attended = ids.filter(x => store.time(x) >= ATTEND_MIN * 60).length;
      const total = Object.values(store.days()).reduce((a, b) => a + b, 0), nDays = Object.keys(store.days()).length;
      return `<div class="card" style="margin-bottom:1.5rem"><h2>Attendance and study time</h2>
        <div class="lms-facts lms-facts-sm"><div><b>${ids.length ? Math.round(100 * attended / ids.length) : 0}%</b><span>attendance (${attended} of ${ids.length} modules)</span></div><div><b>${fmtMin(total)}</b><span>active study logged</span></div><div><b>${nDays}</b><span>days you studied</span></div></div>
        ${studyStrip()}
        <p class="muted small">A module counts as attended after ${ATTEND_MIN} minutes of active study on its page. Time counts only while the page is open and you are using it, or while a video plays. Your provider uses this record in place of live-session attendance.</p></div>`;
    })()}
    <div class="card" style="margin-bottom:1.5rem" id="offlineCard"><h2>Study offline</h2>
      <p class="small">Save the course on this device once, on Wi-Fi if you can, and you can keep studying with no data. Your progress is kept on the device and sent to your account when you reconnect.</p>
      <button class="btn btn-primary" id="offBtn">⬇ Save the course for offline use</button> <span id="offMsg" class="small muted"></span></div>
    ${DATA.domains.map((d, i) => `<div class="card dash-domain" style="margin-bottom:1rem">
      <div><h3 style="color:${DOMAIN_ACCENT[i]}">Domain ${d.n}: ${esc(d.name)}</h3><div class="progress"><i style="width:${domainProgress(d)}%"></i></div><p class="muted small">${domainProgress(d)}% complete</p></div>
      <div class="mod-chips">${d.modules.map(m => { const st = hasModule(m.id) ? store.status(m.id, DATA.modules[m.id]) : "locked"; return `<a class="${st}" href="#/module/${m.id}" title="${esc(m.title)}">${m.id}${st === "locked" ? " 🔒" : ""}</a>`; }).join("")}</div></div>`).join("")}
    <div class="card"><h3>Backup</h3><div class="so-actions">
      <button class="btn" id="bkDown">⬇ Download my progress</button>
      <label class="btn">⬆ Restore from file<input type="file" id="bkUp" accept="application/json" hidden></label>
      <button class="btn" id="bkReset" style="color:var(--rose)">Reset everything</button></div></div>
  </div>`;
  $("#profileForm").addEventListener("input", debounce(e => {
    const fd = Object.fromEntries(new FormData($("#profileForm")));
    const { stage, ...rest } = fd; store.setProfile(rest); if (stage !== store.stage()) { store.setStage(stage); syncStage(); }
  }, 300));
  $("#bkDown").onclick = () => download("TRCN-CPD-progress.json", store.export());
  offlineStatus();
  $("#offBtn").onclick = saveOffline;
  $("#bkUp").onchange = async e => { const f = e.target.files[0]; if (!f) return; try { store.import(await f.text()); syncStage(); viewDashboard(); } catch { alert("That file isn't a valid progress backup."); } };
  $("#bkReset").onclick = () => { if (confirm("Delete all your progress, notes and signatures in this browser?")) { store.reset(); syncStage(); viewDashboard(); } };
}

// ---------- offline ----------
const OFFLINE_FILES = () => [TRACKS.teaching.url(), TRACKS.leadership.url(), CFG.skeUrl || "content/ske.json", "content/programmes.json"].filter(Boolean);
async function offlineStatus() {
  const el = $("#offMsg"); if (!el || !("caches" in window)) { if (el) el.textContent = "This browser cannot save the course for offline use."; return; }
  const c = await caches.open("trcn-offline-content");
  const have = await Promise.all(OFFLINE_FILES().map(u => { const a = new URL(u, location.href); return c.match(a.origin + a.pathname); }));
  const n = have.filter(Boolean).length;
  el.textContent = n === OFFLINE_FILES().length ? "✓ Saved on this device. You can study offline." : n ? `${n} of ${OFFLINE_FILES().length} course files saved.` : "";
}
async function saveOffline() {
  const b = $("#offBtn"), el = $("#offMsg");
  if (!navigator.onLine) { el.textContent = "You are offline. Connect once to save the course."; return; }
  const big = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || "");
  if (big && !confirm("This downloads about 2 MB (compressed). Your connection looks slow or is on data saver. Continue?")) return;
  b.disabled = true; el.textContent = "Saving…";
  try {
    const c = await caches.open("trcn-offline-content");
    for (const u of OFFLINE_FILES()) {
      const abs = new URL(u, location.href); const r = await fetch(abs.href, { cache: "no-cache" });
      if (r.ok) { const h = new Headers(r.headers); h.set("x-saved-at", String(Date.now())); await c.put(abs.origin + abs.pathname, new Response(await r.blob(), { status: 200, headers: h })); }
    }
    el.textContent = "✓ Saved on this device. You can study offline.";
  } catch { el.textContent = "Could not finish saving. Try again on a stronger connection."; }
  b.disabled = false;
}
function paintOnline() {
  let el = document.getElementById("netPill");
  if (navigator.onLine) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "netPill"; el.className = "net-pill"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = "Offline: you can keep studying. Your work is saved on this device and syncs when you reconnect.";
}
addEventListener("online", paintOnline); addEventListener("offline", paintOnline);

function viewAbout() {
  setNav("about"); bg.setMode("calm");
  app.innerHTML = `<div class="wrap page-head" style="max-width:820px"><h1>About these courses</h1>
  <div class="md">${md(`This site hosts two CPD courses, each covering every standard in a TRCN 2026 standards document:

- **Teaching Standards CPD**: 72 modules across the four domains of the *Professional Standards for the Teaching Profession*: Professional Knowledge, Professional Practice, Professional Conduct, and Professional Membership Obligations.
- **School Leadership Standards CPD**: 33 modules (numbered L1.1 to L5.5) across the five domains of the *Professional Standards for School Leadership*: Promote School Improvement and Innovation, Lead Learning and Teaching, Enhance School Operations, The School as the Community's Learning Hub, and Advance Lifelong Learning.

Use the **Teaching / Leadership** switch at the top to move between them. Your progress in each is saved separately.

### How it is assessed
Each module ends with an **assessor sign-off**. Complete the activities for your career stage and every stage below it, record your evidence, pass the knowledge check (70%, as TRCN requires for each module assessment), then ask a qualified assessor to review your evidence and sign. Outcomes are *Met at stage claimed*, *Met at a different stage*, or *Not yet met*.

### Languages
The English text is the master edition. Each module includes a draft glossary in **Hausa, Yoruba and Igbo** for the language panels; terms marked “panel to agree” are awaiting panel decisions. Full translations will follow panel review, back-translation and piloting.

### The Online Tutor
The tutor answers questions about the module you are studying and gives feedback on your answers. ${aiOnline() ? "It is fully online." : "It is currently in **offline mode**: it searches the course text and gives keyword-based feedback. Full tutor feedback will be switched on by the course team."} Always use your own professional judgement; the Online Tutor can make mistakes.

### Your data
Your profile, notes, answers and signatures are stored **only in this browser**. Use *My progress → Download* to keep a backup.

### Important notes
- Stage expectations are close paraphrases of the TRCN web edition. Check sign-off wording against the official PDF before printing.
- Regulatory details (fees, CPD credits, renewal) can change: always confirm on the TRCN portal.
- Safeguarding modules should be used with a trained facilitator.`)}</div></div>`;
}

function viewNotFound() { app.innerHTML = `<div class="wrap page-head"><h1>Not found</h1><p><a href="#/">Go home</a></p></div>`; }

// ---------- tutor ----------
function initTutor() {
  const fab = $("#tutorFab"), panel = $("#tutor"), log = $("#tutorLog"), form = $("#tutorForm"), input = $("#tutorInput");
  $("#tutorMode").textContent = aiOnline() ? "Connected · answers about your current module" : "Offline mode · searches the course text";
  const add = (who, text) => { const d = document.createElement("div"); d.className = `msg ${who}`; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; };
  add("bot", "Hello! Ask me about any standard, an activity, or how to gather your evidence. When you're in a module, I answer from that module.");
  fab.onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) input.focus(); };
  $("#tutorClose").onclick = () => { panel.hidden = true; };
  input.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async e => {
    e.preventDefault(); const q = input.value.trim(); if (!q) return;
    input.value = ""; add("user", q); const t = add("bot", ""); t.classList.add("typing");
    try {
      const mod = location.hash.startsWith("#/module/") ? currentModule : null;
      const r = await askTutor(q, tutorHistory.slice(-8), mod, DATA.modules);
      t.classList.remove("typing"); t.textContent = r;
      tutorHistory.push({ role: "user", content: q }, { role: "assistant", content: r });
    } catch (err) { t.classList.remove("typing"); t.textContent = `Sorry, the tutor isn't reachable right now (${err.message}).`; }
  };
}


// ---------- SKE course (session-based, third course) ----------
let SKE = null;
const skeDone = () => { try { return new Set(JSON.parse(localStorage.getItem("trcn-ske-done")) || []); } catch { return new Set(); } };
const skeSetDone = (id, on) => { const d = skeDone(); on ? d.add(id) : d.delete(id); try { localStorage.setItem("trcn-ske-done", JSON.stringify([...d])); } catch {} window.dispatchEvent(new CustomEvent("trcn:ske")); };
async function loadSke() {
  if (SKE) return true;
  const r = await fetch(CFG.skeUrl || "content/ske.json", { cache: "no-cache" });
  if (!r.ok) {
    app.innerHTML = `<section class="hero"><div class="wrap"><span class="eyebrow">Coming soon</span><h1>SKE <span>course</span></h1><p class="lead">This course is being prepared. Please check back shortly.</p><p><a class="btn" href="#/track/teaching">Go to the Teaching course</a></p></div></section>`;
    return false;
  }
  SKE = await r.json(); return true;
}
function skeNavState() {
  document.body.classList.remove("track-leadership");
  $$("#trackSwitch a").forEach(a => a.setAttribute("aria-current", a.dataset.track === "ske" ? "true" : "false"));
  $$("#mainnav a").forEach(a => a.classList.toggle("active", a.dataset.nav === "ske"));
}
function viewSkeHome() {
  skeNavState(); bg.setMode("calm");
  const done = skeDone(), total = SKE.order.length, n = SKE.order.filter(id => done.has(id)).length;
  app.innerHTML = `<section class="hero"><div class="wrap">
    <span class="eyebrow">Subject Knowledge Enhancement · 2026</span>
    <h1>Strengthen what you teach: <span>Maths, Literacy and Digital Literacy.</span></h1>
    <p class="lead">A 42-week online course for primary and secondary teachers in Nigeria, in one of three strands: Mathematics (Numeracy), Literacy (English) or Digital Literacy (Computing). Start with your subject audit, then work through the sessions and checkpoints. A compulsory safeguarding module runs through the course.${SKE.demo ? " This demo shows a sample of the course." : ""}</p>
    <div style="max-width:520px"><div class="progress"><i style="width:${total ? Math.round(100 * n / total) : 0}%"></i></div><p class="muted small">${n} of ${total} parts marked done</p></div>
    ${SKE.demo && CFG.fullCourseUrl ? `<p><a class="btn btn-primary" href="${esc(CFG.fullCourseUrl)}/#/ske">Open the full SKE course →</a></p>` : ""}
  </div></section>
  <div class="wrap" style="padding-bottom:4rem">${SKE.groups.map(g => `
    <div class="subtheme reveal"><h3>${g.icon} ${esc(g.name)}</h3></div>
    <div class="grid grid-3">${g.items.map(i => `
      <a class="card tilt module-card reveal" href="#/ske/${esc(i.id)}">
        <span class="id">${esc(g.name.toUpperCase())}</span><h3>${esc(i.title)}</h3>
        <p class="muted small">${esc(i.blurb)}</p>
        <div class="row">${done.has(i.id) ? `<span class="badge done">✓ Done</span>` : i.howtos ? `<span class="badge" style="color:#fde68a">▶ ${i.howtos} how-to${i.howtos > 1 ? "s" : ""}</span>` : `<span class="badge">Not started</span>`}<span>Open →</span></div>
      </a>`).join("")}</div>`).join("")}
  </div>`;
  tiltAll(app); reveal();
}
function viewSkePart(id) {
  skeNavState(); bg.setMode("calm");
  if (!SKE.parts[id]) return viewNotFound();
  const loc = localized("ske", id, SKE.parts[id], () => { if (location.hash === `#/ske/${id}`) { const y = scrollY; viewSkePart(id); scrollTo(0, y); } });
  const p = loc.obj;
  const i = SKE.order.indexOf(id), prev = SKE.order[i - 1], next = SKE.order[i + 1];
  const g = SKE.groups.find(x => x.id === p.group);
  const done = skeDone().has(id);
  studyId = id;
  const draft = id === "safeguarding-draft" ? `<div class="card" style="border-color:var(--gold);margin-bottom:1.5rem"><b>Draft under review.</b> This safeguarding material is being reviewed by a qualified safeguarding professional before final release. Always follow your school's child protection policy and report concerns to your Designated Safeguarding Lead (DSL) the same day.</div>` : "";
  app.innerHTML = `<div class="wrap page-head">
    <div class="crumbs"><a href="#/ske">SKE course</a> / ${esc(g ? g.name : "")}</div>
    <h1>${esc(p.title)}</h1>
    <p class="study-time" id="studyTime"></p>
    ${lms.readinessBanner?.() || ""}
    ${langBanner(loc.state)}
  </div>
  <div class="wrap" style="padding-bottom:4rem;max-width:960px">
    ${draft}
    <article class="md card">${md(p.md)}</article>
    <div style="display:flex;gap:.75rem;flex-wrap:wrap;justify-content:space-between;margin-top:1.5rem">
      ${prev ? `<a class="btn" href="#/ske/${esc(prev)}">← ${esc(SKE.parts[prev].title)}</a>` : `<span></span>`}
      <button class="btn ${done ? "" : "btn-primary"}" id="skeDone">${done ? "✓ Marked done (undo)" : "Mark this part as done"}</button>
      ${next ? `<a class="btn" href="#/ske/${esc(next)}">${esc(SKE.parts[next].title)} →</a>` : `<a class="btn" href="#/ske">Back to the course map</a>`}
    </div>
  </div>`;
  $("#skeDone").onclick = () => { skeSetDone(id, !done); viewSkePart(id); };
  paintStudyTime();
  bindLearnLinks();
  if (loc.state !== "loading") window.scrollTo(0, 0);
}

// ---------- routing ----------
async function loadTrack(t) {
  if (!DATAS[t]) {
    const r = await fetch(TRACKS[t].url(), { cache: "no-cache" });
    if (r.status === 404) {
      bg.setMode("hero"); DATA = null;
      app.innerHTML = `<section class="hero"><div class="wrap"><span class="eyebrow">Coming soon</span><h1>${TRACKS[t].label} <span>CPD</span></h1><p class="lead">This course is being prepared. Please check back shortly.</p>${t !== "teaching" ? `<p><a class="btn" href="#/track/teaching">Go to the Teaching course</a></p>` : ""}</div></section>`;
      return false;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    DATAS[t] = await r.json();
  }
  TRACK = t; DATA = DATAS[t];
  try { localStorage.setItem("trcn-track", t); } catch {}
  document.body.classList.toggle("track-leadership", t === "leadership");
  $$("#trackSwitch a").forEach(a => a.setAttribute("aria-current", a.dataset.track === t ? "true" : "false"));
  return true;
}
function syncStage() { $("#stageSelect").value = store.stage(); }
// ---------- attendance: active study time on module and SKE pages ----------
// Counts only while the page is visible and the learner has interacted in the last 2 minutes
// (or a video is playing). Saved every minute to this browser, and synced to the account when signed in.
const ATTEND_MIN = 20;
let studyId = null, lastAct = Date.now(), pendingSec = 0;
["pointerdown", "keydown", "scroll", "touchstart", "mousemove"].forEach(ev => addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
function flushStudy() { if (studyId && pendingSec) { store.addTime(studyId, pendingSec); pendingSec = 0; paintStudyTime(); } }
function fmtMin(sec) { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }
function paintStudyTime() {
  const el = document.getElementById("studyTime"); if (!el || !studyId) return;
  const sec = store.time(studyId) + pendingSec, ok = sec >= ATTEND_MIN * 60;
  el.innerHTML = `⏱ ${fmtMin(sec)} studied here${ok ? ` · <b>attended</b> ✓` : ` · counts as attended at ${ATTEND_MIN} min`}`;
  el.classList.toggle("ok", ok);
}
setInterval(() => {
  if (!studyId || document.visibilityState !== "visible") return;
  const playing = [...document.querySelectorAll("video")].some(v => !v.paused);
  if (!playing && Date.now() - lastAct > 120_000) return;
  pendingSec += 15;
  if (pendingSec >= 60) flushStudy(); else paintStudyTime();
}, 15_000);
addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushStudy(); });
addEventListener("pagehide", flushStudy);
function studyStrip() {
  const days = store.days(), out = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10); out.push([d, days[d] || 0]); }
  const max = Math.max(1800, ...out.map(x => x[1]));
  return `<div class="study-strip" aria-label="Study time over the last 14 days">${out.map(([d, v]) => `<span title="${d}: ${fmtMin(v)}"><i style="height:${Math.max(v ? 8 : 2, Math.round(100 * v / max))}%"></i><small>${new Date(d).toLocaleDateString("en-GB", { weekday: "narrow" })}</small></span>`).join("")}</div>`;
}

function route() { flushStudy(); studyId = null; tts.stop(); routeAsync().catch(e => { app.innerHTML = `<div class="wrap page-head"><h1>Couldn't load the course</h1><p class="muted">${esc(e.message)}</p></div>`; }); }
async function routeAsync() {
  const hh = location.hash.replace(/^#/, "") || "/";
  const [, ta, tb] = hh.split("/");
  if (lms.route(ta, tb)) { if (classroom) { classroom.dispose(); classroom = null; } return; }
  if (ta === "ske" || (ta === "track" && tb === "ske")) {
    if (classroom) { classroom.dispose(); classroom = null; }
    if (!(await loadSke())) return;
    try { localStorage.setItem("trcn-track", "ske"); } catch {}
    return ta === "ske" && tb ? viewSkePart(decodeURIComponent(tb)) : viewSkeHome();
  }
  if (ta === "track" && TRACKS[tb]) { if (await loadTrack(tb)) location.hash = "#/domains"; return; }
  if (ta === "module" && tb && trackOf(tb) !== TRACK && !(await loadTrack(trackOf(tb)))) return;
  if (!DATA) await loadTrack(TRACK);
  if (!DATA) return;
  if (classroom && !location.hash.startsWith("#/module/")) { classroom.dispose(); classroom = null; }
  const h = location.hash.replace(/^#/, "") || "/";
  const [, a, b] = h.split("/");
  if (!a) return viewHome();
  if (a === "domains") return viewDomains();
  if (a === "domain") return viewDomain(b);
  if (a === "module") return viewModule(b);
  if (a === "dashboard") return viewDashboard();
  if (a === "about") return viewAbout();
  if (/^sec-\d$/.test(a)) return; // in-page anchor
  return viewNotFound();
}

// Starts with the 2D classroom; upgrades to 3D when not in Lite mode and WebGL works.
function makeClassroom(stageEl) {
  const flat = createClassroom2D(stageEl);
  let cur = flat, dead = false;
  const st = { cast: [], scene: null, who: null };
  if (!lite.on) {
    import("./classroom3d.js").then(mod => {
      if (dead) return;
      const c = mod.createClassroom(stageEl);
      if (c.ok === false) { c.dispose(); stageEl.classList.remove("no-webgl"); return; }
      flat.dispose(); cur = c;
      c.setCast(st.cast); if (st.scene) c.setScene(...st.scene); c.speak(st.who);
    }).catch(() => {});
  }
  return {
    setCast(n) { st.cast = n; cur.setCast(n); },
    setScene(sc, n) { st.scene = [sc, n]; cur.setScene(sc, n); },
    speak(w) { st.who = w; cur.speak(w); },
    dispose() { dead = true; cur.dispose(); },
  };
}

async function startBg() {
  const canvas = $("#bg3d");
  const noop = { setMode() {} };
  if (lite.on) { canvas.style.display = "none"; document.body.classList.add("lite"); return noop; }
  try { return (await import("./scene3d.js")).startBackground(canvas); }
  catch { canvas.style.display = "none"; return noop; }
}

function setupLiteToggle() {
  const b = $("#liteBtn"); if (!b) return;
  const paint = () => { b.setAttribute("aria-pressed", lite.on); b.title = lite.on ? "Lite mode is on: 3D off to save data. Click to turn 3D on." : "Turn on Lite mode (saves data, no 3D)"; };
  paint();
  b.onclick = () => { lite.set(!lite.on); location.reload(); };
}

function registerSW() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:" || /^(localhost|127\.)/.test(location.hostname) && !location.search.includes("sw")) return;
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// Mount how-to animations whenever new content is rendered.
new MutationObserver(() => mountAll(app)).observe(app, { childList: true, subtree: true });

async function boot() {
  let bgMode = "hero";
  bg = { setMode(m) { bgMode = m; } };
  setupLiteToggle();
  registerSW();
  startBg().then(b => { bg = b; b.setMode(bgMode); });
  syncStage();
  lms.init({ app, esc, $, $$, setNav, bg: { setMode: m => bg.setMode(m) } }).then(() => { if (/^#\/(programmes?|account|certificate)/.test(location.hash)) route(); });
  $("#stageSelect").onchange = e => { store.setStage(e.target.value); route(); };
  tts.setNaturalEndpoint(CFG.aiEndpoint, CFG.naturalVoices);
  // Where the provider has chosen to narrate with their own cloned voice, use it for those languages.
  if (CFG.aiEndpoint) fetch(CFG.aiEndpoint.replace(/\/$/, "") + "/health").then(r => r.json()).then(h => (h.voices?.clone || []).forEach(l => tts.useVoice(l, `clone-${l}`))).catch(() => {});
  $("#learnSelect").value = store.learn(); document.documentElement.lang = store.learn();
  $("#learnSelect").onchange = e => setLearn(e.target.value);
  $("#menuBtn").onclick = () => $("#mainnav").classList.toggle("open");
  $("#mainnav").onclick = () => $("#mainnav").classList.remove("open");
  if (CFG.site === "demo") {
    const b = $("#demoBanner"); b.hidden = false;
    b.innerHTML = `Demo · sample modules from the Teaching and School Leadership courses. The complete courses are at <a href="${esc(CFG.fullCourseUrl)}">${esc(CFG.fullCourseUrl.replace(/^https?:\/\//, ""))}</a>`;
  }
  initTutor();
  paintOnline();
  // in-page section links shouldn't trigger routing
  document.addEventListener("click", e => {
    const a = e.target.closest("a[href^='#sec-']"); if (!a) return;
    e.preventDefault(); document.getElementById(a.getAttribute("href").slice(1))?.scrollIntoView({ behavior: "smooth" });
  });
  addEventListener("hashchange", route);
  route();
}
boot();
