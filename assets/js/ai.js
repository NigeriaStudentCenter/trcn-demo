// Online Tutor client. Uses the Cloudflare Worker when TRCN_CONFIG.aiEndpoint is set;
// otherwise falls back to an offline helper that searches the course text.
const STOP = new Set("a an the and or of to in on for with is are was were be been it this that these those as at by from what why how when who which do does did can could should would your you i we they he she my our their his her its not no yes if then than so into about".split(" "));

const endpoint = () => (window.TRCN_CONFIG?.aiEndpoint || "").replace(/\/$/, "");
export const aiOnline = () => !!endpoint();

function words(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9À-ɏḀ-ỿ\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
}

async function callWorker(body) {
  const r = await fetch(endpoint() + "/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error((await r.text()) || `Online Tutor error ${r.status}`);
  const j = await r.json();
  return j.reply;
}

// ---------- offline helpers ----------
function chunks(module) {
  if (!module) return [];
  const out = [];
  Object.values(module.sections || {}).forEach(s => {
    (s.md || "").split(/\n\s*\n/).forEach(p => {
      const t = p.replace(/[#*>|`_\\]/g, " ").replace(/\s+/g, " ").trim();
      if (t.length > 60) out.push({ heading: s.heading, text: t });
    });
  });
  return out;
}

function offlineAnswer(question, module, allModules) {
  const q = new Set(words(question));
  const pool = module ? chunks(module) : Object.values(allModules || {}).flatMap(m => chunks(m).map(c => ({ ...c, heading: `${m.id} ${m.title} · ${c.heading}` })));
  const scored = pool.map(c => {
    const w = words(c.text); let s = 0;
    w.forEach(x => { if (q.has(x)) s++; });
    return { ...c, s: s / Math.sqrt(w.length + 5) };
  }).filter(c => c.s > 0).sort((a, b) => b.s - a.s).slice(0, 2);
  if (!scored.length) {
    return "I'm running in offline mode, so I can only search the course text, and I couldn't find a close match. Try different words, or ask about a specific section of this module.";
  }
  return "Offline mode (searching the course text):\n\n" + scored.map(c => `• ${c.text.length > 420 ? c.text.slice(0, 420) + "…" : c.text}\n  — ${c.heading}`).join("\n\n");
}

function offlineFeedback(answer, model) {
  const a = new Set(words(answer)), m = [...new Set(words(model))];
  if (!answer.trim()) return "Write your answer first, then ask for feedback.";
  const hit = m.filter(w => a.has(w)), miss = m.filter(w => !a.has(w));
  const pct = m.length ? Math.round(100 * hit.length / m.length) : 0;
  let verdict = pct >= 55 ? "Strong answer: you covered most of the key ideas." : pct >= 30 ? "Good start: you covered some key ideas." : "Your answer misses several key ideas.";
  return `Offline check (keyword match, not the Online Tutor): ${verdict}\n\nKey ideas you mentioned: ${hit.slice(0, 8).join(", ") || "none detected"}\nIdeas to consider adding: ${miss.slice(0, 8).join(", ") || "none"}\n\nCompare with the model response, and discuss it with your facilitator or mentor.`;
}

// ---------- public API ----------
export async function askTutor(question, history, module, allModules) {
  if (!aiOnline()) return offlineAnswer(question, module, allModules);
  const context = module ? `Module ${module.id}: ${module.title}\n${module.standard}\n\n` +
    Object.entries(module.sections).map(([n, s]) => `## ${n}. ${s.heading}\n${s.md}`).join("\n\n").slice(0, 24000) : "";
  return callWorker({ mode: "tutor", context, messages: [...history, { role: "user", content: question }] });
}

export async function feedback({ question, answer, model, module }) {
  if (!aiOnline()) return offlineFeedback(answer, model);
  return callWorker({
    mode: "feedback",
    context: module ? `Module ${module.id}: ${module.title}. ${module.standard}` : "",
    messages: [{ role: "user", content: `Question: ${question}\n\nModel response (for the tutor only): ${model}\n\nTeacher's answer: ${answer}` }]
  });
}

export async function gradeQuiz({ question, answer, model, module }) {
  if (!aiOnline()) {
    const f = offlineFeedback(answer, model);
    const right = /Strong answer/.test(f);
    return { right, text: f };
  }
  const text = await callWorker({
    mode: "grade",
    context: module ? `Module ${module.id}: ${module.title}` : "",
    messages: [{ role: "user", content: `Question: ${question}\nExpected answer: ${model}\nTeacher's answer: ${answer}` }]
  });
  return { right: /^\s*CORRECT/i.test(text), text: text.replace(/^\s*(CORRECT|INCORRECT)\s*[:.-]?\s*/i, "") };
}
