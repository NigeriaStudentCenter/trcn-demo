// Learner accounts, TRCN MCPD programmes, certificates and the provider admin dashboard.
// Talks to the Cloudflare Worker (TRCN_CONFIG.aiEndpoint). Progress still lives in the browser first,
// and is copied to the learner's account when they are signed in, so it follows them across devices.
import qrcode from "../vendor/qrcode.esm.js";
import { store } from "./store.js";

const CFG = window.TRCN_CONFIG || {};
const API = () => (CFG.lmsEndpoint || CFG.aiEndpoint || "").replace(/\/$/, "");
const TOKEN_KEY = "trcn-lms-token";
const SKE_KEY = "trcn-ske-done";
const STATES = ["Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"];
const CATS = { SHORT_TERM: "Short Term Training", MEDIUM_TERM: "Medium Term Programme", LONG_TERM: "Long Term Education", STAKEHOLDER: "Stakeholder Programme" };
const MODES = { SELF_PACED: "Self-paced online", LIVE_WEBINAR: "Live webinar", IN_PERSON_WORKSHOP: "In-person workshop", CONFERENCE: "Conference" };

let D = null;           // helpers from app.js: { app, esc, $, $$, setNav, bg, reveal }
let ME = null;          // { user, trcn } when signed in
let READY = null;       // null = not checked yet; true/false after /health
const enabled = () => CFG.lms !== false && !!API() && READY !== false;

