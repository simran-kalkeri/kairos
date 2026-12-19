/* Kairos site. The week comes from data.js, made by the real planning engine
   (frontend/scripts/site-data.mjs). Result figures are from results/evaluation.md. */
const D = window.KAIROS, root = document.documentElement, $ = (id) => document.getElementById(id);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const DAYS = { Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const BREAD = { assignment: "loaf", coding: "plait", lab: "baguette", reading: "croissant", admin: "iced" };
const NAME = { t29: "Lab readings", t30: "Lab record", t31: "Report outline", t32: "The report", t33: "Read a chapter", t34: "Portfolio search", t35: "Plan next week" };
const task = Object.fromEntries(D.tasks.map((t) => [t.id, t]));

const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const when = (p) => `${DAYS[D.week.days[p.day]]} ${clock(p.minute)}`;
const long = (m) => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* ---------- theme, shared with the app ---------- */
let shelves = null, guess = null;
function theme(t, save) {
  root.dataset.theme = t; if (save) try { localStorage.setItem("kairos-theme", t); } catch {}
  $("theme").setAttribute("aria-label", t === "dark" ? "Open the shutters" : "Close the shutters");
  shelves?.night(t === "dark"); guess?.night(t === "dark");
}
$("theme").addEventListener("click", () => theme(root.dataset.theme === "dark" ? "light" : "dark", true));

/* ---------- the week on six boards, three hours each ---------- */
const plans = { guess: D.asEstimated, real: D.asLearned };
const sum = (p) => p.plan.reduce((a, b) => a + b.minutes, 0), end = (p) => p.plan.reduce((a, b) => (!a || b.finish.day * 1440 + b.finish.minute > a.day * 1440 + a.minute ? b.finish : a), null);
function chunks(p) {
  const n = {}, many = {}; p.blocks.forEach((b) => { many[b.task] = (many[b.task] || 0) + 1; });
  return Object.fromEntries(p.blocks.map((b) => { const i = (n[b.task] = (n[b.task] || 0) + 1); return [`${b.task}#${i}`, { ...b, cutL: i > 1, cutR: i < many[b.task], part: many[b.task] > 1 ? i : 0 }]; }));
}
const parts = { guess: chunks(plans.guess), real: chunks(plans.real) };
const ids = [...new Set([...Object.keys(parts.guess), ...Object.keys(parts.real)])];
const tray = (b) => D.free.findIndex((f) => f.day === b.day && b.from >= f.from && b.to <= f.to);
let mode = "guess", spots = [], cards = {}, picked = null, G = {};

const stage = $("shelf"), over = $("cards");
const slots = D.free.map((f) => { const s = el("p", "slot"); s.append(el("b", null, DAYS[D.week.days[f.day]]), el("span", null, `${clock(f.from)} to ${clock(f.to)}`)); over.append(s); return s; });
const empties = D.free.map(() => { const e = el("p", "empty", "Free"); over.append(e); return e; });
slots[D.free.findIndex((f) => f.day === task.t32.deadline.day)].lastChild.before(el("em", "due", `Report due ${clock(task.t32.deadline.minute)}`));
ids.forEach((id) => {
  const t = id.split("#")[0], b = el("button", "price"); b.type = "button"; b.append(el("b", null, NAME[t]), el("span"));
  b.addEventListener("click", () => { picked = picked === t ? null : t; tell(); }); over.append(b); cards[id] = b;
});

function layout() {
  stage.style.height = ''; const W = stage.clientWidth, cols = W < 760 ? 1 : 3, rows = 6 / cols, side = cols === 1 ? 14 : Math.max(24, W * 0.05), gap = cols === 1 ? 0 : W * 0.022;
  const tw = (W - side * 2 - gap * (cols - 1)) / cols, ppu = tw / 3.06, need = ppu * 0.98 + 124, rowH = cols === 1 ? need : Math.max(need, Math.min(stage.clientHeight / rows, ppu * 1.3 + 124)), H = Math.max(rowH * rows, cols === 1 ? 0 : stage.clientHeight);
  G = { W, H, cols, rows, side, gap, tw, ppu, rowH }; stage.style.height = `${H}px`;
  const k = Math.cos(shelves.tilt), dy = rowH / ppu / k; shelves.clearBoards(); shelves.view(W, H, ppu, 0, 0);
  spots = D.free.map((f, i) => {
    const c = i % cols, r = Math.floor(i / cols), x = (side + c * (tw + gap) + tw / 2 - W / 2) / ppu, y = ((rows - 1) / 2 - r) * dy - (rowH / 2 - 88) / ppu / k;
    shelves.board(x, y, 3.06); return { x, y, f };
  });
}
function place(snap) {
  const list = plans[mode].plan.map((p) => p.id);
  ids.forEach((id) => {
    const b = parts[mode][id], type = BREAD[task[id.split("#")[0]].category]; let to;
    const order = list.indexOf(id.split("#")[0]), o = { delay: mode === "real" ? order * 0.16 : order * 0.06, time: mode === "real" ? 1.9 : 1.2, snap, cutL: !!b?.cutL, cutR: !!b?.cutR };
    if (b) { const s = spots[tray(b)], L = (b.to - b.from) / 60; to = { x: s.x - 1.5 + (b.from - s.f.from) / 60 + L / 2 + (b.cutL ? 0.05 : b.cutR ? -0.05 : 0), y: s.y, l: L * (b.part ? 0.91 : 0.965), h: mode === "real" ? 1 : 0.68, bake: mode === "real" ? 1 : 0, yaw: b.cutR ? -0.22 : b.cutL ? 0.22 : 0 }; }
    else { const near = parts[mode][`${id.split("#")[0]}#1`], s = spots[tray(near)]; to = { x: s.x - 1.5 + (near.to - s.f.from) / 60, y: s.y, l: 0, h: 0.5, bake: mode === "real" ? 1 : 0 }; }
    shelves.put(id, type, to, o);
  });
  label();
}
function label() {
  const put = (e, x, y) => { e.style.left = `${x}px`; e.style.top = `${y}px`; };
  spots.forEach((s, i) => {
    const [x0] = shelves.px(s.x - 1.53, s.y), [x1] = shelves.px(s.x + 1.53, s.y), [, yb] = shelves.px(s.x, s.y - 0.05, 0.76), top = yb - G.rowH + 82;
    put(slots[i], x0, top); slots[i].style.width = `${x1 - x0}px`; put(empties[i], (x0 + x1) / 2, shelves.px(s.x, s.y, 0)[1]); empties[i].hidden = Object.values(parts[mode]).some((b) => tray(b) === i);
  });
  ids.forEach((id) => {
    const b = parts[mode][id], c = cards[id]; c.hidden = !b; if (!b) return; const s = spots[tray(b)], t = id.split("#")[0], m = b.to - b.from;
    const [x0] = shelves.px(s.x - 1.5 + (b.from - s.f.from) / 60, s.y), [x1] = shelves.px(s.x - 1.5 + (b.to - s.f.from) / 60, s.y), [, y] = shelves.px(s.x, s.y - 0.05, 0.76);
    const w = x1 - x0 - 4; put(c, x0 + 2, y + 5); c.style.width = `${w}px`; c.classList.toggle("thin", w < 64);
    c.lastChild.textContent = w < 64 ? `${m}m` : `${m} min`; c.setAttribute("aria-label", `${NAME[t]}, ${m} minutes${b.part ? `, part ${b.part}` : ""}`);
    c.setAttribute("aria-pressed", picked === t);
  });
}
function tell() {
  const p = $("told"), g = plans.guess, r = plans.real; ids.forEach((id) => cards[id].setAttribute("aria-pressed", picked === id.split("#")[0]));
  const b = (t) => el("strong", null, t); p.replaceChildren();
  if (picked) {
    const t = task[picked], a = g.plan.find((q) => q.id === picked), z = r.plan.find((q) => q.id === picked);
    p.append(b(t.title + ". "), t.estimate ? `They guessed ${long(a.minutes)}. At their usual pace it's ${long(z.minutes)}. ` : `They didn't guess, so it gets a typical ${long(plans[mode].plan.find((q) => q.id === picked).minutes)}. `);
    p.append(`Done ${when(plans[mode].plan.find((q) => q.id === picked).finish)}${t.deadline ? `, due ${when(t.deadline)}` : ""}.`);
  } else if (mode === "guess") p.append("One student's week: seven jobs, ", b(long(sum(g))), `. All done by ${when(end(g))}, with the weekend free. Nice, if it were true.`);
  else p.append("Same seven jobs, ", b(long(sum(r))), `. That's ${long(sum(r) - sum(g))} more, and it runs into ${when(end(r))}.`);
}
function bake(m, snap) {
  mode = m; picked = null; document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === m));
  stage.classList.toggle("hot", m === "real"); place(snap); tell();
}
let touched = false;
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { touched = true; if (shelves) bake(b.dataset.mode); }));
tell();

