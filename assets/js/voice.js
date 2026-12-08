// One voice for the whole site: simulations, glossary words and anything else that speaks.
// Browsers only offer the voices installed on the device, so we rank what is there and prefer,
// in order: a female Nigerian English voice, another female African English voice, then a natural-sounding
// female English voice. The learner can override the choice; it is remembered on this device.

const KEY = "trcn-voice";
// Known female voices, best first. Names are matched case-insensitively against voice.name.
const AFRICAN_FEMALE = [
  "ezinne",            // Microsoft Ezinne (Natural), English (Nigeria): Edge, Windows
  "en-ng female", "nigeria female",
  "tessa",             // Apple, English (South Africa)
  "leah",              // Microsoft Leah (Natural), English (South Africa)
  "asilia",            // Microsoft Asilia (Natural), English (Kenya)
  "imani",             // Microsoft Imani (Natural), English (Tanzania)
  "rehema", "zuri"
];
const AFRICAN_LANG = /^en[-_](ng|za|ke|gh|tz|ug)/i;
const OTHER_FEMALE = ["sonia", "libby", "aria", "jenny", "natasha", "clara", "emma", "ava", "samantha", "karen", "moira", "fiona", "serena", "google uk english female", "female"];
const MALE = /\b(male|abeo|luke|ryan|guy|davis|daniel|alex|fred|thomas|oliver|george|chilemba|elimu|tony|brian)\b/i;

const has = (v, names) => names.findIndex(n => v.name.toLowerCase().includes(n));
function score(v) {
  const name = v.name.toLowerCase();
  if (!/^en/i.test(v.lang)) return -1;
  let s = 0;
  const af = has(v, AFRICAN_FEMALE);
  if (af >= 0) s += 1000 - af * 10;
  else if (AFRICAN_LANG.test(v.lang) && !MALE.test(name)) s += 600;
  const of = has(v, OTHER_FEMALE);
  if (of >= 0) s += 300 - of * 5;
  if (MALE.test(name) && !/female/.test(name)) s -= 500;
  if (/natural|neural|online|premium|enhanced/.test(name)) s += 80;   // the better-sounding engines
  if (/^en[-_]ng/i.test(v.lang)) s += 50;
  return s;
}

let cache = [];
function voices() {
  if (!("speechSynthesis" in window)) return [];
  const v = window.speechSynthesis.getVoices();
  if (v.length) cache = v;
  return cache;
}
if ("speechSynthesis" in window) window.speechSynthesis.addEventListener?.("voiceschanged", voices);

// English voices, best first, for a chooser.
export function englishVoices() {
  return voices().filter(v => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a));
}
export function chosenName() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } }
export function choose(name) { try { name ? localStorage.setItem(KEY, name) : localStorage.removeItem(KEY); } catch {} }

// The voice to use for a language ("en", "ha", "yo", "ig"). For local languages a matching voice is
// used only if the device has one; otherwise null (the caller shows subtitles instead).
export function voiceFor(lang = "en") {
  const all = voices();
  if (lang !== "en") return all.find(v => v.lang?.toLowerCase().startsWith(lang)) || null;
  const picked = chosenName() && all.find(v => v.name === chosenName());
  return picked || englishVoices()[0] || null;
}
export function isFemaleAfrican(v) { return !!v && (has(v, AFRICAN_FEMALE) >= 0 || (AFRICAN_LANG.test(v.lang) && !MALE.test(v.name))); }

export function speak(text, lang = "en") {
  if (!("speechSynthesis" in window) || !text) return false;
  const v = voiceFor(lang);
  if (lang !== "en" && !v) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = v?.lang || "en-NG";
  if (v) u.voice = v;
  u.rate = 0.95;            // a little slower reads more naturally and is easier for second-language listeners
  u.pitch = v && !isFemaleAfrican(v) && has(v, OTHER_FEMALE) < 0 ? 1.15 : 1.0;  // soften a generic voice
  speechSynthesis.speak(u);
  return true;
}
// Like speak(), but resolves when the device has finished speaking.
export function speakAsync(text, lang = "en") {
  return new Promise(res => {
    if (!("speechSynthesis" in window) || !text) return res(false);
    const v = voiceFor(lang);
    if (lang !== "en" && !v) return res(false);
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v?.lang || "en-NG"; if (v) u.voice = v; u.rate = 0.95;
    u.pitch = v && !isFemaleAfrican(v) && has(v, OTHER_FEMALE) < 0 ? 1.15 : 1.0;
    u.onend = () => res(true); u.onerror = () => res(false);
    speechSynthesis.speak(u);
  });
}

// ---------- Natural voice (recorded once by the server, then cached) ----------
// "Ezinne": Microsoft's neural Nigerian English voice, served by our Worker. Used for English unless the learner
// picks a device voice instead. If the server voice is not available, the device voice takes over.
export const NATURAL = "__natural";
// Hausa, Yoruba and Igbo use the Nigerian voices set in config.js (naturalVoices), e.g. { ha: "spitch-amina" }.
let base = "", nat = { en: "ezinne" }, down = {}, audio = null;
export function setNaturalEndpoint(u, map) { base = (u || "").replace(/\/$/, ""); nat = { en: "ezinne", ...(map || {}) }; }
export function useVoice(lang, key) { if (key) nat[lang] = key; }
export function naturalOn(lang = "en") {
  const v = nat[lang];
  return !!base && !!v && !down[v] && (lang !== "en" || !chosenName() || chosenName() === NATURAL);
}
export const naturalName = lang => ({ ezinne: "Ezinne", amina: "Amina", zainab: "Zainab", sade: "Sade", funmi: "Funmi", ngozi: "Ngozi", amara: "Amara" })[String(nat[lang] || "").replace(/^spitch-/, "")] || "Nigerian voice";
const naturalUrl = (t, lang) => `${base}/tts?v=${encodeURIComponent(nat[lang])}&t=${encodeURIComponent(t.replace(/\s+/g, " ").trim())}`;
export function prefetch(text, lang = "en") { if (text && naturalOn(lang)) fetch(naturalUrl(text, lang)).catch(() => {}); }
export function speakNatural(text, lang = "en") {
  return new Promise(res => {
    if (!text || !naturalOn(lang)) return res(false);
    stop();
    const v = nat[lang];
    audio = new Audio(naturalUrl(text, lang));
    audio.onended = () => res(true);
    audio.onerror = () => { down[v] = true; res(false); };
    audio.play().catch(() => res(false));
  });
}
export function stop() { if ("speechSynthesis" in window) speechSynthesis.cancel(); if (audio) { audio.onended = null; audio.pause(); audio = null; } }
