// Draws the sample week from data.js (made by the real engine) and switches
// between the plan at the student's own estimates and at their learned pace.
(function () {
  "use strict";
  var D = window.KAIROS;
  var root = document.documentElement;

  // Theme, shared with the app through the same storage key.
  var toggle = document.querySelector("[data-theme-toggle]");
  function label() {
    toggle.setAttribute("aria-label", root.dataset.theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  }
  label();
  toggle.addEventListener("click", function () {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("kairos-theme", root.dataset.theme); } catch (e) {}
    label();
  });

  // Category colours: the app's slot rule (frontend/src/categories.js).
  function hash(text) {
    var h = 0;
    for (var i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
    return h;
  }
  var slots = {};
  var taken = {};
  D.tasks.map(function (t) { return t.category; })
    .concat(Object.keys(D.history.categories))
    .filter(function (c, i, a) { return a.indexOf(c) === i; })
    .sort()
    .forEach(function (c) {
      var s = hash(c) % 7;
      while (taken[s]) s = (s + 1) % 7;
      taken[s] = true;
      slots[c] = "cat-" + (s + 1);
    });

  var byId = {};
  D.tasks.forEach(function (t) { byId[t.id] = t; });

  function hhmm(m) {
    return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  }
  function when(p) { return p ? D.week.days[p.day] + " " + hhmm(p.minute) : "after Sunday"; }
  function duration(min) {
    min = Math.round(min);
    var h = Math.floor(min / 60), m = min % 60;
    return h ? h + " h" + (m ? " " + m + " min" : "") : m + " min";
  }
  function before(a, b) { return (a.day * 1440 + a.minute) - (b.day * 1440 + b.minute); }
  function risk(p) {
    if (p === null || p === undefined) return null;
    if (p < 0.1) return { key: "good", label: "On track" };
    if (p < 0.4) return { key: "warning", label: "Watch" };
    if (p < 0.7) return { key: "warning", label: "At risk" };
    return { key: "critical", label: "Likely late" };
  }
  function pct(p) { return p < 0.01 && p > 0 ? "under 1%" : Math.round(p * 100) + "%"; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // Hours shown: those holding free time or work, in whole hours.
  var lo = Infinity, hi = -Infinity;
  D.free.concat(D.asEstimated.blocks, D.asLearned.blocks).forEach(function (x) {
    lo = Math.min(lo, x.from); hi = Math.max(hi, x.to);
  });
  lo = Math.floor(lo / 60) * 60; hi = Math.ceil(hi / 60) * 60;
  var hourPx = function () { return parseFloat(getComputedStyle(root).getPropertyValue("--hour")) || 40; };
  var y = function (m) { return ((m - lo) / 60) * hourPx(); };

  // Grid skeleton.
  var grid = document.querySelector("[data-grid]");
  grid.style.setProperty("--hours", (hi - lo) / 60);
  grid.appendChild(el("div"));
  D.week.days.forEach(function (d, i) {
    var h = el("div", "g-head", d);
    h.appendChild(el("b", null, String(D.week.dates[i])));
    grid.appendChild(h);
  });
  var axis = el("div", "g-axis");
  grid.appendChild(axis);
  var cols = D.week.days.map(function () { var c = el("div", "g-col"); grid.appendChild(c); return c; });
  var layer = el("div", "g-layer");
  grid.appendChild(layer);

  function drawStatic() {
    axis.textContent = "";
    for (var m = lo; m <= hi; m += 60) {
      var s = el("span", null, hhmm(m));
      s.style.top = y(m) + "px";
      axis.appendChild(s);
    }
    cols.forEach(function (c) { c.textContent = ""; });
    D.free.forEach(function (f) {
      var b = el("div", "g-free");
      b.style.top = y(f.from) + "px";
      b.style.height = y(f.to) - y(f.from) + "px";
      cols[f.day].appendChild(b);
    });
  }

  // Every block in either plan gets one element, keyed by task and chunk.
  var blocks = {};
  function keyed(list) {
    var seen = {}, out = {};
    list.forEach(function (b) {
      seen[b.task] = (seen[b.task] || 0) + 1;
      out[b.task + "#" + seen[b.task]] = b;
    });
    return out;
  }
  var plans = { estimated: D.asEstimated, learned: D.asLearned };
  var keys = { estimated: keyed(D.asEstimated.blocks), learned: keyed(D.asLearned.blocks) };
  Object.keys(keys.estimated).concat(Object.keys(keys.learned)).forEach(function (k) {
    if (blocks[k]) return;
    var task = byId[k.split("#")[0]];
    var e = el("div", "g-block " + slots[task.category]);
    e.appendChild(el("span", "n"));
    e.appendChild(el("span", "t", task.title));
    layer.appendChild(e);
    blocks[k] = e;
  });

  var dues = {};
  D.tasks.forEach(function (t) {
    if (!t.deadline || t.deadline.day < 0 || t.deadline.day > 4) return;
    var e = el("div", "g-due");
    e.appendChild(el("span"));
    layer.appendChild(e);
    dues[t.id] = e;
  });
  var now = el("div", "g-now");
  now.appendChild(el("span", null, "Planned at " + hhmm(D.week.now.minute)));
  layer.appendChild(now);

  // Legend: categories in the week, then free and busy time.
  var legend = document.querySelector("[data-legend]");
  D.tasks.map(function (t) { return t.category; })
    .filter(function (c, i, a) { return a.indexOf(c) === i; })
    .sort()
    .forEach(function (c) {
      var s = el("span", slots[c]);
      s.appendChild(el("i"));
      s.appendChild(document.createTextNode(c));
      legend.appendChild(s);
    });
  [["free", "Free"], ["busy", "Not free"]].forEach(function (x) {
    var s = el("span");
    s.appendChild(el("i", x[0]));
    s.appendChild(document.createTextNode(x[1]));
    legend.appendChild(s);
  });

  // What Kairos learned, for step 1.
  var pace = document.querySelector("[data-pace]");
  var cats = Object.keys(D.history.categories).sort(function (a, b) {
    return D.history.categories[b].multiplier - D.history.categories[a].multiplier;
  });
  var top = Math.max.apply(null, cats.map(function (c) { return D.history.categories[c].multiplier; }));
  cats.forEach(function (c) {
    var v = D.history.categories[c];
    var row = el("div", "pace-row " + slots[c]);
    row.appendChild(el("span", null, c));
    var track = el("span", "track");
    var bar = el("span", "bar");
    bar.style.width = Math.max(2, ((v.multiplier - 1) / (top - 1)) * 100) + "%";
    track.appendChild(bar);
    row.appendChild(track);
    var val = el("span", "v", v.multiplier.toFixed(2) + "×");
    val.appendChild(el("small", null, " from " + v.n));
    row.appendChild(val);
    row.setAttribute("aria-label", c + ": takes " + v.multiplier.toFixed(2) + " times the estimate, learned from " + v.n + " tasks");
    pace.appendChild(row);
  });

  var summary = document.querySelector("[data-summary]");
  var queue = document.querySelector("[data-queue]");
  var buttons = document.querySelectorAll("[data-mode]");
  var mode = "estimated";

  function total(plan) { return plan.plan.reduce(function (a, p) { return a + p.minutes; }, 0); }
  function last(plan) {
    return plan.plan.reduce(function (a, p) { return !a || (p.finish && before(p.finish, a) > 0) ? p.finish : a; }, null);
  }

  function writeSummary() {
    var e = D.asEstimated, l = D.asLearned;
    summary.textContent = "";
    var b = function (t) { summary.appendChild(el("strong", null, t)); };
    var t = function (s) { summary.appendChild(document.createTextNode(s)); };
    if (mode === "estimated") {
      t("Taken at face value, the open work is ");
      b(duration(total(e)));
      t(". It is all done by " + when(last(e)) + ", and every deadline looks safe.");
      return;
    }
    var worst = l.plan.filter(function (p) { return p.risk !== null && p.risk !== undefined; })
      .sort(function (a, c) { return c.risk - a.risk; })[0];
    t("At the pace Kairos learned from " + D.history.finished + " finished tasks, the same work is ");
    b(duration(total(l)));
    t(", " + duration(total(l) - total(e)) + " more, and runs until " + when(last(l)) + ". ");
    if (worst) {
      var task = byId[worst.id];
      var gap = before(task.deadline, worst.finish);
      t("The " + task.title.toLowerCase() + " now finishes " + when(worst.finish) + ", ");
      b(duration(gap) + " before it is due");
      t(", and misses its deadline in " + pct(worst.risk) + " of " + l.runs.toLocaleString("en") + " simulated weeks.");
    }
  }

  function writeQueue() {
    var plan = plans[mode];
    queue.textContent = "";
    plan.plan.forEach(function (p) {
      var task = byId[p.id];
      var li = el("li", slots[task.category]);
      li.appendChild(el("span", "n", String(p.order)));
      var title = el("span", "title", task.title);
      li.appendChild(title);
      li.appendChild(el("span", "when", p.finish ? "done " + when(p.finish) : "doesn't fit"));
      var meta;
      if (mode === "estimated") {
        meta = task.estimate ? "Their estimate: " + duration(task.estimate) + "." : "No estimate, so the typical task length: " + duration(p.minutes) + ".";
      } else {
        meta = task.estimate
          ? duration(task.estimate) + " at their " + task.category + " pace of " + task.multiplier.toFixed(2) + "× is " + duration(p.minutes) + "."
          : "No estimate, so the typical task length: " + duration(p.minutes) + ".";
        if (p.p90 && task.deadline) meta += " Done by " + when(p.p90) + " in 9 runs out of 10.";
      }
      if (task.deadline) meta += " Due " + when(task.deadline) + ".";
      var line = el("span", "meta", meta);
      var r = mode === "learned" ? risk(p.risk) : null;
      if (r) line.appendChild(el("span", "badge " + r.key, p.risk > 0 ? r.label + ", late in " + pct(p.risk) + " of runs" : r.label + ", never late in the runs"));
      li.appendChild(line);
      queue.appendChild(li);
    });
  }

  function place() {
    var plan = plans[mode];
    var order = {};
    plan.plan.forEach(function (p) { order[p.id] = p; });
    Object.keys(blocks).forEach(function (k) {
      var e = blocks[k];
      var b = keys[mode][k];
      if (!b) { e.classList.add("is-gone"); return; }
      e.classList.remove("is-gone");
      var top = y(b.from) + 1, height = Math.max(y(b.to) - y(b.from) - 2, 14);
      e.style.setProperty("--day", b.day);
      e.style.top = top + "px";
      e.style.height = height + "px";
      e.querySelector(".n").textContent = order[b.task].order;
      var t = e.querySelector(".t");
      // As many title lines as fit; very short blocks show only their number.
      t.style.display = height < 26 ? "none" : "";
      e.style.setProperty("--lines", Math.max(1, Math.floor((height - 6) / 14)));
      t.title = byId[b.task].title;
    });
    Object.keys(dues).forEach(function (id) {
      var task = byId[id], e = dues[id], p = order[id];
      e.style.setProperty("--day", task.deadline.day);
      e.style.top = y(Math.min(Math.max(task.deadline.minute, lo), hi)) + "px";
      var r = mode === "learned" ? risk(p.risk) : null;
      e.style.setProperty("--due", r ? "var(--" + r.key + ")" : "var(--ink-2)");
      e.querySelector("span").textContent = "Due " + p.order;
    });
    now.style.top = y(D.week.now.minute) + "px";
    now.style.left = D.week.now.day * 20 + "%";
  }

  function render() {
    buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === mode)); });
    writeSummary();
    writeQueue();
    place();
  }

  buttons.forEach(function (b) {
    b.addEventListener("click", function () { mode = b.dataset.mode; render(); });
  });
  var resized;
  window.addEventListener("resize", function () {
    clearTimeout(resized);
    resized = setTimeout(function () { drawStatic(); place(); }, 100);
  });
  drawStatic();
  render();
})();