// ---------- API ----------
const tok = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
const setTok = t => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };
async function api(method, path, body) {
  const r = await fetch(API() + path, {
    method, headers: { "Content-Type": "application/json", ...(tok() ? { Authorization: `Bearer ${tok()}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const isCsv = (r.headers.get("Content-Type") || "").includes("text/csv");
  const data = isCsv ? await r.text() : await r.json().catch(() => ({}));
  if (r.status === 401 && tok()) { setTok(""); ME = null; paintAccountBtn(); }
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}

// ---------- progress sync ----------
// Merge so nothing a learner has done is ever lost: true wins over false, filled wins over empty.
function merge(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return [...new Set([...(a || []), ...(b || [])])];
  if (a && typeof a === "object" && b && typeof b === "object") {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = k in a ? merge(a[k], b[k]) : b[k];
    return out;
  }
  if (typeof a === "number" && typeof b === "number") return Math.max(a, b);
  if (a === true || b === true) return true;
  return (a === undefined || a === null || a === "" || a === false) ? b : a;
}
const skeLocal = () => { try { return JSON.parse(localStorage.getItem(SKE_KEY)) || []; } catch { return []; } };
let pushTimer = null, syncing = false;
async function pullAndMerge() {
  const remote = await api("GET", "/progress");
  const local = store.get();
  const mergedStd = merge(local, remote.standards?.data || {});
  mergedStd.stage = local.stage || remote.standards?.data?.stage || "Beginner";
  syncing = true;
  store.import(JSON.stringify(mergedStd));
  syncing = false;
  const ske = [...new Set([...skeLocal(), ...(remote.ske?.data?.done || [])])];
  try { localStorage.setItem(SKE_KEY, JSON.stringify(ske)); } catch {}
  await pushNow();
}
async function pushNow() {
  if (!tok()) return;
  await api("PUT", "/progress/standards", { data: store.get() });
  await api("PUT", "/progress/ske", { data: { done: skeLocal() } });
  setSyncNote(`Saved to your account ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
}
function schedulePush() {
  if (!tok() || syncing) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => pushNow().catch(() => setSyncNote("Not saved to your account yet (offline?). Your work is safe on this device.")), 2500);
}
function setSyncNote(t) { const el = document.getElementById("syncNote"); if (el) el.textContent = t; }

// ---------- shared UI bits ----------
function paintAccountBtn() {
  const b = document.getElementById("accountBtn"); if (!b) return;
  b.hidden = !enabled() || READY !== true;
  b.textContent = ME ? "👤 " + ((ME.user.name || ME.user.email).split(" ")[0]).slice(0, 14) : "Sign in";
  b.href = "#/account";
}
const page = (crumb, title, inner, lead = "") => `<div class="wrap page-head">${crumb ? `<div class="crumbs">${crumb}</div>` : ""}<h1>${title}</h1>${lead ? `<p class="lead muted">${lead}</p>` : ""}</div><div class="wrap lms" style="padding-bottom:4rem">${inner}</div>`;
const notice = (t, kind = "") => `<div class="card lms-note ${kind}">${t}</div>`;
const disabledPage = () => (CFG.lms !== false && READY === false) ? page("", "Accounts and certificates", notice("Learner accounts, certificates and TRCN credit tracking are being switched on. Please check back soon. Your progress is safe on this device in the meantime.")) : page("", "Accounts", notice(`Accounts, certificates and TRCN credits are available on the full course at <a href="${D.esc(CFG.fullCourseUrl || "https://trcncpd.com")}/#/account">${D.esc((CFG.fullCourseUrl || "https://trcncpd.com").replace(/^https?:\/\//, ""))}</a>.`));
// ---------- Interface language for the account and certificate pages ----------
// English is the master text. Hausa, Yoruba and Igbo are drafts for the language panels to review.
const UI_LANGS = { en: "English", ha: "Hausa", yo: "Yorùbá", ig: "Igbo" };
const T = {
  getStarted: { en: "Get started", ha: "Fara a nan", yo: "Bẹ̀rẹ̀ níbí", ig: "Malite ebe a" },
  allSet: { en: "You're all set", ha: "Komai ya kammala", yo: "Ohun gbogbo ti ṣetán", ig: "Ihe niile adịla njikere" },
  stepName: { en: "Add your full name and teaching level", ha: "Saka cikakken sunanka da matakin koyarwarka", yo: "Kọ orúkọ rẹ ní kíkún àti ìpele tí o ń kọ́", ig: "Tinye aha gị zuru ezu na ọkwa ị na-akụzi" },
  stepTrcn: { en: "Confirm your TRCN registration", ha: "Tabbatar da rajistarka ta TRCN", yo: "Jẹ́rìí sí ìforúkọsílẹ̀ TRCN rẹ", ig: "Kwado ndebanye aha gị na TRCN" },
  stepId: { en: "Confirm your identity once (NIN or BVN)", ha: "Tabbatar da ko kai wane ne sau ɗaya (NIN ko BVN)", yo: "Jẹ́rìí sí ẹni tí o jẹ́ lẹ́ẹ̀kan (NIN tàbí BVN)", ig: "Kwado onye ị bụ otu ugboro (NIN ma ọ bụ BVN)" },
  stepGo: { en: "Choose a programme and start learning", ha: "Zaɓi shiri ka fara koyo", yo: "Yan ètò kan kí o sì bẹ̀rẹ̀ ẹ̀kọ́", ig: "Họrọ mmemme ma malite ịmụ ihe" },
  stepsDone: { en: "{n} of {m} set-up steps done", ha: "An kammala mataki {n} cikin {m}", yo: "Ìgbésẹ̀ {n} nínú {m} ti parí", ig: "Agafela nzọụkwụ {n} n'ime {m}" },
  details: { en: "Your details", ha: "Bayananka", yo: "Àlàyé rẹ", ig: "Nkọwa gbasara gị" },
  trcnReg: { en: "TRCN registration", ha: "Rajistar TRCN", yo: "Ìforúkọsílẹ̀ TRCN", ig: "Ndebanye aha TRCN" },
  idTitle: { en: "Confirm your identity (once)", ha: "Tabbatar da ko kai wane ne (sau ɗaya)", yo: "Jẹ́rìí sí ẹni tí o jẹ́ (lẹ́ẹ̀kan)", ig: "Kwado onye ị bụ (otu ugboro)" },
  myCerts: { en: "My certificates", ha: "Takardun shaidata", yo: "Àwọn ìwé-ẹ̀rí mi", ig: "Asambodo m" },
  reminders: { en: "Email reminders", ha: "Tunatarwa ta imel", yo: "Ìránnilétí lórí ímeèlì", ig: "Ncheta site na email" },
  certTitle: { en: "Certificate of Completion", ha: "Takardar Shaidar Kammalawa", yo: "Ìwé-ẹ̀rí Ìparí Ẹ̀kọ́", ig: "Asambodo Mmecha" },
  certifies: { en: "This is to certify that", ha: "Wannan yana tabbatar da cewa", yo: "Èyí ń jẹ́rìí pé", ig: "Nke a na-agba akaebe na" },
  completed: { en: "has successfully completed the Mandatory Continuing Professional Development programme", ha: "ya kammala shirin Ci gaba da Horar da Ƙwarewa na Tilas cikin nasara", yo: "ti parí ètò Ìdàgbàsókè Iṣẹ́-ọwọ́ Tí Ó Pọn Dandan ní àṣeyọrí", ig: "emechala mmemme Mmepe Ọrụ Nkà Na-aga n'ihu Dị Mkpa nke ọma" },
  draft: { en: "", ha: "Fassarar gwaji ce; kwamitin harshe zai duba ta.", yo: "Ìtumọ̀ àkọ́kọ́ ni; ìgbìmọ̀ èdè yóò ṣàyẹ̀wò rẹ̀.", ig: "Nsụgharị mbụ; ndị otu asụsụ ga-enyocha ya." }
};
const uiLang = () => { try { return localStorage.getItem("trcn-ui-lang") || "en"; } catch { return "en"; } };
const tr = (k, vars = {}) => String((T[k] && (T[k][uiLang()] || T[k].en)) || k).replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "");
// English plus the chosen language underneath, so English-only readers (and TRCN) can always read it.
const bi = k => uiLang() === "en" ? D.esc(T[k].en) : `${D.esc(T[k].en)}<span class="lms-tr" lang="${uiLang()}">${D.esc(tr(k))}</span>`;
function langSwitch(onChange) {
  return `<div class="lms-langs no-print" role="group" aria-label="Language">${Object.entries(UI_LANGS).map(([k, v]) => `<button type="button" data-ui-lang="${k}" class="${uiLang() === k ? "on" : ""}" aria-pressed="${uiLang() === k}">${v}</button>`).join("")}${uiLang() !== "en" ? `<span class="muted small">${D.esc(tr("draft"))}</span>` : ""}</div>`;
}
function bindLangSwitch(rerender) {
  D.app.querySelectorAll("[data-ui-lang]").forEach(b => b.onclick = () => { try { localStorage.setItem("trcn-ui-lang", b.dataset.uiLang); } catch {} rerender(); });
}
function toast(msg, ms = 3500) {
  let t = document.getElementById("lmsToast");
  if (!t) { t = document.createElement("div"); t.id = "lmsToast"; t.className = "lms-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.innerHTML = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms);
}
function issuedNotice(ids) {
  if (!ids?.length) return false;
  toast(`🎉 All requirements met. Your certificate has been issued and emailed to you.`, 6000);
  location.hash = `#/certificate/${ids[0]}`;
  return true;
}
function fail(el, e) { el.innerHTML = notice(`⚠️ ${D.esc(e.message)}`, "bad"); }
function busy(btn, on, label) { if (!btn) return; btn.disabled = on; if (label) btn.textContent = label; }
function qrSvg(text, size = 4) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: size, margin: 2, scalable: true });
}
function downloadText(name, text, type = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const fmtDate = s => s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";

// ---------- sign in ----------
function viewSignIn(next = "#/account") {
  D.app.innerHTML = page("", "Sign in", `
    <div class="card lms-narrow">
      <form id="emailForm">
        <label class="lms-label">Your email address<input type="email" id="lmsEmail" required autocomplete="email" placeholder="you@example.com"></label>
        <button class="btn btn-primary" id="sendBtn">Send me a sign-in code</button>
      </form>
      <form id="codeForm" hidden>
        <p class="muted small" id="codeHint"></p>
        <label class="lms-label">6-digit code<input inputmode="numeric" pattern="[0-9]{6}" maxlength="6" id="lmsCode" required autocomplete="one-time-code"></label>
        <button class="btn btn-primary" id="verifyBtn">Sign in</button>
        <button type="button" class="btn" id="backBtn">Use a different email</button>
      </form>
      <div id="authMsg"></div>
      <p class="muted small" style="margin-top:1rem">No password needed. We email you a code each time you sign in. We keep your name, email, TRCN number and course progress to run the course and issue certificates, in line with the Nigeria Data Protection Act 2023. You can delete your account at any time.</p>
    </div>`, "Sign in to save your progress across devices, earn certificates and track your TRCN MCPD credits.");
  const msg = D.$("#authMsg"), ef = D.$("#emailForm"), cf = D.$("#codeForm");
  let email = "";
  ef.onsubmit = async e => {
    e.preventDefault(); msg.innerHTML = "";
    email = D.$("#lmsEmail").value.trim();
    busy(D.$("#sendBtn"), true, "Sending…");
    try {
      const r = await api("POST", "/auth/start", { email });
      ef.hidden = true; cf.hidden = false;
      D.$("#codeHint").textContent = `We sent a code to ${email}. Check your inbox (and spam folder). It expires in 10 minutes.`;
      if (r.devCode) D.$("#lmsCode").value = r.devCode;
      D.$("#lmsCode").focus();
    } catch (err) { fail(msg, err); }
    busy(D.$("#sendBtn"), false, "Send me a sign-in code");
  };
  D.$("#backBtn").onclick = () => { cf.hidden = true; ef.hidden = false; msg.innerHTML = ""; };
  cf.onsubmit = async e => {
    e.preventDefault(); msg.innerHTML = "";
    busy(D.$("#verifyBtn"), true, "Checking…");
    try {
      const r = await api("POST", "/auth/verify", { email, code: D.$("#lmsCode").value });
      setTok(r.token);
      ME = await api("GET", "/me"); paintAccountBtn();
      await pullAndMerge().catch(() => {});
      if (location.hash === next) { const [, a, b] = next.replace(/^#/, "").split("/"); lms.route(a, b); }
      else location.hash = next;
    } catch (err) { fail(msg, err); busy(D.$("#verifyBtn"), false, "Sign in"); }
  };
}

// ---------- account ----------
function trcnBlock(t) {
  if (!t) return `<p class="muted">Not checked yet.</p>`;
  if (!t.found) return `<p>❌ <b>${D.esc(t.reg_no)}</b> was not found on the TRCN register. Check the number on your TRCN certificate, or use your Teacher ID, NIN or the email you registered with TRCN.</p>`;
  const lic = t.licence_status === "VALID" ? `✅ Licence valid until ${D.esc(fmtDate(t.licence_expiry))}` : `⚠️ Licence status: ${D.esc(t.licence_status || "unknown")}${t.licence_expiry ? ` (expired ${D.esc(fmtDate(t.licence_expiry))})` : ""}. Completing approved CPD helps you renew.`;
  return `<p>✅ Registration <b>${D.esc(t.reg_no)}</b> confirmed on the TRCN register${t.name_on_register ? ` for <b>${D.esc(t.name_on_register)}</b>` : ""}.</p><p>${lic}</p><p class="muted small">Checked ${D.esc(fmtDate(t.checked_at))} with TRCN's public Teacher Verification service.</p>`;
}
async function viewAccount() {
  if (!tok()) return viewSignIn("#/account");
  D.app.innerHTML = page("", "My account", `<p class="muted">Loading…</p>`);
  try { ME = await api("GET", "/me"); paintAccountBtn(); } catch (e) { return viewSignIn("#/account"); }
  const u = ME.user;
  const mismatch = ME.trcn?.found && ME.trcn.name_on_register && u.name && !namesMatch(u.name, ME.trcn.name_on_register);
  const steps = [
    { done: !!(u.name && u.name.trim().split(/\s+/).length >= 2 && u.level), label: bi("stepName"), href: "#pName" },
    { done: !!ME.trcn?.found, label: bi("stepTrcn"), href: "#trcnNo" },
    ...(ME.identity?.live ? [{ done: ["VERIFIED", "APPROVED"].includes(ME.identity.check?.status), label: bi("stepId"), href: "#identity" }] : []),
    { done: false, label: bi("stepGo"), href: "#/programmes", go: true }
  ];
  const nDone = steps.filter(x => x.done).length, ready = steps.slice(0, -1).every(x => x.done);
  const stepper = `<div class="card lms-steps"><div class="lms-steps-head"><h3>${bi(ready ? "allSet" : "getStarted")}</h3><span class="muted small">${D.esc(tr("stepsDone", { n: nDone, m: steps.length - 1 }))}</span></div>
    <div class="progress"><i style="width:${Math.round(100 * nDone / (steps.length - 1))}%"></i></div>
    <ol>${steps.map((x, i) => `<li class="${x.done ? "ok" : ""}"><span class="dot">${x.done ? "✓" : i + 1}</span>${x.go ? `<a href="${x.href}">${x.label} →</a>` : x.done ? `<span>${x.label}</span>` : `<a href="${x.href}" data-jump>${x.label}</a>`}</li>`).join("")}</ol></div>`;
  D.app.innerHTML = page("", `Hello${u.name ? ", " + D.esc(u.name.split(" ")[0]) : ""}`, `
    ${langSwitch()}
    ${stepper}
    <div class="grid grid-2">
      <div class="card">
        <h3>${bi("details")}</h3>
        <form id="profileForm" class="lms-form">
          <label class="lms-label">Full name (as it should appear on certificates)<input id="pName" value="${D.esc(u.name)}" required maxlength="120" ${["VERIFIED", "APPROVED"].includes(ME.identity?.check?.status) ? "readonly title=\"Locked after your identity was confirmed\"" : ""}></label>
          <label class="lms-label">State<select id="pState"><option value="">Choose…</option>${STATES.map(s => `<option ${s === u.state ? "selected" : ""}>${s}</option>`).join("")}</select></label>
          <label class="lms-label">I teach in<select id="pLevel"><option value="">Choose…</option>${["Primary", "Secondary", "Tertiary"].map(l => `<option ${l === u.level ? "selected" : ""}>${l}</option>`).join("")}</select><span class="muted small">TRCN's minimum credits differ slightly for tertiary teachers.</span></label>
          <label class="lms-label">School<input id="pSchool" value="${D.esc(u.school)}" maxlength="160"></label>
          <label class="lms-label">Phone (optional)<input id="pPhone" value="${D.esc(u.phone)}" maxlength="30" inputmode="tel"></label>
          <p class="muted small">Email: ${D.esc(u.email)}</p>
          <label class="small lms-check"><input type="checkbox" id="pRem" ${u.reminders !== false ? "checked" : ""}> ${bi("reminders")}: a short email if I stop partway through a programme (at most one every two weeks)</label>
          <button class="btn btn-primary" id="saveProfile">Save</button> <span id="profileMsg" class="small"></span>
        </form>
      </div>
      <div class="card">
        <h3>${bi("trcnReg")}</h3>
        <div id="trcnState">${trcnBlock(ME.trcn)}</div>
        ${mismatch ? notice("⚠️ The name on your profile is different from the name on the TRCN register. Certificates use your profile name, so make sure it matches your TRCN record.", "warn") : ""}
        <form id="trcnForm" class="lms-form">
          <label class="lms-label">TRCN registration number<input id="trcnNo" value="${D.esc(ME.trcn?.reg_no || "")}" placeholder="e.g. KD/R/12345" required maxlength="60"></label>
          <button class="btn" id="trcnBtn">Check with TRCN</button>
        </form>
      </div>
    </div>
    <div class="card" style="margin-top:1.5rem" id="identity"><h3>${bi("idTitle")}</h3>
      <div id="idState">${identityBlock(ME.identity)}</div>
      ${ME.identity?.live && !["VERIFIED", "APPROVED", "NEEDS_REVIEW"].includes(ME.identity.check?.status) && (ME.identity.check?.attempts || 0) < 3 ? `
      <form id="idForm" class="lms-form">
        <p class="small">To make sure certificates and TRCN credits go to the right teacher, we check your identity once against the national records, using your NIN or your BVN. Use the same name on your profile as on your NIN/BVN.</p>
        <label class="lms-label">Check with<select id="idType"><option value="NIN">NIN (National Identification Number)</option><option value="BVN">BVN (Bank Verification Number)</option></select></label>
        <label class="lms-label">11-digit number<input id="idNumber" inputmode="numeric" pattern="[0-9]{11}" maxlength="11" autocomplete="off" required></label>
        <label class="small"><input type="checkbox" id="idConsent" required> I agree that my NIN/BVN and name are sent once to Smile ID, a licensed identity-verification provider, to confirm my identity. This course does not store my NIN or BVN; it keeps only the result.</label><br><br>
        <button class="btn btn-primary" id="idBtn">Confirm my identity</button></form>` : ""}
      ${ME.identity?.live && ME.identity.check?.status === "FAILED" && ME.identity.check.attempts >= 3 ? `<p class="small">You have used all 3 attempts. Please contact the course provider, who can confirm your identity another way.</p>` : ""}
    </div>
    <div class="card" style="margin-top:1.5rem"><h3>${bi("myCerts")}</h3><div id="myCerts"><p class="muted">Loading…</p></div>
      <p><a class="btn btn-primary" href="#/mcpd">My MCPD credits (3-year record) →</a> <a class="btn" href="#/programmes">Programmes →</a></p></div>
    <div class="card" style="margin-top:1.5rem">
      <h3>Progress</h3><p class="muted small" id="syncNote">Your progress is saved on this device and copied to your account.</p>
      <button class="btn" id="syncBtn">Sync now</button>
      ${u.isAdmin ? `<a class="btn" href="#/admin">Provider admin →</a>` : ""}
      <button class="btn" id="logoutBtn">Sign out</button>
      <details style="margin-top:1rem"><summary class="small">Delete my account</summary>
        <p class="small muted">This removes your details, TRCN check and saved progress from our system. Certificates already issued stay verifiable as a record of the award. This cannot be undone.</p>
        <button class="btn" id="deleteBtn">Delete my account</button></details>
    </div>`);
  bindLangSwitch(viewAccount);
  D.app.querySelectorAll("[data-jump]").forEach(a => a.onclick = e => { e.preventDefault(); const t = D.$(a.getAttribute("href")); if (t) { t.scrollIntoView({ behavior: "smooth", block: "center" }); t.focus?.(); } });
  D.$("#profileForm").onsubmit = async e => {
    e.preventDefault(); busy(D.$("#saveProfile"), true);
    try { ME = await api("PUT", "/me", { name: D.$("#pName").value, state: D.$("#pState").value, level: D.$("#pLevel").value, school: D.$("#pSchool").value, phone: D.$("#pPhone").value, reminders: D.$("#pRem").checked }); paintAccountBtn(); toast("✓ Profile saved"); viewAccount(); return; }
    catch (err) { D.$("#profileMsg").textContent = err.message; }
    busy(D.$("#saveProfile"), false);
  };
  D.$("#trcnForm").onsubmit = async e => {
    e.preventDefault(); busy(D.$("#trcnBtn"), true, "Checking with TRCN…");
    try { const r = await api("POST", "/me/trcn", { regNo: D.$("#trcnNo").value }); ME.trcn = r.trcn; if (r.trcn.found) { toast("✓ TRCN registration confirmed"); return viewAccount(); } D.$("#trcnState").innerHTML = trcnBlock(r.trcn); }
    catch (err) { D.$("#trcnState").innerHTML = notice(`⚠️ ${D.esc(err.message)}`, "bad"); }
    busy(D.$("#trcnBtn"), false, "Check with TRCN");
  };
  const idf = D.$("#idForm");
  if (idf) idf.onsubmit = async e => {
    e.preventDefault(); busy(D.$("#idBtn"), true, "Checking…");
    try {
      const r = await api("POST", "/me/identity", { idType: D.$("#idType").value, idNumber: D.$("#idNumber").value, consent: D.$("#idConsent").checked });
      D.$("#idNumber").value = "";
      ME.identity = r; viewAccount();
    } catch (err) { D.$("#idState").innerHTML = identityBlock(ME.identity) + notice(`⚠️ ${D.esc(err.message)}`, "bad"); busy(D.$("#idBtn"), false, "Confirm my identity"); }
  };
  D.$("#syncBtn").onclick = async () => { setSyncNote("Syncing…"); try { await pullAndMerge(); } catch (e) { setSyncNote(e.message); } };
  D.$("#logoutBtn").onclick = async () => { await api("POST", "/auth/logout").catch(() => {}); setTok(""); ME = null; paintAccountBtn(); location.hash = "#/"; };
  D.$("#deleteBtn").onclick = async () => {
    const typed = prompt("Type DELETE to delete your account permanently.");
    if (typed !== "DELETE") return;
    try { await api("DELETE", "/me"); setTok(""); ME = null; paintAccountBtn(); location.hash = "#/"; } catch (err) { alert(err.message); }
  };
  try {
    const { certificates } = await api("GET", "/my/certificates");
    const live = certificates.filter(c => !c.revoked);
    D.$("#myCerts").innerHTML = live.length ? `<ul class="lms-list">${live.map(c => `<li><a href="#/certificate/${D.esc(c.certificateId)}">🎓 ${D.esc(c.programmeTitle)}</a> <span class="muted small">${D.esc(fmtDate(c.issuedAt))} · ${c.credits != null ? `${c.credits} TRCN credits` : `${c.calculatedCredits ?? Math.floor(c.contactHours)} credit units, pending TRCN approval`}</span></li>`).join("")}</ul>` : `<p class="muted">No certificates yet. Complete a programme to earn one.</p>`;
  } catch (e) { fail(D.$("#myCerts"), e); }
}
function identityBlock(idn) {
  if (!idn?.live) return `<p class="muted small">Identity checks are not switched on yet.</p>`;
  const c = idn.check;
  if (!c) return `<p>Not done yet. You only need to do this once, before your first certificate.</p>`;
  if (c.status === "VERIFIED") return `<p>✅ Identity confirmed with your ${D.esc(c.id_type)}${c.resolved_name ? ` (${D.esc(c.resolved_name)})` : ""} on ${D.esc(fmtDate(c.checked_at))}.</p>`;
  if (c.status === "APPROVED") return `<p>✅ Identity confirmed by the course provider on ${D.esc(fmtDate(c.checked_at))}.</p>`;
  if (c.status === "NEEDS_REVIEW") return `<p>⏳ Your ${D.esc(c.id_type)} was confirmed, but the name on it is different from the name on the TRCN register. The course provider will review this. You do not need to do anything else.</p>`;
  return `<p>❌ The last check did not match: ${D.esc(c.note || "")} (${c.attempts} of 3 attempts used).</p>`;
}
function namesMatch(a, b) {
  const w = s => new Set(s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(x => x.length > 1));
  const A = w(a), B = w(b); let n = 0; A.forEach(x => B.has(x) && n++);
  return n >= Math.min(2, A.size, B.size);
}

// ---------- programmes ----------
const myStage = () => store.stage();
const calcCredits = p => p.creditsByStage ? p.creditsByStage[myStage()] : p.estimatedCredits;
const badge = p => p.approvedCredits != null
  ? `<span class="badge done">TRCN Approved: ${p.approvedCredits} PCU</span>`
  : `<span class="badge" title="TRCN formula: 1 credit unit per hour of training. TRCN confirms the value when it approves the programme.">${calcCredits(p)} credit units${p.creditsByStage ? ` at ${myStage()} stage` : ""} · pending TRCN approval</span>`;
const FORMULA = `TRCN's formula: 1 PCU credit point for each hour of qualitative training (for example, a 4-day workshop of 7 hours a day = 28 credit units, and TRCN's own 10-hour online course carries 10 PCU).`;
async function viewProgrammes() {
  D.app.innerHTML = page("", "Programmes and TRCN credits", `<p class="muted">Loading…</p>`);
  let list;
  try { list = (await api("GET", "/programmes")).programmes; } catch (e) { return fail(D.$(".lms"), e); }
  const groups = { teaching: "Teaching Standards", leadership: "School Leadership Standards", ske: "Subject Knowledge Enhancement (SKE)" };
  D.app.innerHTML = page("", "Programmes and TRCN credits", `
    <div id="continueBox"></div>
    ${tok() ? "" : notice(`<a href="#/account">Sign in</a> to track your progress towards each certificate and claim your credits.`)}
    ${Object.entries(groups).map(([k, name]) => `
      <div class="subtheme"><h3>${name}</h3></div>
      <div class="grid grid-3">${list.filter(p => p.course === k).map(p => `
        <a class="card module-card" href="#/programme/${D.esc(p.id)}">
          <span class="id">${D.esc(p.id)} · ${D.esc(CATS[p.category] || p.category)}</span>
          <h3>${D.esc(p.title.replace(/^.*?Domain/, "Domain").replace(/^Subject Knowledge Enhancement: /, ""))}</h3>
          <p class="small muted">${p.moduleCount} ${p.course === "ske" ? "parts" : "modules"} · about ${p.contactHours} hours</p>
          <div>${badge(p)}</div>
          <div class="row" id="pst-${D.esc(p.id)}"><span class="muted small">${tok() ? "Checking progress…" : ""}</span><span>Open →</span></div>
        </a>`).join("")}</div>`).join("")}
    <p class="muted small" style="margin-top:2rem">${FORMULA} Credit units are worked out for the stage you are working at (change it from the top bar), because higher stages include more activities. TRCN confirms the official value for each programme when it approves it. Only TRCN-approved programmes count towards your MCPD credits, and your credits are added to your TRCN profile after the provider submits your completion to TRCN.</p>`,
    "Each programme leads to a certificate. Credits count towards your TRCN Mandatory Continuing Professional Development (MCPD) requirement once TRCN approves the programme.");
  if (!tok()) return;
  let best = null;
  for (const p of list) {
    api("GET", `/programmes/${p.id}/status`).then(st => {
      const el = document.getElementById(`pst-${p.id}`); if (!el) return;
      const n = st.modules.filter(m => m.done).length;
      const score = st.certificate ? -1 : st.gates.filter(g => g.ok).length + n / Math.max(1, st.modules.length);
      if (n > 0 && score >= 0 && (!best || score > best.score)) {
        best = { score, p, st };
        const next = st.gates.find(g => !g.ok);
        const box = document.getElementById("continueBox");
        if (box) box.innerHTML = `<div class="card lms-continue"><div><span class="eyebrow">Continue where you left off</span><h3>${D.esc(p.title)}</h3><p class="small muted">${n} of ${st.modules.length} ${p.course === "ske" ? "parts" : "modules"} done${next ? ` · next: ${D.esc(next.label.split(" · ")[0])}` : ""}</p></div><a class="btn btn-primary" href="#/programme/${D.esc(p.id)}">Continue →</a></div>`;
      }
      el.firstElementChild.innerHTML = st.certificate ? `<span class="badge done">✓ Certificate issued</span>` : st.eligible ? `<span class="badge done">Ready for certificate</span>` : `${n}/${st.modules.length} done`;
    }).catch(() => {});
  }
}
async function viewProgramme(id) {
  D.app.innerHTML = page(`<a href="#/programmes">Programmes</a>`, "Programme", `<p class="muted">Loading…</p>`);
  let p;
  try { p = (await api("GET", "/programmes")).programmes.find(x => x.id === id); } catch (e) { return fail(D.$(".lms"), e); }
  if (!p) return D.app.innerHTML = page(`<a href="#/programmes">Programmes</a>`, "Not found", "");
  const facts = `<div class="lms-facts">
      <div><b>${p.approvedCredits != null ? p.approvedCredits : calcCredits(p)}</b><span>${p.approvedCredits != null ? "TRCN-approved credits" : `credit units${p.creditsByStage ? ` at ${D.esc(myStage())} stage` : ""} (pending TRCN approval)`}</span></div>
      <div><b>${p.hoursBreakdown ? p.hoursBreakdown[myStage()].total : p.contactHours} h</b><span>hours of training</span></div>
      <div><b>${p.moduleCount}</b><span>${p.course === "ske" ? "parts" : "modules"}</span></div>
      <div><b>${D.esc(CATS[p.category] || p.category)}</b><span>${D.esc(MODES[p.deliveryMode] || p.deliveryMode)}${p.trcnCourseCode ? ` · TRCN code ${D.esc(p.trcnCourseCode)}` : ""}</span></div></div>`;
  const STG = ["Beginner", "Proficient", "Mentor", "Distinguished"];
  const calcTable = p.hoursBreakdown ? `<details class="card" style="margin-bottom:1.5rem"><summary><b>How the credit units are worked out</b></summary>
      <p class="small">${FORMULA} The hours below come from this programme's content: study time (the module text at 100 words a minute), the video simulations with their pause-point discussions, the knowledge checks (3 minutes a question), and the activities your stage requires.</p>
      <div class="lms-scroll"><table class="t"><thead><tr><th>Stage</th><th>Study</th><th>Video</th><th>Knowledge checks</th><th>Activities</th><th>Total hours = PCU</th></tr></thead><tbody>
      ${STG.map(st => { const h = p.hoursBreakdown[st]; return `<tr${st === myStage() ? ' style="font-weight:700"' : ""}><td>${st}</td><td>${h.study} h</td><td>${h.video} h</td><td>${h.check} h</td><td>${h.activities} h</td><td>${h.total}</td></tr>`; }).join("")}
      </tbody></table></div><p class="muted small">Totals are rounded down to whole hours. TRCN confirms the official credit value when it approves the programme.</p></details>`
    : p.course === "ske" ? `<p class="muted small">${FORMULA} The SKE course is planned at about 20 study hours for each of its 11 sessions.</p>` : "";
  D.app.innerHTML = page(`<a href="#/programmes">Programmes</a> / ${D.esc(p.id)}`, D.esc(p.title), `${facts}${calcTable}<div id="progBody"></div>`);
  const body = D.$("#progBody");
  if (!tok()) { body.innerHTML = notice(`<a href="#/account">Sign in</a> to see what you still need to do for this certificate.`); return; }
  await pushNow().catch(() => {});
  let st;
  try { st = await api("GET", `/programmes/${id}/status`); } catch (e) { return fail(body, e); }
  const link = m => p.course === "ske" ? `#/ske/${m.id}` : `#/module/${m.id}`;
  const setup = st.gates.filter(g => ["profile", "trcn", "identity"].includes(g.key) && !g.ok);
  const startedAny = st.modules.some(m => m.done || m.seconds > 0);
  const ready = setup.length ? `<div class="card lms-ready" id="readyCard"><span class="eyebrow">${startedAny ? "Still to do" : "Before you start"}</span>
      <h3>${setup.length === 1 ? "One quick step" : `${setup.length} quick steps`} so nothing holds up your certificate</h3>
      <p class="small">Do ${setup.length === 1 ? "it" : "them"} now and your certificate can be issued the moment you finish the learning.</p>
      <ul class="lms-gates">${setup.map(g => `<li>⬜ ${D.esc(g.label.split(" · ")[0])}</li>`).join("")}</ul>
      ${setup.some(g => g.key === "trcn") ? `<form id="readyTrcn" class="lms-inline"><label class="lms-label">Your TRCN registration number<input id="rTrcn" placeholder="e.g. KD/R/12345" required maxlength="60" value="${D.esc(st.trcn?.reg_no || "")}"></label><button class="btn btn-primary">Check with TRCN</button></form><div id="readyMsg"></div>` : ""}
      ${setup.some(g => g.key !== "trcn") ? `<p><a class="btn" href="#/account">${setup.some(g => g.key === "identity") ? "Add your name and confirm your identity" : "Add your full name"} →</a></p>` : ""}</div>` : "";
  const a = st.attendance;
  const hm = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  const att = a ? `<div class="card" style="margin-top:1.5rem"><h3>Attendance and study time</h3>
      <div class="lms-facts lms-facts-sm"><div><b>${a.pct}%</b><span>attendance (${a.attended} of ${a.total} ${p.course === "ske" ? "parts" : "modules"})</span></div><div><b>${hm(a.seconds)}</b><span>active study logged</span></div><div><b>${a.activeDays}</b><span>days you studied</span></div></div>
      <div class="progress"><i style="width:${a.pct}%"></i></div>
      <p class="muted small">A ${p.course === "ske" ? "part" : "module"} counts as attended after ${a.minutesPerModule} minutes of active study on its page. Time only counts while the page is open and you are using it.${a.required ? ` This programme needs ${a.required}% attendance for the certificate.` : ""} The same record is used for live sessions if your provider runs them.</p></div>` : "";
  body.innerHTML = `${ready}
    <div class="card"><h3>Certificate requirements</h3>
      ${(() => { const n = st.gates.filter(g => g.ok).length; return `<div class="lms-req"><div class="progress"><i style="width:${Math.round(100 * n / st.gates.length)}%"></i></div><span class="small"><b>${n} of ${st.gates.length}</b> requirements met${st.certificate ? "" : n === st.gates.length ? "" : " · your certificate is issued automatically the moment the last one is met"}</span></div>`; })()}
      <ul class="lms-gates">${st.gates.map(g => `<li class="${g.ok ? "ok" : ""}">${g.ok ? "✅" : "⬜"} ${D.esc(g.label)}${!g.ok && g.key === "profile" ? ` · <a href="#/account">add your name</a>` : ""}${!g.ok && g.key === "trcn" ? ` · <a href="#/account">check your TRCN number</a>` : ""}${!g.ok && g.key === "identity" ? ` · <a href="#/account">confirm your identity</a>` : ""}${!g.ok && g.key === "signoff" ? ` · your tutor signs this off after reviewing your evidence` : ""}${g.key === "reflection" ? ` · <a href="#/reflection/${D.esc(id)}">${g.ok ? "view or edit" : "write your journal"}</a>` : ""}${g.key === "final" && !g.ok ? ` · <a href="#/assessment/${D.esc(id)}">take the final assessment</a>` : ""}${g.key === "evaluation" && !g.ok ? ` · <a href="#/evaluation/${D.esc(id)}">complete the survey</a>` : ""}</li>`).join("")}</ul>
      <p class="muted small">These are TRCN's 2026 rules for earning PCU credit points on an accredited provider course: module assessments at 70%+, a course reflection journal, a final assessment at 70%+ and a course evaluation survey.</p>
      <div id="certArea">${st.certificate ? `<a class="btn btn-primary" href="#/certificate/${D.esc(st.certificate.id)}">View your certificate →</a>` : st.eligible ? `<button class="btn btn-primary" id="issueBtn">Get my certificate</button>` : `<p class="muted small">Complete the requirements above to unlock your certificate.</p>`}</div>
    </div>
    <div class="card" style="margin-top:1.5rem"><h3>${p.course === "ske" ? "Parts" : "Modules"}</h3>
      <ul class="lms-list">${st.modules.map(m => `<li>${m.done ? "✅" : "⬜"} <a href="${link(m)}">${D.esc(m.id)}</a>${m.score != null ? ` <span class="muted small">knowledge check ${m.score}%</span>` : ""}${m.seconds ? ` <span class="muted small">· ${hm(m.seconds)} studied${m.attended ? " · attended" : ""}</span>` : ""}</li>`).join("")}</ul>
      ${p.course !== "ske" ? `<p class="muted small">Your stage is <b>${D.esc(st.stage)}</b>. A module is complete when the activities for your stage are ticked and you score 70%+ on its module assessment (knowledge check).</p>` : ""}
    </div>${att}`;
  const rf = D.$("#readyTrcn");
  if (rf) rf.onsubmit = async e => {
    e.preventDefault(); const b = rf.querySelector("button"); busy(b, true, "Checking…");
    try { const r = await api("POST", "/me/trcn", { regNo: D.$("#rTrcn").value }); if (ME) ME.trcn = r.trcn;
      if (r.trcn.found) { toast("✓ TRCN registration confirmed"); return viewProgramme(id); }
      D.$("#readyMsg").innerHTML = notice("We could not find that number on the TRCN register. Check it against your TRCN certificate and try again.", "warn");
    } catch (err) { fail(D.$("#readyMsg"), err); }
    busy(b, false, "Check with TRCN");
  };
  const ib = D.$("#issueBtn");
  if (ib) ib.onclick = async () => {
    busy(ib, true, "Issuing…");
    try { const r = await api("POST", "/certificates", { programmeId: id }); location.hash = `#/certificate/${r.certificate.certificateId}`; }
    catch (e) { fail(D.$("#certArea"), e); }
  };
}

// ---------- TRCN completion tasks: reflection journal, final assessment, evaluation ----------
const wc = t => (t.match(/[A-Za-z\u00C0-\u024F']+/g) || []).length;
const progTitle = async id => ((await api("GET", "/programmes")).programmes.find(x => x.id === id) || { title: id }).title;
async function viewReflection(id) {
  if (!tok()) return viewSignIn(`#/reflection/${id}`);
  D.app.innerHTML = page(`<a href="#/programme/${D.esc(id)}">${D.esc(id)}</a>`, "Course reflection journal", `<p class="muted">Loading…</p>`);
  const [title, r] = await Promise.all([progTitle(id), api("GET", `/programmes/${id}/reflection`)]);
  D.app.innerHTML = page(`<a href="#/programmes">Programmes</a> / <a href="#/programme/${D.esc(id)}">${D.esc(id)}</a>`, "Course reflection journal", `
    <div class="card"><p>Write about <b>${D.esc(title)}</b> in your own words (at least 250 words). These prompts help:</p>
      <ol class="small"><li>What were the two or three most useful ideas for your classroom or school?</li><li>What did you try with your learners or colleagues, and what happened?</li><li>What evidence shows a change (pupils' work, records, feedback)?</li><li>What will you do differently from now on, and how will you know it is working?</li></ol>
      <p class="muted small">Do not name pupils or describe any real safeguarding case. Use codes such as "Pupil A".</p>
      <textarea id="rText" rows="16" class="lms-text">${D.esc(r.reflection?.text || "")}</textarea>
      <p class="small"><span id="rCount"></span></p>
      <button class="btn btn-primary" id="rSave">Submit journal</button> <span id="rMsg" class="small"></span></div>`);
  const upd = () => { const n = wc(D.$("#rText").value); D.$("#rCount").textContent = `${n} words${n < 250 ? ` (${250 - n} more needed)` : " ✓"}`; };
  D.$("#rText").oninput = upd; upd();
  D.$("#rSave").onclick = async () => {
    try { const r = await api("PUT", `/programmes/${id}/reflection`, { text: D.$("#rText").value }); if (!issuedNotice(r.certificateIssued)) { toast("✓ Journal submitted"); location.hash = `#/programme/${id}`; } }
    catch (e) { D.$("#rMsg").textContent = e.message; }
  };
}
async function viewAssessment(id) {
  if (!tok()) return viewSignIn(`#/assessment/${id}`);
  const title = await progTitle(id);
  const hist = (await api("GET", `/programmes/${id}/assessment`)).attempts.filter(a => a.submitted_at);
  D.app.innerHTML = page(`<a href="#/programmes">Programmes</a> / <a href="#/programme/${D.esc(id)}">${D.esc(id)}</a>`, "Final assessment", `
    <div class="card" id="aIntro"><p><b>${D.esc(title)}</b></p>
      <ul class="small"><li>Up to 30 questions drawn from this programme's modules. Answer each one in a sentence or two, in your own words.</li>
      <li>You need <b>70% or more</b> to pass. Answers are marked on the server when you submit, so please do not refresh the page while it is marking.</li>
      <li>You have 2 hours, and up to 3 attempts in 24 hours. Your best score counts.</li></ul>
      ${hist.length ? `<p class="small">Previous attempts: ${hist.map(a => `${a.score}% (${D.esc(fmtDate(a.submitted_at))})`).join(" · ")}</p>` : ""}
      <button class="btn btn-primary" id="aStart">Start the assessment</button> <span id="aMsg" class="small"></span></div>
    <div id="aBody"></div>`);
  D.$("#aStart").onclick = async () => {
    busy(D.$("#aStart"), true, "Preparing…");
    let a;
    try { a = await api("POST", `/programmes/${id}/assessment/start`); } catch (e) { D.$("#aMsg").textContent = e.message; return busy(D.$("#aStart"), false, "Start the assessment"); }
    D.$("#aIntro").hidden = true;
    const key = `trcn-att-${a.attemptId}`;
    let saved = []; try { saved = JSON.parse(localStorage.getItem(key)) || []; } catch {}
    D.$("#aBody").innerHTML = `<form id="aForm" class="card"><p class="muted small">Time allowed until ${D.esc(new Date(a.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}. Your answers are kept on this device as you type.</p>
      ${a.questions.map((x, i) => `<div class="lms-q"><p><b>${x.n}.</b> ${D.esc(x.q)} <span class="muted small">(module ${D.esc(x.module)})</span></p><textarea rows="3" data-i="${i}" class="lms-text">${D.esc(saved[i] || "")}</textarea></div>`).join("")}
      <button class="btn btn-primary" id="aSubmit">Submit for marking</button> <span id="aSubMsg" class="small"></span></form>`;
    const boxes = [...D.app.querySelectorAll("textarea[data-i]")];
    boxes.forEach(t => t.oninput = () => { try { localStorage.setItem(key, JSON.stringify(boxes.map(b => b.value))); } catch {} });
    D.$("#aForm").onsubmit = async e => {
      e.preventDefault();
      const blank = boxes.filter(b => !b.value.trim()).length;
      if (blank && !confirm(`${blank} question(s) are blank and will be marked wrong. Submit anyway?`)) return;
      busy(D.$("#aSubmit"), true, "Marking… this can take up to a minute");
      try {
        const r = await api("POST", `/assessments/${a.attemptId}/submit`, { answers: boxes.map(b => b.value) });
        try { localStorage.removeItem(key); } catch {}
        if (r.certificateIssued?.length) toast("🎉 Passed, and every requirement is now met. Your certificate has been issued and emailed to you.", 7000);
        D.$("#aBody").innerHTML = `${r.certificateIssued?.length ? `<p><a class="btn btn-primary" href="#/certificate/${D.esc(r.certificateIssued[0])}">🎓 Open your certificate</a></p>` : ""}${notice(r.passed ? `✅ <b>Passed: ${r.score}%.</b> Well done.` : `<b>${r.score}%.</b> The pass mark is ${r.pass}%. Review the feedback below and the modules, then try again.`, r.passed ? "good" : "warn")}
          <div class="card">${r.results.map(x => `<div class="lms-q"><p>${x.correct ? "✅" : "❌"} <b>${x.n}.</b> ${D.esc(x.q)}</p><p class="small muted">Your answer: ${D.esc(x.answer || "(blank)")}</p><p class="small">${D.esc(x.feedback)}</p></div>`).join("")}</div>
          <p><a class="btn btn-primary" href="#/programme/${D.esc(id)}">Back to the programme</a></p>`;
        window.scrollTo(0, 0);
      } catch (err) { D.$("#aSubMsg").textContent = err.message; busy(D.$("#aSubmit"), false, "Submit for marking"); }
    };
  };
}
const EVAL = [["content", "The content was accurate and up to date"], ["relevance", "It was relevant to my work in Nigerian schools"], ["practical", "I can use what I learned in my classroom or school"], ["materials", "The examples, animations and templates were helpful"], ["platform", "The website was easy to use on my device"], ["recommend", "I would recommend this programme to a colleague"]];
async function viewEvaluation(id) {
  if (!tok()) return viewSignIn(`#/evaluation/${id}`);
  const title = await progTitle(id);
  D.app.innerHTML = page(`<a href="#/programmes">Programmes</a> / <a href="#/programme/${D.esc(id)}">${D.esc(id)}</a>`, "Course evaluation survey", `
    <form id="eForm" class="card"><p><b>${D.esc(title)}</b>: 1 = strongly disagree, 5 = strongly agree.</p>
      ${EVAL.map(([k, q]) => `<fieldset class="lms-rate"><legend>${D.esc(q)}</legend>${[1, 2, 3, 4, 5].map(v => `<label><input type="radio" name="${k}" value="${v}" required> ${v}</label>`).join("")}</fieldset>`).join("")}
      <label class="lms-label">Anything else you would like to tell us? (optional)<textarea name="comment" rows="4" class="lms-text" maxlength="2000"></textarea></label>
      <button class="btn btn-primary">Submit survey</button> <span id="eMsg" class="small"></span></form>`);
  D.$("#eForm").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { const r = await api("PUT", `/programmes/${id}/evaluation`, { ratings: Object.fromEntries(EVAL.map(([k]) => [k, f.get(k)])), comment: f.get("comment") }); if (!issuedNotice(r.certificateIssued)) { toast("✓ Thank you for your feedback"); location.hash = `#/programme/${id}`; } }
    catch (err) { D.$("#eMsg").textContent = err.message; }
  };
}

// ---------- my MCPD record ----------
const CAT_NAMES = { TRCN_WORKSHOPS: "TRCN capacity building: Workshops & Roundtables", ANNUAL_CONFERENCE: "Annual Conference of Registered Teachers", STAKEHOLDER: "Approved Stakeholders' Seminars & Workshops" };
async function viewMcpd() {
  if (!tok()) return viewSignIn("#/mcpd");
  D.app.innerHTML = page(`<a href="#/account">My account</a>`, "My MCPD credits", `<p class="muted">Loading…</p>`);
  let r;
  try { r = await api("GET", "/me/mcpd"); } catch (e) { return fail(D.$(".lms"), e); }
  const total = k => r.categories.reduce((a, c) => a + c[k], 0);
  const bar = (c) => {
    const pct = x => Math.min(100, Math.round(100 * x / Math.max(1, c.required)));
    return `<div class="mcpd-bar"><i class="ok" style="width:${pct(c.confirmed)}%"></i><i class="pend" style="width:${Math.min(100 - pct(c.confirmed), pct(c.pending + c.selfRecorded))}%"></i></div>`;
  };
  const statusLabel = { APPROVED: "✅ TRCN-approved programme", PENDING_TRCN_APPROVAL: "⏳ programme pending TRCN approval", SELF_RECORDED: "📝 recorded by you" };
  D.app.innerHTML = page(`<a href="#/account">My account</a>`, "My MCPD credits", `
    <div class="lms-facts">
      <div><b>${total("confirmed")}</b><span>credits from TRCN-approved programmes on this platform</span></div>
      <div><b>${total("pending")}</b><span>credit units from programmes pending TRCN approval</span></div>
      <div><b>${total("selfRecorded")}</b><span>credit units you recorded from other activities</span></div>
      <div><b>${r.minimum}</b><span>TRCN minimum within ${r.periodYears} years (${D.esc(r.level)})</span></div>
    </div>
    <div class="card"><h3>Your progress by TRCN category <span class="muted small">(since ${D.esc(fmtDate(r.since))})</span></h3>
      ${r.categories.map(c => `<div class="mcpd-row"><div><b>${D.esc(c.name)}</b><span class="muted small"> · ${c.confirmed + c.pending + c.selfRecorded} of ${c.required} minimum</span></div>${bar(c)}</div>`).join("")}
      <p class="muted small"><span class="key ok"></span> confirmed &nbsp; <span class="key pend"></span> pending approval or recorded by you. ${D.esc(r.formula || "")}</p>
      <p class="muted small">Minimums are from TRCN's Professional Standards for Nigerian Teachers (Table 1). Only TRCN can confirm your official total: check your MCPD record on the TRCN teachers' portal. Programmes on this platform count as approved stakeholders' programmes once TRCN approves them.</p></div>
    <div class="card" style="margin-top:1.5rem"><h3>Record another activity</h3>
      <p class="small muted">Keep track of TRCN workshops, the annual conference or other approved programmes you attended elsewhere. Credit units are worked out with TRCN's formula: hours of training.</p>
      <form id="mcpdForm" class="lms-form grid-2">
        <label class="lms-label">Activity title<input name="title" required maxlength="160" placeholder="e.g. TRCN capacity-building workshop on assessment"></label>
        <label class="lms-label">Category<select name="category">${Object.entries(CAT_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="lms-label">Organiser<input name="provider" maxlength="160" placeholder="e.g. TRCN Kaduna State Office"></label>
        <label class="lms-label">Date<input name="date" type="date" required max="${new Date().toISOString().slice(0, 10)}"></label>
        <label class="lms-label">Days<input id="mDays" type="number" min="0" step="1" value="1"></label>
        <label class="lms-label">Hours of training per day<input id="mHpd" type="number" min="0" step="0.5" value="7"></label>
        <label class="lms-label">Total hours of training<input name="hours" id="mHours" type="number" min="0.5" step="0.5" value="7" required><span class="muted small" id="mCalc"></span></label>
        <label class="lms-label">Evidence you hold<input name="evidence" maxlength="300" placeholder="e.g. Certificate of attendance no. 2381"></label>
        <div><button class="btn btn-primary">Add to my record</button> <span id="mcpdMsg" class="small"></span></div>
      </form></div>
    <div class="card" style="margin-top:1.5rem"><h3>Activities in this period</h3>
      ${r.items.length ? `<div class="lms-scroll"><table class="t"><thead><tr><th>Date</th><th>Activity</th><th>Category</th><th>Hours</th><th>Credit units</th><th>Status</th><th></th></tr></thead><tbody>
      ${r.items.map(i => `<tr><td class="small">${D.esc(fmtDate(i.date))}</td><td>${i.source === "platform" ? `<a href="#/certificate/${D.esc(i.id)}">${D.esc(i.title)}</a>` : D.esc(i.title)}${i.provider ? `<br><span class="muted small">${D.esc(i.provider)}</span>` : ""}</td><td class="small">${D.esc(CAT_NAMES[i.category] || i.category)}</td><td>${D.esc(i.hours)}</td><td><b>${i.credits}</b></td><td class="small">${statusLabel[i.status]}</td><td>${i.source === "self" ? `<button class="btn" data-del="${D.esc(i.id)}">Remove</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">Nothing yet. Complete a programme or record an activity above.</p>`}</div>`,
    "Track your credits towards TRCN's Mandatory Continuing Professional Development minimum.");
  const calc = () => { const h = (+D.$("#mDays").value || 0) * (+D.$("#mHpd").value || 0); if (h) D.$("#mHours").value = h; D.$("#mCalc").textContent = `= ${Math.floor(+D.$("#mHours").value || 0)} credit units`; };
  D.$("#mDays").oninput = calc; D.$("#mHpd").oninput = calc; D.$("#mHours").oninput = () => { D.$("#mCalc").textContent = `= ${Math.floor(+D.$("#mHours").value || 0)} credit units`; }; calc();
  D.$("#mcpdForm").onsubmit = async e => {
    e.preventDefault();
    try { await api("POST", "/me/mcpd", Object.fromEntries(new FormData(e.target).entries())); viewMcpd(); }
    catch (err) { D.$("#mcpdMsg").textContent = err.message; }
  };
  D.app.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { if (confirm("Remove this activity from your record?")) { await api("DELETE", `/me/mcpd/${b.dataset.del}`); viewMcpd(); } });
}

// ---------- certificate and verification ----------
function certificateHtml(c) {
  const credits = c.credits != null ? `${c.credits} TRCN PCU credit points${c.trcnCourseCode ? ` · Course code ${D.esc(c.trcnCourseCode)}` : ""}` : `${c.calculatedCredits ?? Math.floor(c.contactHours)} credit units (TRCN formula), pending TRCN approval`;
  return `<div class="cert" id="cert">
    <div class="cert-inner">
      <div class="cert-top"><span>${D.esc(c.providerName)}</span><span>${c.providerId ? `MCPD Provider No. ${D.esc(c.providerId)}` : "MCPD provider accreditation number pending"}</span></div>
      <p class="cert-kicker">${bi("certTitle")}</p>
      <p class="cert-small">${bi("certifies")}</p>
      <h2 class="cert-name">${D.esc(c.learnerName)}</h2>
      <p class="cert-small">TRCN Registration No. <b>${D.esc(c.trcnRegNo || "—")}</b></p>
      <p class="cert-small">${bi("completed")}</p>
      <h3 class="cert-prog">${D.esc(c.programmeTitle)}</h3>
      <p class="cert-small">${c.stage ? `at ${D.esc(c.stage)} stage · ` : ""}${D.esc(c.contactHours)} hours of training · ${credits}</p>
      <div class="cert-foot">
        <div><p class="cert-small">Completed ${D.esc(fmtDate(c.completedAt || c.issuedAt))}</p><p class="cert-small">Certificate ID <b>${D.esc(c.certificateId)}</b></p><p class="cert-tiny">Verification code ${D.esc(c.hash)}</p><p class="cert-tiny">Check this certificate at ${D.esc(c.verifyUrl)}</p></div>
        <div class="cert-qr">${qrSvg(c.verifyUrl)}</div>
      </div>
    </div></div>`;
}
async function viewCertificate(id) {
  D.app.innerHTML = page("", "Certificate", `<p class="muted">Loading…</p>`);
  let r;
  try { r = await api("GET", `/verify/${encodeURIComponent(id)}`); } catch (e) { return fail(D.$(".lms"), e); }
  if (!r.found) return D.app.innerHTML = page("", "Certificate not found", notice("We could not find that certificate."));
  const c = r.certificate;
  D.app.innerHTML = page(`<a href="#/account">My account</a>`, "Your certificate", `
    ${c.revoked ? notice(`⚠️ This certificate is no longer valid: ${D.esc(c.revokeReason)}`, "bad") : ""}
    ${langSwitch()}
    <div class="no-print lms-certbar">
      <button class="btn btn-primary" id="pdfBtn">⬇ Download PDF</button>
      <a class="btn" id="waBtn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`I have completed "${c.programmeTitle}" (TRCN MCPD). Verify my certificate: ${c.verifyUrl}`)}">Share on WhatsApp</a>
      <button class="btn" id="copyBtn">Copy verification link</button>
      <button class="btn" id="printBtn">Print</button>
      <a class="btn" href="#/verify/${D.esc(c.certificateId)}">Public verification page</a></div>
    ${certificateHtml(c)}
    <p class="muted small no-print" style="margin-top:1rem">Employers and TRCN officials can scan the QR code or open the verification link to confirm this certificate is genuine.</p>`);
  D.$("#printBtn").onclick = () => window.print();
  bindLangSwitch(() => viewCertificate(id));
  D.$("#copyBtn").onclick = async () => { try { await navigator.clipboard.writeText(c.verifyUrl); toast("✓ Link copied"); } catch { prompt("Copy this link:", c.verifyUrl); } };
  D.$("#pdfBtn").onclick = async () => {
    const b = D.$("#pdfBtn"); busy(b, true, "Preparing PDF…");
    try { await certificatePdf(c); } catch (e) { console.error(e); toast("Could not make the PDF here. Use Print and choose \"Save as PDF\"."); }
    busy(b, false, "⬇ Download PDF");
  };
}
// Vector PDF of the certificate (A4 landscape), drawn with jsPDF; the library loads only when needed.
function loadScript(src) { return new Promise((res, rej) => { if (window.jspdf) return res(); const el = document.createElement("script"); el.src = src; el.onload = res; el.onerror = rej; document.head.appendChild(el); }); }
async function certificatePdf(c) {
  const latin1 = s => /^[\x00-\xFF]*$/.test(String(s || ""));
  if (uiLang() !== "en" || ![c.learnerName, c.programmeTitle, c.providerName].every(latin1)) { toast("Choose \"Save as PDF\" as the printer to keep the translated lines."); window.print(); return; } // names with letters outside the PDF font: use the browser's own PDF
  await loadScript("assets/vendor/jspdf.umd.min.js");
  const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = 297, H = 210, teal = [15, 118, 110], ink = [27, 42, 35], soft = [92, 111, 102];
  doc.setDrawColor(...teal); doc.setLineWidth(1.2); doc.rect(8, 8, W - 16, H - 16); doc.setLineWidth(0.4); doc.rect(11, 11, W - 22, H - 22);
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...teal);
  doc.text(String(c.providerName).toUpperCase(), 18, 20);
  doc.text(c.providerId ? `MCPD PROVIDER NO. ${c.providerId}` : "MCPD PROVIDER ACCREDITATION NUMBER PENDING", W - 18, 20, { align: "right" });
  const center = (txt, y, size, style = "normal", font = "times", color = ink) => { doc.setFont(font, style); doc.setFontSize(size); doc.setTextColor(...color); doc.text(String(txt), W / 2, y, { align: "center", maxWidth: 230 }); };
  center("Certificate of Completion", 44, 30, "bold", "times", [15, 61, 46]);
  center("This is to certify that", 58, 13, "normal", "times", soft);
  center(c.learnerName, 74, 28, "bold", "times", [11, 46, 34]);
  center(`TRCN Registration No. ${c.trcnRegNo || "-"}`, 83, 11, "normal", "helvetica", soft);
  center("has successfully completed the Mandatory Continuing Professional Development programme", 95, 12, "normal", "times", soft);
  center(c.programmeTitle, 107, 17, "bold", "times", [15, 61, 46]);
  const credits = c.credits != null ? `${c.credits} TRCN MCPD credits${c.trcnCourseCode ? `  |  Course code ${c.trcnCourseCode}` : ""}` : `${c.calculatedCredits ?? Math.floor(c.contactHours)} credit units (TRCN formula), pending TRCN approval`;
  center(`${c.stage ? `${c.stage} stage  |  ` : ""}${c.contactHours} hours of training  |  ${credits}`, 121, 11, "normal", "helvetica", ink);
  const done = new Date(c.completedAt || c.issuedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...ink);
  doc.text(`Completed ${done}`, 20, 160); doc.setFont("helvetica", "bold"); doc.text(`Certificate ID ${c.certificateId}`, 20, 167);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...soft);
  doc.text(`Verification code ${c.hash}`, 20, 174); doc.text(`Check this certificate at ${c.verifyUrl}`, 20, 179);
  if (c.identityVerified) doc.text(`Identity confirmed (${String(c.identityMethod || "").replace("+REVIEW", " + review")})`, 20, 184);
  const q = qrcode(0, "M"); q.addData(c.verifyUrl); q.make();
  const n = q.getModuleCount(), size = 34, cell = size / n, x0 = W - 20 - size, y0 = 150;
  doc.setFillColor(255, 255, 255); doc.rect(x0 - 2, y0 - 2, size + 4, size + 4, "F"); doc.setFillColor(0, 0, 0);
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) doc.rect(x0 + k * cell, y0 + r * cell, cell + 0.02, cell + 0.02, "F");
  doc.save(`TRCN-CPD-certificate-${c.certificateId}.pdf`);
  toast("✓ PDF downloaded");
}
async function viewVerify(id) {
  D.app.innerHTML = page("", "Verify a certificate", `
    <form id="vForm" class="card lms-narrow"><label class="lms-label">Certificate ID<input id="vId" value="${D.esc(id || "")}" placeholder="TCPD-XXXX-XXXX-XXXX" required></label><button class="btn btn-primary">Check</button></form>
    <div id="vOut" style="margin-top:1.5rem"></div>`, "Employers, schools and TRCN officials can check that a certificate from this platform is genuine.");
  D.$("#vForm").onsubmit = e => { e.preventDefault(); location.hash = `#/verify/${encodeURIComponent(D.$("#vId").value.trim().toUpperCase())}`; };
  if (!id) return;
  const out = D.$("#vOut");
  try {
    const r = await api("GET", `/verify/${encodeURIComponent(id)}`);
    if (!r.found) return out.innerHTML = notice(`❌ No certificate with ID <b>${D.esc(id)}</b> was issued by this platform.`, "bad");
    const c = r.certificate;
    const ok = c.intact && !c.revoked;
    out.innerHTML = notice(ok ? `✅ <b>Genuine and valid.</b> This certificate was issued by ${D.esc(c.providerName)} and its details have not been changed.` : c.revoked ? `⚠️ <b>No longer valid.</b> ${D.esc(c.revokeReason)}` : `❌ <b>Details do not match our records.</b> Do not accept this certificate.`, ok ? "good" : "bad")
      + `<div class="card" style="margin-top:1rem"><table class="t"><tbody>
        <tr><th>Name</th><td>${D.esc(c.learnerName)}</td></tr><tr><th>TRCN Reg. No.</th><td>${D.esc(c.trcnRegNo || "—")}</td></tr>
        <tr><th>Programme</th><td>${D.esc(c.programmeTitle)}</td></tr><tr><th>Credits</th><td>${c.credits != null ? `${c.credits} (TRCN approved${c.trcnCourseCode ? `, code ${D.esc(c.trcnCourseCode)}` : ""})` : `${c.calculatedCredits ?? Math.floor(c.contactHours)} credit units by TRCN's hours formula, pending TRCN approval`}</td></tr>
        <tr><th>Hours of training</th><td>${D.esc(c.contactHours)}</td></tr><tr><th>Completed</th><td>${D.esc(fmtDate(c.completedAt || c.issuedAt))}</td></tr>
        <tr><th>Provider</th><td>${D.esc(c.providerName)}${c.providerId ? ` (MCPD Provider No. ${D.esc(c.providerId)})` : ""}</td></tr>
        <tr><th>Verification code</th><td><code>${D.esc(c.hash)}</code></td></tr></tbody></table></div>
        <p class="muted small">To check the teacher's TRCN registration and licence, use TRCN's own <a href="https://trcn.gov.ng/search-register" target="_blank" rel="noopener">register search</a>.</p>`;
  } catch (e) { fail(out, e); }
}

// ---------- admin ----------
async function viewAdmin(tab = "overview") {
  if (!tok()) return viewSignIn("#/admin");
  if (!ME) try { ME = await api("GET", "/me"); } catch { return viewSignIn("#/admin"); }
  if (!ME.user.isAdmin) return D.app.innerHTML = page("", "Provider admin", notice("This area is for the course provider's administrators."));
  const tabs = { overview: "Overview", programmes: "Programmes & credits", learners: "Learners", evaluations: "Evaluations", export: "TRCN export", media: "Voice & video", settings: "Settings" };
  D.app.innerHTML = page("", "Provider admin", `<nav class="lms-tabs">${Object.entries(tabs).map(([k, v]) => `<a href="#/admin/${k}" class="${k === tab ? "on" : ""}">${v}</a>`).join("")}</nav><div id="adm"><p class="muted">Loading…</p></div>`);
  const el = D.$("#adm");
  try {
    if (tab === "overview") return adminOverview(el);
    if (tab === "programmes") return adminProgrammes(el);
    if (tab === "learners") return adminLearners(el);
    if (tab === "export") return adminExport(el);
    if (tab === "evaluations") return adminEvals(el);
    if (tab === "settings") return adminSettings(el);
    if (tab === "media") return adminMedia(el);
    if (tab.startsWith("learner-")) return adminLearner(el, tab.slice(8));
  } catch (e) { fail(el, e); }
}
async function adminOverview(el) {
  const o = await api("GET", "/admin/overview");
  el.innerHTML = `<div class="lms-facts">
    <div><b>${o.learners}</b><span>learners</span></div><div><b>${o.trcnConfirmed}</b><span>TRCN numbers confirmed</span></div>
    <div><b>${o.certificates}</b><span>valid certificates</span></div><div><b>${o.notExported}</b><span>not yet exported to TRCN</span></div>
    <div><b>${o.activeLast30}</b><span>active in the last 30 days</span></div></div>
    <div class="card"><p>Sign-in emails: <b>${D.esc(o.email)}</b></p><p>Identity checks (NIN/BVN): <b>${D.esc(o.identity)}</b>${o.identityReview ? ` · <b>${o.identityReview}</b> waiting for your review (see Learners)` : ""}</p><p>Direct submission to TRCN: <b>${D.esc(o.trcnSubmit)}</b></p></div>`;
}
async function adminProgrammes(el) {
  const list = (await api("GET", "/programmes")).programmes;
  el.innerHTML = `<p class="muted small"><b>Credit units are calculated with TRCN's formula</b> (Professional Standards for Nigerian Teachers, s.7.4): one credit unit per hour of qualitative training, e.g. 4 days × 7 hours = 28. The hours come from each programme's content at each stage. Type a number in <b>Hours</b> only to replace the calculation with your own figure.</p>
    <p class="muted small">When TRCN approves a programme in the MCPD provider portal, set it to <b>Approved</b> and enter the credit value and course code TRCN assigned. Certificates already issued for that programme are then re-issued automatically with the approved credits.</p>
    <div class="lms-scroll"><table class="t lms-table"><thead><tr><th>Programme</th><th>Hours</th><th>Category</th><th>Delivery</th><th>Cap</th><th>Status</th><th>TRCN code</th><th>Approved credits</th><th>Shows as</th><th></th></tr></thead><tbody>
    ${list.map(p => `<tr data-id="${D.esc(p.id)}"><td><b>${D.esc(p.id)}</b><br><span class="small muted">${D.esc(p.title)}</span></td>
      <td><input type="number" min="0" name="contactHours" placeholder="auto" value="${p.hoursBreakdown ? "" : p.contactHours}" style="width:5em">${p.creditsByStage ? `<div class="small muted" style="margin-top:.3rem">B ${p.creditsByStage.Beginner} · P ${p.creditsByStage.Proficient}<br>M ${p.creditsByStage.Mentor} · D ${p.creditsByStage.Distinguished}</div>` : ""}</td>
      <td><select name="category">${Object.entries(CATS).map(([k, v]) => `<option value="${k}" ${k === p.category ? "selected" : ""}>${v}</option>`).join("")}</select></td>
      <td><select name="deliveryMode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}" ${k === p.deliveryMode ? "selected" : ""}>${v}</option>`).join("")}</select></td>
      <td><input type="number" min="0" name="cap" placeholder="none" style="width:5em"></td>
      <td><select name="approvalStatus">${["DRAFT", "SUBMITTED", "APPROVED"].map(s => `<option ${s === p.approvalStatus ? "selected" : ""}>${s}</option>`).join("")}</select></td>
      <td><input name="trcnCourseCode" value="${D.esc(p.trcnCourseCode)}" style="width:9em"></td>
      <td><input type="number" min="0" name="approvedCredits" value="${p.approvedCredits ?? ""}" style="width:5em"></td>
      <td class="small">${D.esc(p.badge)}</td><td><button class="btn" data-save>Save</button></td></tr>`).join("")}
    </tbody></table></div><div id="progMsg"></div>`;
  el.querySelectorAll("[data-save]").forEach(b => b.onclick = async () => {
    const tr = b.closest("tr"), v = n => tr.querySelector(`[name=${n}]`).value;
    busy(b, true, "…");
    try {
      const r = await api("PUT", `/admin/programmes/${tr.dataset.id}`, { contactHours: v("contactHours"), category: v("category"), deliveryMode: v("deliveryMode"), cap: v("cap"), approvalStatus: v("approvalStatus"), trcnCourseCode: v("trcnCourseCode"), approvedCredits: v("approvedCredits") });
      D.$("#progMsg").innerHTML = notice(`✓ Saved ${D.esc(tr.dataset.id)}.${r.reissued ? ` ${r.reissued} certificate(s) re-issued with the approved credits.` : ""}`, "good");
      tr.querySelector("td:nth-last-child(2)").textContent = r.programmes.find(x => x.id === tr.dataset.id).badge;
    } catch (e) { fail(D.$("#progMsg"), e); }
    busy(b, false, "Save");
  });
}
async function adminLearners(el, q = "") {
  const { learners } = await api("GET", `/admin/learners?q=${encodeURIComponent(q)}`);
  el.innerHTML = `<form id="lq" class="lms-inline"><input id="lqv" value="${D.esc(q)}" placeholder="Search name, email or TRCN number"><button class="btn">Search</button></form>
    <div class="lms-scroll"><table class="t lms-table"><thead><tr><th>Name</th><th>Email</th><th>State</th><th>TRCN number</th><th>Licence</th><th>Identity</th><th>Certificates</th><th>Last sign-in</th></tr></thead><tbody>
    ${learners.map(l => `<tr><td><a href="#/admin/learner-${D.esc(l.id)}">${D.esc(l.name || "(no name)")}</a></td><td>${D.esc(l.email)}</td><td>${D.esc(l.state || "")}</td>
      <td>${l.reg_no ? `${l.found ? "✅" : "❌"} ${D.esc(l.reg_no)}` : "—"}</td><td>${D.esc(l.licence_status || "")}</td><td>${{ VERIFIED: "✅", APPROVED: "✅ manual", NEEDS_REVIEW: "⏳ review", FAILED: "❌" }[l.identity] || "—"}</td><td>${l.certs}</td><td class="small">${D.esc(fmtDate(l.last_login))}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">No learners found.</td></tr>`}
    </tbody></table></div>`;
  D.$("#lq").onsubmit = e => { e.preventDefault(); adminLearners(el, D.$("#lqv").value); };
}
async function adminLearner(el, id) {
  const d = await api("GET", `/admin/learners/${id}`);
  el.innerHTML = `<p><a href="#/admin/learners">← All learners</a></p>
    <div class="card"><h3>${D.esc(d.user.name || d.user.email)}</h3><p class="small">${D.esc(d.user.email)} · ${D.esc(d.user.state)} · ${D.esc(d.user.school)}</p>${trcnBlock(d.trcn)}
      <h4>Identity</h4>${identityBlock(d.identity)}
      ${d.identity?.live && !["VERIFIED", "APPROVED"].includes(d.identity.check?.status) ? `<button class="btn" id="idApprove">Confirm identity manually</button> ` : ""}${d.identity?.check ? `<button class="btn" id="idReset">Reset identity check</button>` : ""}
      <p class="muted small">Confirm manually only after seeing official ID (for example a NIN slip or ID card) that matches the TRCN register name. Reset gives the teacher 3 new attempts and unlocks their name.</p></div>
    ${d.programmes.map(p => `<div class="card" style="margin-top:1rem"><h4>${D.esc(p.id)} · ${D.esc(p.title)}</h4>
      <ul class="lms-gates">${p.gates.map(g => `<li class="${g.ok ? "ok" : ""}">${g.ok ? "✅" : "⬜"} ${D.esc(g.label)}</li>`).join("")}</ul>
      ${p.attendance ? `<p class="small">Attendance <b>${p.attendance.pct}%</b> (${p.attendance.attended} of ${p.attendance.total}) · ${Math.round(p.attendance.seconds / 360) / 10} h active study · ${p.attendance.activeDays} day(s)</p>` : ""}
      ${p.needsSignoff ? `<button class="btn" data-sign="${D.esc(p.id)}" data-on="${p.gates.find(g => g.key === "signoff")?.ok ? 1 : 0}">${p.gates.find(g => g.key === "signoff")?.ok ? "Remove sign-off" : "Sign off this learner"}</button>` : ""}
      ${p.certificate ? `<a class="btn" href="#/certificate/${D.esc(p.certificate.id)}">Certificate ${D.esc(p.certificate.id)}</a> <button class="btn" data-revoke="${D.esc(p.certificate.id)}">Revoke</button>` : ""}</div>`).join("")}`;
  const ia = el.querySelector("#idApprove"), ir = el.querySelector("#idReset");
  if (ia) ia.onclick = async () => { const note = prompt("How did you confirm this teacher's identity? (e.g. 'Saw NIN slip, name matches TRCN register')"); if (!note) return; await api("POST", "/admin/identity", { userId: id, note }); adminLearner(el, id); };
  if (ir) ir.onclick = async () => { if (!confirm("Reset this teacher's identity check?")) return; await api("POST", "/admin/identity", { userId: id, action: "reset" }); adminLearner(el, id); };
  el.querySelectorAll("[data-sign]").forEach(b => b.onclick = async () => {
    const remove = b.dataset.on === "1";
    const note = remove ? "" : prompt("Sign-off note (e.g. evidence reviewed, checkpoints passed):", "Evidence reviewed and checkpoints passed");
    if (!remove && note === null) return;
    await api("POST", "/admin/signoff", { userId: id, programmeId: b.dataset.sign, note, remove }); adminLearner(el, id);
  });
  el.querySelectorAll("[data-revoke]").forEach(b => b.onclick = async () => {
    const reason = prompt("Reason for revoking this certificate (shown on the verification page):");
    if (!reason) return;
    await api("POST", `/admin/certificates/${b.dataset.revoke}/revoke`, { reason }); adminLearner(el, id);
  });
}
async function adminEvals(el) {
  const r = await api("GET", "/admin/evaluations");
  if (!r.programmes.length) return el.innerHTML = notice("No evaluation surveys yet.");
  el.innerHTML = `<div class="lms-scroll"><table class="t lms-table"><thead><tr><th>Programme</th><th>Responses</th>${EVAL.map(([, q]) => `<th class="small">${D.esc(q)}</th>`).join("")}</tr></thead><tbody>
    ${r.programmes.map(p => `<tr><td><b>${D.esc(p.id)}</b></td><td>${p.n}</td>${EVAL.map(([k]) => `<td>${p.averages[k]} / 5</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    ${r.programmes.map(p => p.comments.length ? `<div class="card" style="margin-top:1rem"><h4>${D.esc(p.id)}: recent comments</h4><ul class="small">${p.comments.map(c => `<li>${D.esc(c.text)} <span class="muted">(${D.esc(fmtDate(c.at))})</span></li>`).join("")}</ul></div>` : "").join("")}`;
}
async function adminExport(el) {
  const list = (await api("GET", "/programmes")).programmes;
  el.innerHTML = `<div class="card"><h3>Export completions for the TRCN MCPD provider portal</h3>
    <p>TRCN adds credits to teachers' profiles from completions that providers submit through the MCPD provider portal. Download completions here as a spreadsheet (CSV, opens in Excel) and upload them in the portal.</p>
    <form id="exForm" class="lms-form">
      <label class="lms-label">Programme<select id="exProg"><option value="">All programmes</option>${list.map(p => `<option value="${D.esc(p.id)}">${D.esc(p.id)} · ${D.esc(p.title)}</option>`).join("")}</select></label>
      <label><input type="checkbox" id="exApproved" checked> Only programmes TRCN has approved (only these earn credits)</label><br>
      <label><input type="checkbox" id="exNew" checked> Only completions not exported before</label><br>
      <label><input type="checkbox" id="exMark"> Mark these as exported (so they are not exported again)</label><br><br>
      <button class="btn btn-primary">Download CSV</button></form><div id="exMsg"></div>
    <p class="muted small">Check the column names against the upload template in the MCPD provider portal before your first upload. The file includes the TRCN number, programme code, credits, completion date and each certificate's ID, verification code and link.</p></div>
    <div class="card" style="margin-top:1rem"><h3>Direct submission to TRCN</h3><p class="small">TRCN has not published an API for providers to submit completions. If TRCN gives you one, it can be switched on in the Worker settings (TRCN_SUBMIT_URL and TRCN_SUBMIT_KEY), and this button will send new completions straight to TRCN.</p><button class="btn" id="subBtn">Submit new completions to TRCN</button><div id="subMsg"></div></div>`;
  D.$("#exForm").onsubmit = async e => {
    e.preventDefault();
    const qs = new URLSearchParams({ programme: D.$("#exProg").value, approved: D.$("#exApproved").checked ? "1" : "", new: D.$("#exNew").checked ? "1" : "", mark: D.$("#exMark").checked ? "1" : "" });
    try {
      const csv = await api("GET", `/admin/export.csv?${qs}`);
      const rows = csv.trim().split(/\r?\n/).length - 1;
      if (!rows) return D.$("#exMsg").innerHTML = notice("No completions match those options.");
      downloadText(`trcn-completions-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      D.$("#exMsg").innerHTML = notice(`✓ Downloaded ${rows} completion(s).`, "good");
    } catch (err) { fail(D.$("#exMsg"), err); }
  };
  D.$("#subBtn").onclick = async () => { try { const r = await api("POST", "/admin/trcn-submit"); D.$("#subMsg").innerHTML = notice(`Sent ${r.results.length}.`, "good"); } catch (e) { fail(D.$("#subMsg"), e); } };
}
// ---------- Voice & video: clone the provider's voice, make narrations, send them to a HeyGen avatar ----------
const NARRATORS = [["clone-en", "Your voice · English"], ["clone-ha", "Your voice · Hausa"], ["clone-yo", "Your voice · Yorùbá"], ["clone-ig", "Your voice · Igbo"],
  ["spitch-amina", "Amina · Hausa (Spitch)"], ["spitch-zainab", "Zainab · Hausa (Spitch)"], ["spitch-sade", "Sade · Yorùbá (Spitch)"], ["spitch-funmi", "Funmi · Yorùbá (Spitch)"],
  ["spitch-ngozi", "Ngozi · Igbo (Spitch)"], ["spitch-amara", "Amara · Igbo (Spitch)"], ["ezinne", "Ezinne · English (Azure)"]];
async function adminMedia(el) {
  const [{ settings: s }, health, list] = await Promise.all([api("GET", "/admin/settings"), fetch(API() + "/health").then(r => r.json()).catch(() => ({})), api("GET", "/admin/media").catch(() => ({ items: [] }))]);
  const cloned = !!s.clone_voice_id, use = new Set(String(s.clone_use || "").split(",").filter(Boolean));
  const L = { en: "English", ha: "Hausa", yo: "Yorùbá", ig: "Igbo" };
  el.innerHTML = `
  <div class="card lms-form"><h3>1. Your voice</h3>
    <p class="small">${cloned ? "✅ Your voice is set up. Upload a new recording below to replace it." : "Record 20–30 seconds of yourself speaking clearly in a quiet room, in the language you will use most. Save it as WAV or MP3 (under 10 MB)."}</p>
    <form id="cloneForm">
      <label class="lms-label">Recording<input type="file" name="audio" accept="audio/*" required></label>
      <label class="lms-label">Exactly what you say in the recording<textarea name="transcript" rows="3" required maxlength="2000"></textarea></label>
      <label class="lms-label">Language of the recording<select name="language"><option value="en">English</option><option value="ha">Hausa</option><option value="yo">Yorùbá</option><option value="ig">Igbo</option></select></label>
      <label class="small lms-check"><input type="checkbox" name="consent" value="true" required> This is my own voice, and I agree to it being cloned for this course and its marketing.</label>
      <button class="btn btn-primary">${cloned ? "Replace my voice" : "Create my voice"}</button> <span id="cloneMsg" class="small"></span>
    </form>
    ${cloned ? `<form id="useForm" style="margin-top:1rem"><p class="small"><b>Use my voice in the course simulations for:</b></p>${Object.entries(L).map(([k, v]) => `<label class="small lms-check"><input type="checkbox" value="${k}" ${use.has(k) ? "checked" : ""}> ${v}</label>`).join("")}<button class="btn btn-sm">Save</button> <span id="useMsg" class="small"></span><p class="muted small">Unticked languages keep their current voice (Ezinne, Amina, Sade or Ngozi).</p></form>` : ""}
  </div>
  <div class="card lms-form" style="margin-top:1.5rem"><h3>2. Make a narration</h3>
    <form id="narrForm">
      <label class="lms-label">Title<input name="title" maxlength="120" placeholder="e.g. TRCN CPD advert, Hausa, 60 s"></label>
      <label class="lms-label">Voice<select name="voice">${NARRATORS.map(([k, v]) => `<option value="${k}" ${!cloned && k.startsWith("clone") ? "disabled" : ""}>${v}${!cloned && k.startsWith("clone") ? " (upload your voice first)" : ""}</option>`).join("")}</select></label>
      <label class="lms-label">Script (up to 2,500 characters, about 2½ minutes)<textarea name="text" rows="8" maxlength="2500" required></textarea></label>
      <button class="btn btn-primary">Make the audio</button> <span id="narrMsg" class="small"></span>
    </form>
    <div id="narrOut"></div>
  </div>
  <div class="card lms-form" style="margin-top:1.5rem"><h3>3. Turn a narration into videos</h3>
    ${health.heygen ? "" : notice("To turn a narration into a video with your HeyGen avatar, add your HeyGen API key to the Worker as the secret <code>HEYGEN_API_KEY</code>, then reload this page. You can still download each narration and upload it in HeyGen by hand.", "warn")}
    <label class="lms-label">HeyGen avatar ID<input id="avatarId" value="${D.esc(s.heygen_avatar_id || "")}" placeholder="from HeyGen: Avatars, open your avatar, copy its ID"></label>
    <p class="small"><b>Shapes</b> (one video is made for each)</p>
    <label class="small lms-check"><input type="checkbox" class="shape" value="16:9" checked> Landscape 16:9 (YouTube, Facebook, website)</label>
    <label class="small lms-check"><input type="checkbox" class="shape" value="9:16" checked> Portrait 9:16 (WhatsApp Status, TikTok, Reels, Shorts)</label>
    <p class="small" style="margin-top:.8rem"><b>Style</b></p>
    <label class="small lms-check"><input type="radio" name="vkind" value="visuals" checked> <b>Advert with visuals</b>: two steps. HeyGen first records your avatar speaking the narration (exact lip-sync), then its Video Agent builds the advert around that footage with matching scenes, moving text and music. Takes longer and uses more credit. Keep this page open, or come back and reload it, so step 2 can start.</label>
    <label class="small lms-check"><input type="radio" name="vkind" value="presenter"> <b>Presenter only</b>: your avatar speaking the narration, lip-synced exactly. Cheaper and faster.</label>
    <div id="briefBox" style="margin-top:.8rem">
      <label class="lms-label">Scene directions for HeyGen <span class="muted small">(what to show, scene by scene, and the exact on-screen text)</span>
        <textarea id="brief" rows="9" maxlength="5000" placeholder="Pick a ready-made brief below, or write your own."></textarea></label>
      <p class="small">Ready-made briefs: ${Object.keys(BRIEFS).map(k => `<button type="button" class="btn btn-sm" data-brief="${D.esc(k)}">${D.esc(k)}</button>`).join(" ")}</p>
    </div>
    <div id="mediaList">${mediaRows(list.items, health.heygen)}</div>
  </div>`;
  D.$("#cloneForm").onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector("button"); busy(b, true, "Uploading…"); const msg = D.$("#cloneMsg");
    try {
      const r = await fetch(API() + "/admin/voice-clone", { method: "POST", headers: { Authorization: `Bearer ${tok()}` }, body: new FormData(e.target) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status);
      toast("✓ Your voice is ready"); return adminMedia(el);
    } catch (err) { msg.textContent = err.message; }
    busy(b, false, cloned ? "Replace my voice" : "Create my voice");
  };
  const uf = D.$("#useForm");
  if (uf) uf.onsubmit = async e => { e.preventDefault(); const v = [...uf.querySelectorAll("input:checked")].map(x => x.value).join(","); try { await api("PUT", "/admin/settings", { clone_use: v }); D.$("#useMsg").textContent = "✓ Saved. Learners hear it after their next page load."; } catch (err) { D.$("#useMsg").textContent = err.message; } };
  D.$("#narrForm").onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), b = e.target.querySelector("button"); busy(b, true, "Recording… (up to a minute)");
    try {
      const r = await api("POST", "/admin/narrate", { title: f.get("title"), voice: f.get("voice"), text: f.get("text") });
      D.$("#narrOut").innerHTML = `<p class="small">✓ About ${r.seconds} seconds. <a href="${D.esc(r.url)}" target="_blank" rel="noopener" download>Download MP3</a></p><audio controls src="${D.esc(r.url)}" style="width:100%"></audio>`;
      await refresh();
    } catch (err) { D.$("#narrMsg").textContent = err.message; }
    busy(b, false, "Make the audio");
  };
  const kind = () => el.querySelector("input[name=vkind]:checked")?.value || "visuals";
  const syncKind = () => { D.$("#briefBox").style.display = kind() === "visuals" ? "" : "none"; };
  el.querySelectorAll("input[name=vkind]").forEach(r => r.onchange = syncKind); syncKind();
  el.querySelectorAll("[data-brief]").forEach(b => b.onclick = () => { D.$("#brief").value = BRIEFS[b.dataset.brief]; });
  async function refresh() { const l = await api("GET", "/admin/media"); D.$("#mediaList").innerHTML = mediaRows(l.items, health.heygen); bindMedia(); }
  function bindMedia() {
    el.querySelectorAll("[data-video]").forEach(b => b.onclick = async () => {
      const row = b.closest("tr"), out = row.querySelector(".vmsg");
      const shapes = [...el.querySelectorAll(".shape:checked")].map(x => x.value), k = kind(), brief = D.$("#brief").value.trim();
      if (!shapes.length) { out.textContent = "Tick landscape, portrait or both."; return; }
      if (k === "visuals" && !brief && !confirm("No scene directions yet. HeyGen will choose the visuals itself. Continue?")) return;
      busy(b, true, "Sending…");
      try { await api("POST", "/admin/heygen", { mediaId: b.dataset.video, avatarId: D.$("#avatarId").value.trim(), kind: k, shapes, brief }); await refresh(); return; }
      catch (err) { out.textContent = err.message; }
      busy(b, false, "Make videos");
    });
    el.querySelectorAll("[data-poll]").forEach(x => poll(x.dataset.poll, x));
  }
  async function poll(id, out) {
    for (let i = 0; i < 120; i++) {
      if (!document.body.contains(out)) return;
      try {
        const r = await api("GET", `/admin/heygen/${encodeURIComponent(id)}`);
        if (r.videoUrl) { out.innerHTML = `✅ <a href="${D.esc(r.videoUrl)}" target="_blank" rel="noopener" download>Download</a>${r.captions ? ` · <a href="${D.esc(r.captions)}" target="_blank" rel="noopener">captions</a>` : ""} <span class="muted">(link expires, so download it)</span>`; return; }
        if (/fail|error/i.test(r.status)) { out.textContent = `❌ ${r.error || "HeyGen could not make this one."}`; return; }
        out.textContent = `⏳ ${r.status}…`;
      } catch (err) { out.textContent = err.message; return; }
      await new Promise(res => setTimeout(res, 20000));
    }
    out.textContent = "Still rendering. Reload this page later to check.";
  }
  bindMedia();
}
// Ready-made scene directions for the two Hausa adverts (on-screen text copied from the approved scripts).
const BRIEFS = {
  "TRCN CPD advert": `1. Hook (0–7 s): presenter to camera, then a quick montage of Nigerian teachers in busy classrooms and a calendar page flipping. On-screen text: "130 MCPD credits every 3 years"
2. Problem (7–12 s): a tired teacher at a bus park at dawn, a long road, a wallet with little cash. On-screen text: "No time? No money for travel?"
3. Solution (12–20 s): the same teacher smiling at home in the evening, learning on a phone; close-up of the course on screen. On-screen text: "TRCN CPD · online, on your phone"
4. Courses (20–29 s): fast cuts — a head teacher leading staff, a maths lesson on a chalkboard, a child reading, a teacher on a laptop. On-screen text: "Teaching · Leadership · Maths · Literacy · Digital"
5. Your language (29–38 s): teachers in Kano, Ibadan and Enugu each watching a classroom scene on their phone; a weak-signal icon that still loads. On-screen text: "Learn in Hausa, Yorùbá, Igbo or English"
6. Credits (38–47 s): a progress bar filling, then a certificate with a QR code being scanned by a phone. On-screen text: "Credits calculated by TRCN's formula · QR-verified certificate"
7. Call to action (47–60 s): presenter to camera, then end card on a clean green background. On-screen text: "trcncpd.com · free demo: trcn.bsoedu.org" and, smaller underneath: "Powered by the Global Nigeria Student Ambassador, Dr. John Aikeremiokha, on behalf of the British School of Outdoor Education"`,
  "North Must Grow advert": `1. Hook (0–6 s): presenter to camera, then sunrise over a Northern Nigerian city, young men and women walking to work. On-screen text: "AREWA, THIS IS FOR YOU"
2. Your language (6–16 s): a young apprentice nodding as an instructor explains in Hausa; a government skills centre sign, then a smaller class going further. On-screen text: "British School of Outdoor Education · Learn in Hausa"
3. How we teach (16–24 s): a phone showing a 3D animation of wiring, plumbing and a generator, then hands doing the same job for real. On-screen text: "See it before you do it"
4. The app (24–33 s): an artisan at a job checking step-by-step guidance on the phone, then a map pin to a nearby spare-parts shop in a market. On-screen text: "Your app: guidance + local parts suppliers"
5. The marketplace (33–41 s): a landlord and a tenant tapping "book" on a phone; the artisan arriving at the house and shaking hands. On-screen text: "We connect you to customers"
6. The promise (41–49 s): four quick shots, one per word — learning, working, trading in a market, counting earnings proudly. On-screen text: "Learn · Work · Trade · Earn, in Hausa"
7. Call to action (49–60 s): presenter to camera, then end card with a large WhatsApp icon. On-screen text: "THE NORTH MUST GROW · WhatsApp 0807 493 2438" and, smaller underneath: "Powered by the Global Nigeria Student Ambassador, Dr. John Aikeremiokha, on behalf of the British School of Outdoor Education"`
};
function mediaRows(items, heygen) {
  if (!items?.length) return `<p class="muted small">No narrations yet. Make one in step 2 and it will appear here.</p>`;
  const base = API(), K = { visuals: "Advert with visuals", presenter: "Presenter only" }, S = { "16:9": "Landscape", "9:16": "Portrait", "1:1": "Square" };
  return `<table class="lms-table"><thead><tr><th>Narration</th><th>Audio</th><th>Videos</th></tr></thead><tbody>${items.map(m => `<tr>
    <td>${D.esc(m.title || "Narration")}<br><span class="muted small">${D.esc((NARRATORS.find(n => n[0] === m.voice) || [0, m.voice])[1])} · ${new Date(m.created_at).toLocaleString("en-GB")}</span></td>
    <td><a class="small" href="${base}/media/${m.id}.mp3" target="_blank" rel="noopener" download>Download MP3</a></td>
    <td>${heygen ? `<button class="btn btn-sm btn-primary" data-video="${m.id}">Make videos</button>` : `<span class="muted small">Add the HeyGen key first</span>`} <span class="vmsg small"></span>
      ${(m.videos || []).map(v => `<div class="small" style="margin-top:.35rem">${S[v.shape] || v.shape} · ${K[v.kind] || v.kind}: <span class="vstat" data-poll="${v.id}">checking…</span></div>`).join("")}
      ${!(m.videos || []).length && m.video_id ? `<div class="small" style="margin-top:.35rem">Earlier video: <span class="vstat" data-poll="${D.esc(m.video_id)}">checking…</span></div>` : ""}</td></tr>`).join("")}</tbody></table>`;
}
async function adminSettings(el) {
  const { settings: s } = await api("GET", "/admin/settings");
  const f = (k, label, hint = "", type = "text") => `<label class="lms-label">${label}<input name="${k}" type="${type}" value="${D.esc(s[k] ?? "")}">${hint ? `<span class="muted small">${hint}</span>` : ""}</label>`;
  el.innerHTML = `<form id="setForm" class="card lms-form">
    ${f("provider_name", "Provider name (printed on certificates)")}
    ${f("provider_id", "TRCN MCPD Provider Accreditation number", "Printed on every certificate. Leave blank until TRCN gives you the number.")}
    ${f("pass_mark", "Final assessment pass mark (%)", "TRCN's 2026 rule for accredited provider courses is 70%.", "number")}
    ${f("credit_rate", "Credit units per hour of training", "TRCN's formula is 1 credit unit per hour of qualitative training. Leave this at 1 unless TRCN tells you otherwise.", "number")}
    ${["SHORT_TERM", "MEDIUM_TERM", "LONG_TERM", "STAKEHOLDER"].map(c => f(`cap_${c}`, `Estimate cap for ${CATS[c]} (credits)`, "", "number")).join("")}
    <label class="lms-label">Require a confirmed TRCN registration before a certificate<select name="require_trcn"><option value="true" ${s.require_trcn !== "false" ? "selected" : ""}>Yes</option><option value="false" ${s.require_trcn === "false" ? "selected" : ""}>No</option></select></label>
    <label class="lms-label">Require a one-time NIN/BVN identity check before a certificate<select name="require_identity"><option value="true" ${s.require_identity !== "false" ? "selected" : ""}>Yes (applies once Smile ID is connected)</option><option value="false" ${s.require_identity === "false" ? "selected" : ""}>No</option></select></label>
    <label class="lms-label">Issue certificates automatically<select name="auto_issue"><option value="true" ${s.auto_issue !== "false" ? "selected" : ""}>Yes: issue and email the moment every requirement is met</option><option value="false" ${s.auto_issue === "false" ? "selected" : ""}>No: learners press "Issue my certificate" themselves</option></select></label>
    ${f("attendance_minutes", "Minutes of active study for a module to count as attended", "", "number")}
    ${f("min_attendance", "Attendance needed for a certificate (%)", "0 shows attendance without making it a requirement. TRCN's guide for live sessions is 75–80%.", "number")}
    <label class="lms-label">Reminder emails to learners who stop partway<select name="nudges"><option value="true" ${s.nudges !== "false" ? "selected" : ""}>Yes: after 5 days without study, at most one every 14 days, 4 in all</option><option value="false" ${s.nudges === "false" ? "selected" : ""}>No</option></select></label>
    <label class="lms-label">Daily admin summary email<select name="admin_digest"><option value="true" ${s.admin_digest !== "false" ? "selected" : ""}>Yes: one email each morning when something needs attention</option><option value="false" ${s.admin_digest === "false" ? "selected" : ""}>No</option></select></label>
    <button class="btn btn-primary">Save settings</button> <button type="button" class="btn" id="digestBtn">Send the summary now</button> <button type="button" class="btn" id="nudgeBtn">Send due reminders now</button> <span id="setMsg" class="small"></span></form>`;
  D.$("#nudgeBtn").onclick = async () => { try { const r = await api("POST", "/admin/nudges"); D.$("#setMsg").textContent = r.sent ? `✓ ${r.sent} reminder(s) sent` : "No learners are due a reminder today."; } catch (err) { D.$("#setMsg").textContent = err.message; } };
  D.$("#digestBtn").onclick = async () => { try { const r = await api("POST", "/admin/digest"); D.$("#setMsg").textContent = r.sent ? `✓ Summary sent to ${r.sent} admin(s)` : "Nothing needs attention, so no email was sent."; } catch (err) { D.$("#setMsg").textContent = err.message; } };
  D.$("#setForm").onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    try { await api("PUT", "/admin/settings", body); D.$("#setMsg").textContent = "✓ Saved"; } catch (err) { D.$("#setMsg").textContent = err.message; }
  };
}

// ---------- public interface ----------
export const lms = {
  enabled,
  async init(deps) {
    D = deps;
    if (CFG.lms !== false && API()) {
      try { const h = await (await fetch(API() + "/health")).json(); READY = !!h.lms; } catch { READY = false; }
    }
    paintAccountBtn();
    if (!enabled()) return;
    window.addEventListener("trcn:store", schedulePush);
    window.addEventListener("trcn:ske", schedulePush);
    window.addEventListener("online", () => { if (tok()) pushNow().then(() => setSyncNote("✓ Back online. Your progress is saved to your account.")).catch(() => {}); });
    if (tok()) {
      try {
        ME = await api("GET", "/me"); paintAccountBtn();
        const st = document.getElementById("studyTime"); // a module opened before the account loaded
        if (st && !document.querySelector(".lms-banner")) st.insertAdjacentHTML("afterend", lms.readinessBanner());
        await pullAndMerge();
      } catch {}
    }
  },
  // Short prompt shown at the top of a module when set-up steps are missing (signed-in learners only).
  readinessBanner() {
    if (!enabled() || !tok() || !ME) return "";
    const miss = [];
    if (!(ME.user?.name && ME.user.name.trim().split(/\s+/).length >= 2)) miss.push("your full name");
    if (!ME.trcn?.found) miss.push("your TRCN number");
    if (ME.identity?.live && !["VERIFIED", "APPROVED"].includes(ME.identity.check?.status)) miss.push("a one-time identity check");
    return miss.length ? `<div class="notice warn lms-banner">Before you go further: add ${miss.join(", ").replace(/, ([^,]*)$/, " and $1")} on <a href="#/account">your account page</a>, so your certificate is not held up when you finish.</div>` : "";
  },
  // Returns true if the route was handled here.
  route(a, b) {
    const routes = { account: viewAccount, mcpd: viewMcpd, reflection: viewReflection, assessment: viewAssessment, evaluation: viewEvaluation, programmes: viewProgrammes, programme: viewProgramme, certificate: viewCertificate, verify: viewVerify, admin: viewAdmin };
    if (!routes[a]) return false;
    D.setNav(["programmes", "programme", "mcpd", "reflection", "assessment", "evaluation"].includes(a) ? "programmes" : a === "account" ? "account" : "");
    D.bg?.setMode?.("calm");
    if (!enabled()) { D.app.innerHTML = disabledPage(); return true; }
    routes[a](b ? decodeURIComponent(b) : undefined);
    window.scrollTo(0, 0);
    return true;
  }
};