/* ---------- one guess, one bread ---------- */
let kind = "assignment", M = null;
function single(snap) {
  const g = +$("mins").value, f = D.history.categories[kind].multiplier, real = Math.round(g * f), box = $("oneshelf"), W = box.clientWidth, H = box.clientHeight, span = 4.45, ppu = W / span;
  $("say").textContent = long(g); $("takes").textContent = long(real);
  $("why").textContent = real - g > 1 ? `${kind === "reading" ? "Reading" : kind === "coding" ? "Coding" : kind === "lab" ? "Lab work" : "An assignment"} takes this student ${f.toFixed(2)} times as long as they say. Kairos worked that out from ${D.history.categories[kind].n} finished jobs.` : `Lab work is the one thing this student guesses right. Kairos worked that out from ${D.history.categories[kind].n} finished jobs.`;
  $("mins").setAttribute("aria-valuetext", `${g} minutes guessed, ${real} likely`);
  document.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.kind === kind));
  if (!guess) return;
  guess.view(W, H, ppu, 0, (H / 2 - 46) / ppu); guess.clearBoards(); guess.board(0, 0, span - 0.2);
  const L = real / 60; guess.put("one", BREAD[kind], { x: -span / 2 + 0.1 + L / 2, y: 0, l: L, full: Math.max(0.3, Math.round(L * 5) / 5), h: 1, bake: 1 }, { snap, time: 0.35 });
  const mark = $("mark"), [x0] = guess.px(-span / 2 + 0.1, 0); mark.style.left = `${x0}px`; mark.style.width = `${g / 60 * ppu}px`;
}
$("mins").addEventListener("input", () => single(true));
document.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => { kind = b.dataset.kind; if (guess) guess.drop?.(); single(true); }));
single();

