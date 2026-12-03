// Lite mode: skips the WebGL scenes (and the ~700 KB Three.js download) for
// slow connections, data-saver phones and low-memory devices. Users can toggle it.
const KEY = "trcn-lite";

function autoLite() {
  const c = navigator.connection || {};
  if (c.saveData) return true;
  if (/(^|-)2g$/.test(c.effectiveType || "")) return true;
  if (navigator.deviceMemory && navigator.deviceMemory <= 2) return true;
  return false;
}

export const lite = {
  get on() {
    try {
      const v = localStorage.getItem(KEY);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch {}
    return autoLite();
  },
  get auto() { return autoLite(); },
  set(on) { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch {} },
};
