// Pointer-driven 3D tilt for .tilt cards (CSS transforms only, no WebGL).
export function tiltAll(rootEl) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  rootEl.querySelectorAll(".tilt").forEach(el => {
    el.addEventListener("pointermove", e => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) translateZ(0)`;
    });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  });
}