/* ---------- pictures and bars ---------- */
const LOAVES = { near: [["Their own guess", 30.6, "30.6%"], ["One correction for everything", 38.1, "38.1%"], ["Kairos", 42.2, "42.2%"]], wrong: [["A plan from their guesses", 0.419, "0.419"], ["Simulation, no learning", 0.236, "0.236"], ["Kairos", 0.14, "0.140"]] };
Object.entries(LOAVES).forEach(([id, rows]) => {
  const top = Math.max(...rows.map((r) => r[1]));
  rows.forEach(([name, v, text]) => { const r = el("div", "bar"); r.append(el("span", "who", name)); const line = el("div", "line"), i = el("img"); i.alt = ""; i.style.width = `${v / top * 80}%`; i.dataset.l = v / top * 6; line.append(i, el("b", null, text)); r.append(line); $(id).append(r); });
});
const burnt = Math.round(D.asLearned.plan.find((p) => p.id === "t32").risk * 100), where = new Set(); let z = 7; while (where.size < burnt) { z = (z * 37 + 11) % 100; if (where.has(z)) z++; where.add(z % 100); }
$("batch").append(...Array.from({ length: 100 }, (_, i) => { const im = el("img", where.has(i) ? "burnt" : ""); im.alt = ""; return im; }));
$("burnt").textContent = burnt;

import("./bread.js?v=8").then((m) => {
  M = m; shelves = m.createShelves($("week"), { reduced }); guess = m.createShelves($("one"), { reduced });
  layout(); bake("guess", true); single(true); theme(root.dataset.theme);
  stage.classList.add("on");
  let seen = false; new IntersectionObserver((e) => { seen = e[0].isIntersecting; if (seen && !touched && !reduced) setTimeout(() => { if (!touched) { touched = true; bake("real"); } }, 2600); }, { threshold: 0.35 }).observe(stage);
  if (reduced) bake("real", true);
  // The still pictures are only needed further down.
  new IntersectionObserver((e, o) => {
    if (!e.some((q) => q.isIntersecting)) return; o.disconnect();
    const good = m.photo("bun", 1.15, 1, 96), bad = m.photo("bun", 1.15, 2, 96); document.querySelectorAll("#batch img").forEach((i) => { i.src = i.className ? bad : good; });
    document.querySelectorAll(".bar img").forEach((i) => { i.src = m.photo("baguette", +i.dataset.l, 1, 120); }); m.closeStudio();
    document.querySelectorAll("[data-kind] img").forEach((i) => { i.src = m.photo(BREAD[i.parentNode.dataset.kind], 1.1, 1, 90); }); m.closeStudio();
  }, { rootMargin: "900px" }).observe($("guessing"));
  document.fonts.ready.then(() => { layout(); place(true); });
  let w = innerWidth; addEventListener("resize", () => { if (innerWidth === w) return; w = innerWidth; layout(); place(true); single(true); });
}).catch((e) => { console.warn(e); stage.classList.add("flat"); });

$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("cmd").textContent); $("copy").textContent = "Copied"; } catch { getSelection().selectAllChildren($("cmd")); $("copy").textContent = "Selected"; }
  setTimeout(() => ($("copy").textContent = "Copy"), 1600);
});
theme(root.dataset.theme);
