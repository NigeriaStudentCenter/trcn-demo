// 2D classroom used in Lite mode and while the 3D classroom loads.
// Same API as createClassroom(): setCast, setScene, speak, dispose.
const ADULT = /^(mr|mrs|ms|miss|malam|malama|mallam|dr|prof|principal|head|alhaji|hajiya|chief|pastor|imam|madam|aunty|uncle|sir|coach|teacher|mentor|assessor|inspector|parent|father|mother)\b/i;

export function createClassroom2D(container) {
  const root = document.createElement("div");
  root.className = "class2d";
  root.innerHTML = `<div class="c2-board"><span class="c2-title"></span></div><div class="c2-front"></div><div class="c2-desks"></div>`;
  container.appendChild(root);
  const front = root.querySelector(".c2-front"), desks = root.querySelector(".c2-desks"), title = root.querySelector(".c2-title");
  let chips = new Map();

  function initials(n) {
    return n.replace(/^(mr|mrs|ms|miss|malam|dr|prof)\.?\s+/i, "").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  }
  return {
    ok: true,
    setCast(names) {
      front.innerHTML = ""; desks.innerHTML = ""; chips = new Map();
      names.forEach(n => {
        const el = document.createElement("div");
        el.className = "c2-person " + (ADULT.test(n) ? "adult" : "pupil");
        const av = document.createElement("span"); av.className = "c2-av"; av.textContent = initials(n);
        const nm = document.createElement("span"); nm.className = "c2-name"; nm.textContent = n;
        el.append(av, nm);
        (ADULT.test(n) ? front : desks).appendChild(el);
        chips.set(n, el);
      });
    },
    setScene(sc, n) { title.textContent = `Scene ${n}: ${sc.title || ""}`; this.speak(null); },
    speak(name) { chips.forEach((el, k) => el.classList.toggle("speaking", k === name)); },
    dispose() { root.remove(); },
  };
}
