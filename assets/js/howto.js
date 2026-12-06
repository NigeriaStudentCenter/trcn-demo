// How-to animations: replicas of Excel / Word / paper that play a step list.
// Authors write a fenced block in module Markdown:
//
//   ```howto
//   app: excel            (excel | word | paper)
//   title: Build a risk assessment log
//   file: risk-assessment-log      (optional; template download name)
//   ---
//   open | Open Excel and click **Blank workbook**.
//   type A1 Date | Click cell A1 and type *Date*.
//   row A2 05/01/2027 ; Gate ; High | Type one example row (cells separated by ;).
//   bold A1:F1 | Select the headings and press Ctrl+B.
//   ```
//
// The same spec is turned into a real .xlsx/.docx by tools/build_templates.py.

const ESC = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inline = s => ESC(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");

export function parseHowto(src) {
  const [head, body = ""] = src.split(/\n-{3,}\s*\n/);
  const meta = {};
  head.split("\n").forEach(l => { const m = l.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1].toLowerCase()] = m[2].trim(); });
  const steps = body.split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    const bar = l.indexOf(" | ");
    const cmd = bar >= 0 ? l.slice(0, bar).trim() : l;
    const say = bar >= 0 ? l.slice(bar + 3).trim() : "";
    const sp = cmd.indexOf(" ");
    return { op: (sp < 0 ? cmd : cmd.slice(0, sp)).toLowerCase(), arg: sp < 0 ? "" : cmd.slice(sp + 1).trim(), say };
  });
  const file = (meta.file || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
  return { app: (meta.app || "excel").toLowerCase(), title: meta.title || "How to", file, steps };
}

// ---------- Excel helpers ----------
const colNum = c => c.toUpperCase().split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colName = n => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const ref = r => { const m = String(r).toUpperCase().match(/^([A-Z]+)(\d+)$/); return m ? { c: colNum(m[1]), r: +m[2] } : null; };
function range(a) {
  const [x, y] = String(a).split(":");
  const p = ref(x), q = ref(y || x);
  if (p && q) return { c1: Math.min(p.c, q.c), c2: Math.max(p.c, q.c), r1: Math.min(p.r, q.r), r2: Math.max(p.r, q.r) };
  const m = String(a).toUpperCase().match(/^([A-Z]+):([A-Z]+)$/); // whole columns
  if (m) return { c1: colNum(m[1]), c2: colNum(m[2]), r1: 1, r2: 99 };
  return null;
}

const EXCEL_RIBBON = { Home: ["Bold", "Fill colour", "Borders", "Wrap Text", "Merge & Centre"], Insert: ["Table"], Data: ["Sort", "Filter", "Data Validation"], View: ["Freeze Panes"] };
const WORD_RIBBON = { Home: ["Bold", "Font size", "Centre", "Heading 1", "Bullets"], Insert: ["Table", "Picture"], Layout: ["Orientation"] };
const OP_BUTTON = {
  excel: { bold: ["Home", "Bold"], fill: ["Home", "Fill colour"], border: ["Home", "Borders"], wrap: ["Home", "Wrap Text"], merge: ["Home", "Merge & Centre"], freeze: ["View", "Freeze Panes"], dropdown: ["Data", "Data Validation"], sort: ["Data", "Sort"], filter: ["Data", "Filter"], table: ["Insert", "Table"] },
  word: { bold: ["Home", "Bold"], size: ["Home", "Font size"], center: ["Home", "Centre"], heading: ["Home", "Heading 1"], bullets: ["Home", "Bullets"], table: ["Insert", "Table"], landscape: ["Layout", "Orientation"] },
};

export function mountHowto(el, spec) {
  const S = spec;
  const isX = S.app === "excel", isW = S.app === "word";
  const ribbon = isX ? EXCEL_RIBBON : isW ? WORD_RIBBON : null;
  const ext = isX ? "xlsx" : "docx";
  el.classList.add("ht", `ht-${S.app}`);
  el.innerHTML = `
    <div class="ht-head"><span class="ht-app">${isX ? "Excel" : isW ? "Word" : "Paper"}</span><b>${ESC(S.title)}</b>
      ${S.file && (isX || isW) ? `<a class="ht-dl" href="assets/templates/${encodeURIComponent(S.file)}.${ext}" download>⬇ Template (.${ext})</a>` : ""}</div>
    <div class="ht-win">
      ${ribbon ? `<div class="ht-tabs">${["File", ...Object.keys(ribbon)].map(t => `<span data-tab="${t}">${t}</span>`).join("")}</div>
      <div class="ht-ribbon"></div>` : ""}
      ${isX ? `<div class="ht-fx"><span class="ht-name">A1</span><span class="ht-fxv"></span></div><div class="ht-sheet"></div>` : `<div class="ht-doc"><div class="ht-page"></div></div>`}
      <div class="ht-cursor" aria-hidden="true"></div>
    </div>
    <div class="ht-cap" aria-live="polite"></div>
    <div class="ht-ctrl">
      <button class="btn small ht-prev" aria-label="Previous step">◀</button>
      <button class="btn small ht-play">▶ Play</button>
      <button class="btn small ht-next" aria-label="Next step">▶|</button>
      <span class="ht-count"></span>
      <button class="btn small ghost ht-list">Show all steps</button>
    </div>
    <ol class="ht-steps" hidden>${S.steps.map(s => `<li>${inline(s.say || `${s.op} ${s.arg}`)}</li>`).join("")}</ol>`;

  const $ = q => el.querySelector(q);
  const win = $(".ht-win"), cur = $(".ht-cursor"), cap = $(".ht-cap");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let i = -1, playing = false, timer = null, token = 0;

  // ---------- state ----------
  let cells, style, widths, frozen, valid, docEls;
  const reset = () => { cells = {}; style = {}; widths = {}; frozen = 0; valid = {}; docEls = []; };

  // ---------- render ----------
  function renderRibbon(tab, btn) {
    if (!ribbon) return;
    el.querySelectorAll(".ht-tabs span").forEach(s => s.classList.toggle("on", s.dataset.tab === (tab || "Home")));
    $(".ht-ribbon").innerHTML = (ribbon[tab || "Home"] || []).map(b => `<span class="ht-btn${b === btn ? " hot" : ""}" data-btn="${b}">${b}</span>`).join("");
  }
  function renderSheet(sel) {
    if (!isX) return;
    let maxC = 6, maxR = 8;
    Object.keys(cells).forEach(k => { const p = ref(k); if (p) { maxC = Math.max(maxC, p.c); maxR = Math.max(maxR, p.r + 1); } });
    maxC = Math.min(maxC, 10); maxR = Math.min(maxR, 14);
    let h = `<table><thead><tr><th></th>${Array.from({ length: maxC }, (_, k) => `<th style="min-width:${(widths[k + 1] || 9) * 7}px">${colName(k + 1)}</th>`).join("")}</tr></thead><tbody>`;
    for (let r = 1; r <= maxR; r++) {
      h += `<tr class="${frozen && r === frozen ? "ht-frz" : ""}"><th>${r}</th>`;
      for (let c = 1; c <= maxC; c++) {
        const k = colName(c) + r, st = style[k] || {};
        const inSel = sel && c >= sel.c1 && c <= sel.c2 && r >= sel.r1 && r <= sel.r2;
        const css = [st.bold && "font-weight:700", st.fill && `background:${st.fill}`, st.wrap && "white-space:normal", st.border && "border:1px solid #334155"].filter(Boolean).join(";");
        h += `<td data-ref="${k}" class="${inSel ? "sel" : ""}${valid[k] ? " ht-dd" : ""}" style="${css}">${ESC(cells[k] ?? "")}</td>`;
      }
      h += "</tr>";
    }
    $(".ht-sheet").innerHTML = h + "</tbody></table>";
  }
  function renderDoc() {
    if (isX) return;
    $(".ht-page").innerHTML = docEls.map(d => {
      const st = [d.bold && "font-weight:700", d.size && `font-size:${Math.min(d.size, 30) * 0.7}px`, d.center && "text-align:center"].filter(Boolean).join(";");
      if (d.t === "h") return `<h4 style="${st}">${ESC(d.text)}</h4>`;
      if (d.t === "li") return `<div class="ht-li" style="${st}">• ${ESC(d.text)}</div>`;
      if (d.t === "table") return `<table class="ht-wtab">${d.rows.map((row, ri) => `<tr>${row.map(c => ri === 0 ? `<th>${ESC(c)}</th>` : `<td>${ESC(c)}</td>`).join("")}</tr>`).join("")}</table>`;
      if (d.t === "line") return `<div class="ht-line" style="${st}">${ESC(d.text)}</div>`;
      return `<p style="${st}">${ESC(d.text)}</p>`;
    }).join("");
  }

  function moveCursor(target) {
    if (!target) return;
    const a = win.getBoundingClientRect(), b = target.getBoundingClientRect();
    cur.style.transform = `translate(${b.left - a.left + b.width / 2}px, ${b.top - a.top + b.height / 2}px)`;
    cur.classList.remove("click"); void cur.offsetWidth; cur.classList.add("click");
  }
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? 0 : ms));

  // ---------- apply one step (animated when anim=true) ----------
  async function apply(s, anim, my) {
    const live = () => anim && my === token;
    const btn = (OP_BUTTON[S.app] || {})[s.op];
    if (btn) { renderRibbon(btn[0], btn[1]); if (live()) { moveCursor($(`.ht-btn[data-btn="${btn[1]}"]`)); await sleep(450); } }
    else renderRibbon("Home");
    const parts = s.arg.split(/\s+/);
    if (isX) {
      const sel = range(parts[0]);
      switch (s.op) {
        case "open": cells = {}; style = {}; break;
        case "type": {
          const k = parts[0].toUpperCase(), text = s.arg.slice(parts[0].length).trim();
          renderSheet(range(k));
          if (live()) { moveCursor($(`td[data-ref="${k}"]`)); await sleep(300); for (let n = 1; n <= text.length && live(); n += Math.max(1, Math.ceil(text.length / 18))) { cells[k] = text.slice(0, n); renderSheet(range(k)); $(".ht-fxv").textContent = cells[k]; await sleep(40); } }
          cells[k] = text; $(".ht-name").textContent = k; $(".ht-fxv").textContent = text; break;
        }
        case "row": {
          const start = ref(parts[0]); const vals = s.arg.slice(parts[0].length).split(";").map(v => v.trim());
          for (let n = 0; n < vals.length; n++) { const k = colName(start.c + n) + start.r; cells[k] = vals[n]; if (live()) { renderSheet(range(k)); moveCursor($(`td[data-ref="${k}"]`)); await sleep(160); } }
          break;
        }
        case "bold": case "fill": case "wrap": case "border":
          if (sel) for (let r = sel.r1; r <= Math.min(sel.r2, 30); r++) for (let c = sel.c1; c <= sel.c2; c++) { const k = colName(c) + r; style[k] = { ...style[k], [s.op]: s.op === "fill" ? (parts[1] || "#FDE68A") : true }; }
          break;
        case "width": if (sel) for (let c = sel.c1; c <= sel.c2; c++) widths[c] = +parts[1] || 16; break;
        case "freeze": frozen = (ref(parts[0] || "A2") || { r: 2 }).r - 1; break;
        case "dropdown": if (sel) for (let r = sel.r1; r <= Math.min(sel.r2, 30); r++) for (let c = sel.c1; c <= sel.c2; c++) valid[colName(c) + r] = parts.slice(1).join(" "); break;
      }
      renderSheet(sel && !["open", "save", "print"].includes(s.op) ? sel : null);
      if (live() && sel && !["type", "row"].includes(s.op)) moveCursor($(`td[data-ref="${colName(sel.c1) + Math.min(sel.r1, 14)}"]`));
    } else {
      const last = docEls[docEls.length - 1];
      const add = async d => { docEls.push(d); if (live() && d.text) { const full = d.text; for (let n = 1; n <= full.length && live(); n += Math.max(1, Math.ceil(full.length / 24))) { d.text = full.slice(0, n); renderDoc(); await sleep(35); } d.text = full; } };
      switch (s.op) {
        case "open": docEls = []; break;
        case "heading": await add({ t: "h", text: s.arg, bold: true }); break;
        case "para": await add({ t: "p", text: s.arg }); break;
        case "bullet": await add({ t: "li", text: s.arg }); break;
        case "line": await add({ t: "line", text: s.arg }); break;
        case "table": docEls.push({ t: "table", rows: [s.arg.split(";").map(v => v.trim())] }); break;
        case "trow": { const tb = [...docEls].reverse().find(d => d.t === "table"); if (tb) tb.rows.push(s.arg.split(";").map(v => v.trim())); break; }
        case "bold": if (last) last.bold = true; break;
        case "center": if (last) last.center = true; break;
        case "size": if (last) last.size = +parts[0] || 14; break;
      }
      renderDoc();
      if (live()) { const els = el.querySelectorAll(".ht-page > *"); moveCursor(els[els.length - 1] || $(".ht-page")); }
    }
    if (s.op === "save" && live()) { renderRibbon("File"); moveCursor(el.querySelector('.ht-tabs span[data-tab="File"]')); }
  }

  async function goTo(n, anim) {
    const my = ++token;
    n = Math.max(0, Math.min(n, S.steps.length - 1));
    reset(); renderRibbon("Home");
    for (let k = 0; k < n; k++) await apply(S.steps[k], false, my);
    renderSheet(); renderDoc();
    i = n;
    cap.innerHTML = `<span class="ht-n">Step ${n + 1}</span> ${inline(S.steps[n].say || S.steps[n].op)}`;
    $(".ht-count").textContent = `${n + 1} / ${S.steps.length}`;
    await apply(S.steps[n], anim, my);
  }
  async function play() {
    playing = true; $(".ht-play").textContent = "❚❚ Pause";
    if (i >= S.steps.length - 1) i = -1;
    while (playing && i < S.steps.length - 1) {
      const my = token + 1;
      await goTo(i + 1, true);
      if (my !== token) break;
      await sleep(Math.max(1400, (S.steps[i].say || "").length * 38));
    }
    stop();
  }
  function stop() { playing = false; $(".ht-play").textContent = i >= S.steps.length - 1 ? "↺ Replay" : "▶ Play"; }

  $(".ht-play").onclick = () => playing ? (stop(), token++) : play();
  $(".ht-next").onclick = () => { stop(); goTo(i + 1, true); };
  $(".ht-prev").onclick = () => { stop(); goTo(i - 1, false); };
  $(".ht-list").onclick = e => { const ol = $(".ht-steps"); ol.hidden = !ol.hidden; e.target.textContent = ol.hidden ? "Show all steps" : "Hide steps"; };
  goTo(0, false);
}

// Replace ```howto fences with placeholders before Markdown rendering.
export function preHowto(markdown) {
  return String(markdown || "").replace(/```howto\s*\n([\s\S]*?)```/g, (_, src) =>
    `\n<div class="howto" data-spec="${btoa(unescape(encodeURIComponent(src)))}"></div>\n`);
}
export function mountAll(root = document) {
  root.querySelectorAll(".howto:not(.ht)").forEach(el => {
    try { mountHowto(el, parseHowto(decodeURIComponent(escape(atob(el.dataset.spec))))); }
    catch (e) { el.textContent = "This how-to guide could not be shown."; }
  });
}
