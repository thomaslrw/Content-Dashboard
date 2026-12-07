// Content Dashboard
// Plan and research live in data/ (plan.json + one file per month in data/months/).
// Progress lives in Supabase when configured (config.js), otherwise in this browser.

// stage is kept in storage for compatibility: 4 means posted, anything else means not posted.
const isPosted = (k) => entry(k).stage === 4;
const LOCAL_KEY = "content-dashboard-progress-v1";
const LI_KEY = "content-dashboard-linkedin-v1";

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (typeof u === "string" && u.startsWith("https://") ? u : null);

// ---------- dates (always local, never UTC) ----------
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (k) => k.slice(0, 7);
const parse = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return keyOf(d); };
const todayKey = () => keyOf(new Date());
const fmt = (k, opts) => parse(k).toLocaleDateString("en-GB", opts);
const monthName = (m) => parse(m + "-01").toLocaleDateString("en-GB", { month: "long", year: "numeric" });

// ---------- state ----------
const state = {
  plan: null,
  days: {},          // date -> day content from month files
  monthStatus: {},   // "2027-01" -> "researched" | "topics"
  progress: {},      // date -> { stage, notes, learned: [] }
  allDays: [],
  months: [],
  viewMonth: null,
  linkedin: null,
  playbook: null,
  news: null,
  liDone: {},
  sb: null,
  user: null,
};

// ---------- storage ----------
function loadLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch { return {}; }
}
function saveLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state.progress)); } catch { /* storage unavailable */ }
}
const entry = (k) => state.progress[k] || { stage: 0, notes: "", learned: [] };

const pending = new Map();
function saveDay(k, patch) {
  state.progress[k] = { ...entry(k), ...patch };
  saveLocal();
  if (!state.sb || !state.user) return Promise.resolve("local");
  // one write at a time per day, coalescing quick edits
  clearTimeout(pending.get(k));
  return new Promise((resolve) => {
    pending.set(k, setTimeout(async () => {
      const e = state.progress[k];
      const { error } = await state.sb.from("progress").upsert(
        { user_id: state.user.id, day: k, stage: e.stage, notes: e.notes, learned: e.learned, updated_at: new Date().toISOString() },
        { onConflict: "user_id,day" }
      );
      setSync(error ? "Sync failed, saved here" : "Synced", !error);
      resolve(error ? "error" : "cloud");
    }, 500));
  });
}

async function loadCloud() {
  const { data, error } = await state.sb.from("progress").select("day, stage, notes, learned");
  if (error) { setSync("Sync failed, saved here", false); return; }
  const cloud = {};
  for (const r of data) cloud[r.day] = { stage: r.stage, notes: r.notes || "", learned: Array.isArray(r.learned) ? r.learned : [] };
  // push anything saved on this device before signing in that the cloud doesn't have
  const local = state.progress;
  const missing = Object.keys(local).filter((k) => !cloud[k] && (local[k].stage || local[k].notes || local[k].learned?.length));
  if (missing.length) {
    await state.sb.from("progress").upsert(
      missing.map((k) => ({ user_id: state.user.id, day: k, stage: local[k].stage, notes: local[k].notes, learned: local[k].learned || [] })),
      { onConflict: "user_id,day" }
    );
    for (const k of missing) cloud[k] = local[k];
  }
  state.progress = cloud;
  saveLocal();
  setSync("Synced", true);
}

function setSync(text, ok) {
  const s = $("#sync-status");
  s.textContent = text;
  s.classList.toggle("ok", !!ok);
}

async function initSupabase() {
  const cfg = window.DASHBOARD_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) { setSync("Saved on this device", false); return; }
  const btn = $("#sync-btn");
  btn.hidden = false;
  // supabase-js is bundled in vendor/ so ad blockers and CDNs can't stop it loading.
  const lib = window.supabase;
  if (!lib || typeof lib.createClient !== "function") {
    setSync("Sync unavailable, saved here", false);
    btn.disabled = true;
    return;
  }
  state.sb = lib.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const { data } = await state.sb.auth.getSession();
  await onAuth(data.session);
  state.sb.auth.onAuthStateChange((_e, session) => { if ((session?.user?.id || null) !== (state.user?.id || null)) onAuth(session); });
  btn.addEventListener("click", async () => {
    if (state.user) { await state.sb.auth.signOut(); } else { $("#login-msg").textContent = ""; $("#login").showModal(); }
  });
}

async function onAuth(session) {
  state.user = session?.user || null;
  const btn = $("#sync-btn");
  if (state.user) {
    btn.textContent = "Sign out";
    setSync("Syncing", false);
    await loadCloud();
  } else {
    btn.textContent = "Sign in to sync";
    setSync("Saved on this device", false);
  }
  render();
}

function bindLogin() {
  const dlg = $("#login");
  $("#login-cancel").addEventListener("click", () => dlg.close());
  $("#login-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!state.sb) return;
    const email = $("#login-email").value.trim();
    const msg = $("#login-msg");
    msg.textContent = "Sending...";
    const { error } = await state.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
    msg.textContent = error ? "Couldn't send the link: " + error.message : "Check your email for the sign-in link.";
  });
}

// ---------- data ----------
async function loadData() {
  const res = await fetch("data/plan.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("Couldn't load data/plan.json");
  state.plan = await res.json();

  state.allDays = [];
  for (let k = state.plan.start; k <= state.plan.end; k = addDays(k, 1)) state.allDays.push(k);
  state.months = [...new Set(state.allDays.map(monthOf))];

  const files = await Promise.all((state.plan.months || []).map(async (m) => {
    try {
      const r = await fetch(`data/months/${m}.json`, { cache: "no-cache" });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }));
  for (const f of files) {
    if (!f || !f.month) continue;
    state.monthStatus[f.month] = f.status === "researched" ? "researched" : "topics";
    for (const [k, d] of Object.entries(f.days || {})) state.days[k] = d;
  }
  try {
    const r = await fetch("data/linkedin.json", { cache: "no-cache" });
    if (r.ok) state.linkedin = await r.json();
  } catch { /* LinkedIn ideas are optional */ }
  try {
    const r = await fetch("data/playbook.json", { cache: "no-cache" });
    if (r.ok) state.playbook = await r.json();
  } catch { /* playbook is optional */ }
  try { state.liDone = JSON.parse(localStorage.getItem(LI_KEY)) || {}; } catch { state.liDone = {}; }
}

const phaseOf = (k) => (state.plan.phases || []).find((p) => k >= p.from && k <= p.to);
const dayNumber = (k) => state.allDays.indexOf(k) + 1;
const inRange = (k) => k >= state.plan.start && k <= state.plan.end;
const clampDay = (k) => (k < state.plan.start ? state.plan.start : k > state.plan.end ? state.plan.end : k);

// ---------- stats ----------
function renderStats() {
  const t = todayKey();
  const total = state.allDays.length;
  const posted = state.allDays.filter((k) => isPosted(k)).length;
  let streak = 0;
  let k = isPosted(t) ? t : addDays(t, -1);
  while (inRange(k) && isPosted(k)) { streak++; k = addDays(k, -1); }

  if (t < state.plan.start) {
    const n = Math.round((parse(state.plan.start) - parse(t)) / 864e5);
    $("#s-day").textContent = n; $("#s-day-l").textContent = n === 1 ? "Day until start" : "Days until start";
  } else if (t > state.plan.end) {
    $("#s-day").textContent = total; $("#s-day-l").textContent = "Days, finished";
  } else {
    $("#s-day").textContent = dayNumber(t); $("#s-day-l").textContent = `Day of ${total}`;
  }
  $("#s-posted").textContent = posted;
  $("#s-streak").textContent = streak;
  const pct = Math.round((posted / total) * 100);
  $("#s-pct").textContent = pct + "%";
  $("#yearbar-fill").style.width = pct + "%";
  $("#range").textContent = `One video a day, ${fmt(state.plan.start, { day: "numeric", month: "short", year: "numeric" })} to ${fmt(state.plan.end, { day: "numeric", month: "short", year: "numeric" })}`;
}

// ---------- day view ----------
// Each topic's date is the day it gets posted. You learn it the day before.
const isLearned = (k) => entry(k).stage >= 1;
const CHECK = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/></svg>`;
const shortDate = (k) => fmt(k, { weekday: "short", day: "numeric", month: "short" });

function topicHead(k) {
  const d = state.days[k] || {};
  const ph = phaseOf(k);
  return `<div class="pills">
      ${ph ? `<span class="pill ph">${esc(ph.name)}</span>` : ""}
      ${d.format ? `<span class="pill">${esc(d.format)}</span>` : ""}
      ${(d.tags || []).map((t) => `<span class="pill">${esc(t)}</span>`).join("")}
    </div>
    <h3 class="video-title ${d.title ? "" : "empty"}"><a href="#day-${k}">${esc(d.title || "Topic coming soon")}</a></h3>
    ${d.topic ? `<p class="lead">${esc(d.topic)}</p>` : ""}`;
}

function learnList(k) {
  const d = state.days[k] || {};
  const e = entry(k);
  const learn = Array.isArray(d.learn) ? d.learn : [];
  if (!learn.length) return `<p class="empty-state">${d.title ? "Learning resources arrive with this month's research drop." : "Topic and resources arrive with this month's research drop."}</p>`;
  return `<ul class="learn">${learn.map((r, i) => {
    const url = safeUrl(r.url);
    const t = url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title);
    const meta = [r.source, r.note].filter(Boolean).map(esc).join(" · ");
    return `<li>
      <input type="checkbox" data-learn="${i}" data-k="${k}" aria-label="Done: ${esc(r.title)}" ${e.learned.includes(i) ? "checked" : ""}>
      <div><span class="type">${esc(r.type || "link")}</span> ${t}${meta ? `<div class="meta">${meta}</div>` : ""}</div>
      ${r.minutes ? `<span class="mins">${esc(r.minutes)} min</span>` : ""}
    </li>`;
  }).join("")}</ul>`;
}

const learnMins = (k) => (state.days[k]?.learn || []).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
const hrs = (m) => (m ? `<span class="muted small">${Math.round(m / 6) / 10} hrs</span>` : "");

function actionBtn(k, kind) {
  const on = kind === "post" ? isPosted(k) : isLearned(k);
  const label = kind === "post" ? (on ? "Posted" : "Mark as posted") : (on ? "Learned" : "Mark as learned");
  return `<button class="post-btn ${on ? "on" : ""}" data-act="${kind}" data-k="${k}" aria-pressed="${on}">${CHECK}${label}</button>`;
}

function notesBox(k, label, placeholder) {
  return `<label class="small" for="notes-${k}">${label}</label>
    <textarea id="notes-${k}" data-notes="${k}" placeholder="${placeholder}">${esc(entry(k).notes)}</textarea>
    <div class="save-note" data-saved="${k}" role="status"></div>`;
}

function bindTopic(root) {
  root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.k;
    const s = entry(k).stage;
    if (b.dataset.act === "post") saveDay(k, { stage: s === 4 ? 1 : 4 });
    else saveDay(k, { stage: s >= 1 ? 0 : 1 });
    render();
  }));
  root.querySelectorAll("[data-learn]").forEach((c) => c.addEventListener("change", () => {
    const k = c.dataset.k;
    const i = Number(c.dataset.learn);
    const set = new Set(entry(k).learned);
    c.checked ? set.add(i) : set.delete(i);
    saveDay(k, { learned: [...set].sort((a, b) => a - b) });
  }));
  root.querySelectorAll("[data-notes]").forEach((ta) => {
    let timer;
    ta.addEventListener("input", () => {
      const k = ta.dataset.notes;
      const msg = root.querySelector(`[data-saved="${k}"]`);
      clearTimeout(timer);
      msg.textContent = "Saving...";
      timer = setTimeout(async () => {
        const where = await saveDay(k, { notes: ta.value });
        msg.textContent = where === "cloud" ? "Saved and synced" : "Saved";
      }, 600);
    });
  });
}

// The series intro said after the hook: "Day X of ... Today's topic is Y."
const KEEP_CASE = new Set(["AI", "ChatGPT", "OpenAI", "AlphaFold", "RLHF", "Nvidia", "GPT", "Claude", "Gemini"]);
function topicName(title) {
  const t = (title || "").split(":")[0].trim();
  const first = t.split(" ")[0];
  return KEEP_CASE.has(first) || first.slice(1) !== first.slice(1).toLowerCase() ? t : t.charAt(0).toLowerCase() + t.slice(1);
}
function introBlock(k) {
  const d = state.days[k] || {};
  return `<div class="film-sec"><span class="film-l">Open with</span><ol class="intro">
    <li>Your hook${d.hooks ? " (pick one below)" : ""}</li>
    <li>"Day ${dayNumber(k)} of learning everything AI has to offer and presenting my findings."</li>
    <li>"Today's topic is ${esc(topicName(d.title))}${/[?!.]$/.test(topicName(d.title)) ? "" : "."}"</li>
  </ol></div>`;
}

function filmingCard(k) {
  const d = state.days[k] || {};
  return `<div class="film">
    <h4 class="film-h">Filming card</h4>
    ${introBlock(k)}
    ${d.hooks ? `<div class="film-sec"><span class="film-l">Hook options</span><ol class="hooks">${d.hooks.map((h) => `<li>${esc(h)}</li>`).join("")}</ol></div>` : ""}
    ${d.points ? `<div class="film-sec"><span class="film-l">Key points</span><ol>${d.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ol></div>` : ""}
    ${d.cta ? `<div class="film-sec"><span class="film-l">End on</span><p>${esc(d.cta)}</p></div>` : ""}
  </div>`;
}

function playbookPanel() {
  const pb = state.playbook;
  if (!pb) return "";
  return `<details class="card playbook">
    <summary><strong>Hook playbook</strong> <span class="muted small">8 formats behind the most-viewed AI videos</span></summary>
    <p class="muted small">${esc(pb.basis)}</p>
    <ol class="pb-list">${(pb.formats || []).map((f) => `<li><strong>${esc(f.name)}</strong> <code>${esc(f.pattern)}</code><div class="muted small">${esc(f.why)}</div><div class="small">e.g. "${esc(f.example)}"</div></li>`).join("")}</ol>
    <h4 class="section-h sub"><span>Rules</span></h4>
    <ul class="pb-rules">${(pb.rules || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
  </details>`;
}

function renderToday() {
  const el = $("#view-day");
  const t = todayKey();
  const postK = inRange(t) ? t : null;
  const learnK = inRange(addDays(t, 1)) ? addDays(t, 1) : null;

  const postCard = postK ? `
    <section class="card step ${isPosted(postK) ? "complete" : ""}">
      <div class="step-head"><span class="step-n">1</span><div><h3>Film, edit and post</h3><p class="muted small">Today's video, learned yesterday</p></div></div>
      ${topicHead(postK)}
      ${state.days[postK]?.format === "News" ? `<div id="friday-news" class="friday"><p class="muted small">Loading this week's stories...</p></div>` : filmingCard(postK)}
      <div class="step-body">
        ${notesBox(postK, state.days[postK]?.format === "News" ? "Stories you saved this week" : "What you learned", "Your notes from yesterday: hook, key points, examples...")}
        ${actionBtn(postK, "post")}
      </div>
    </section>`
    : `<section class="card step"><div class="step-head"><span class="step-n">1</span><div><h3>Nothing to post today</h3><p class="muted small">${t < state.plan.start ? "Your first video goes out tomorrow. Learn it below." : "The plan has finished."}</p></div></div></section>`;

  const learnCard = learnK ? `
    <section class="card step ${isLearned(learnK) ? "complete" : ""}">
      <div class="step-head"><span class="step-n">2</span><div><h3>Learn for tomorrow</h3><p class="muted small">Posting ${esc(shortDate(learnK))}</p></div></div>
      ${topicHead(learnK)}
      <h4 class="section-h sub"><span>Learn first</span>${hrs(learnMins(learnK))}</h4>
      ${learnList(learnK)}
      ${filmingCard(learnK)}
      <div class="step-body">
        ${notesBox(learnK, "Notes for tomorrow", "Angles, hooks, things that surprised you...")}
        ${actionBtn(learnK, "learn")}
      </div>
    </section>`
    : `<section class="card step"><div class="step-head"><span class="step-n">2</span><div><h3>Nothing left to learn</h3><p class="muted small">That was the last video in the plan.</p></div></div></section>`;

  el.innerHTML = `
    <div class="day-head">
      <div>
        <div class="kicker">Today${postK ? ` · Day ${dayNumber(postK)} of ${state.allDays.length}` : ""}</div>
        <h2>${esc(fmt(t, { weekday: "long", day: "numeric", month: "long" }))}</h2>
      </div>
    </div>
    <div class="steps">${postCard}${learnCard}</div>
    ${playbookPanel()}`;
  bindTopic(el);
  if (postK && state.days[postK]?.format === "News") renderFridayNews(postK);
}

function renderDay(k) {
  const el = $("#view-day");
  const prev = k > state.plan.start ? addDays(k, -1) : null;
  const next = k < state.plan.end ? addDays(k, 1) : null;
  el.innerHTML = `
    <div class="day-head">
      <div>
        <div class="kicker">Day ${dayNumber(k)} of ${state.allDays.length} · Learn ${esc(shortDate(addDays(k, -1)))} · Post ${esc(shortDate(k))}</div>
        <h2>${esc(fmt(k, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</h2>
      </div>
      <div class="pager">
        <button class="btn" data-go="${prev || ""}" ${prev ? "" : "disabled"} aria-label="Previous day">← Prev</button>
        <a class="btn" href="#today">Today</a>
        <button class="btn" data-go="${next || ""}" ${next ? "" : "disabled"} aria-label="Next day">Next →</button>
      </div>
    </div>
    <article class="card">${topicHead(k)}${filmingCard(k)}</article>
    <div class="grid2">
      <section class="card">
        <h3 class="section-h"><span>Learn first</span>${hrs(learnMins(k))}</h3>
        ${learnList(k)}
      </section>
      <section class="card">
        <h3 class="section-h"><span>Status</span></h3>
        <div class="btn-stack">${actionBtn(k, "learn")}${actionBtn(k, "post")}</div>
        ${notesBox(k, "Notes", "Angles, hooks, things that surprised you...")}
      </section>
    </div>`;
  el.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.go) location.hash = "day-" + b.dataset.go; }));
  bindTopic(el);
}

// ---------- month view ----------
function renderMonth(m) {
  const el = $("#view-month");
  const i = state.months.indexOf(m);
  const days = state.allDays.filter((k) => monthOf(k) === m);
  const posted = days.filter((k) => isPosted(k)).length;
  const ms = state.monthStatus[m];
  const statusHtml = ms === "researched" ? `<span class="status researched">Research ready</span>`
    : ms === "topics" ? `<span class="status topics">Topics only</span>`
    : `<span class="status none">Not planned yet</span>`;
  const t = todayKey();

  el.innerHTML = `
    <div class="month-head">
      <div>
        <div class="kicker">${posted} of ${days.length} posted</div>
        <h2>${esc(monthName(m))} ${statusHtml}</h2>
      </div>
      <div class="pager">
        <button class="btn ghost" data-m="${state.months[i - 1] || ""}" ${i > 0 ? "" : "disabled"}>← Prev</button>
        <button class="btn ghost" data-m="${state.months[i + 1] || ""}" ${i < state.months.length - 1 ? "" : "disabled"}>Next →</button>
      </div>
    </div>
    <ul class="mlist">
      ${days.map((k) => {
        const d = state.days[k] || {};
        return `<li><a class="mrow ${k === t ? "today" : ""}" href="#day-${k}">
          <span class="d">${esc(fmt(k, { day: "numeric" }))}<small>${esc(fmt(k, { weekday: "short" }))}</small></span>
          <span><span class="t ${d.title ? "" : "empty"}">${esc(d.title || "Topic coming soon")}</span>${d.format ? `<span class="f">${esc(d.format)}</span>` : ""}</span>
          ${isPosted(k) ? `<span class="state done" title="Posted">${CHECK}</span>` : isLearned(k) ? `<span class="state learned" title="Learned, not posted yet"></span>` : `<span class="state" title="Not started"></span>`}
        </a></li>`;
      }).join("")}
    </ul>`;
  el.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
    if (!b.dataset.m) return;
    state.viewMonth = b.dataset.m;
    renderMonth(state.viewMonth);
  }));
}

// ---------- year view ----------
function renderYear() {
  const el = $("#view-year");
  const t = todayKey();
  const legend = `<span><span class="cell sw"></span>Not started</span><span><span class="cell sw" data-p="1"></span>Learned</span><span><span class="cell sw" data-p="2"></span>Posted</span><span><span class="cell sw has"></span>Topic planned</span>`;
  el.innerHTML = `
    <div class="legend">${legend}</div>
    <div class="year-grid">
      ${state.months.map((m) => {
        const first = parse(m + "-01");
        const lead = (first.getDay() + 6) % 7; // Monday first
        const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const keys = Array.from({ length: len }, (_, i) => `${m}-${pad(i + 1)}`);
        const planned = keys.filter((k) => state.days[k]?.title).length;
        const posted = keys.filter((k) => isPosted(k)).length;
        const cells = Array(lead).fill(`<span class="cell out"></span>`).concat(keys.map((k) => {
          if (!inRange(k)) return `<span class="cell out"></span>`;
          const d = state.days[k];
          const label = `${fmt(k, { day: "numeric", month: "short" })}: ${d?.title || "Topic coming soon"} (${isPosted(k) ? "posted" : isLearned(k) ? "learned" : "not started"})`;
          return `<a class="cell ${d?.title ? "has" : ""} ${k === t ? "today" : ""}" data-p="${isPosted(k) ? 2 : isLearned(k) ? 1 : 0}" href="#day-${k}" title="${esc(label)}" aria-label="${esc(label)}"></a>`;
        }));
        return `<div class="ymonth">
          <h3><a href="#month" data-m="${m}">${esc(monthName(m))}</a><span>${posted} posted</span></h3>
          <div class="cal">${["M", "T", "W", "T", "F", "S", "S"].map((w) => `<span class="wd">${w}</span>`).join("")}${cells.join("")}</div>
          <div class="ymeta">${planned ? `${planned} topics planned` : "Not planned yet"}${state.monthStatus[m] === "researched" ? " · research ready" : ""}</div>
        </div>`;
      }).join("")}
    </div>`;
  el.querySelectorAll("[data-m]").forEach((a) => a.addEventListener("click", () => { state.viewMonth = a.dataset.m; }));
}

// ---------- roadmap view ----------
function renderRoadmap() {
  const el = $("#view-roadmap");
  const t = todayKey();
  const colours = ["var(--accent)", "var(--done)", "var(--attention)", "var(--severe)", "var(--muted)"];
  const phases = state.plan.phases || [];
  const total = state.allDays.length;
  el.innerHTML = `
    <div class="timeline" aria-hidden="true">
      ${phases.map((p, i) => {
        const n = state.allDays.filter((k) => k >= p.from && k <= p.to).length;
        return `<i style="flex:${n};background:${colours[i % colours.length]}"></i>`;
      }).join("")}
    </div>
    <div class="phases">
      ${phases.map((p, i) => {
        const days = state.allDays.filter((k) => k >= p.from && k <= p.to);
        const posted = days.filter((k) => isPosted(k)).length;
        const now = t >= p.from && t <= p.to;
        return `<article class="phase ${now ? "now" : ""}" style="border-left:4px solid ${colours[i % colours.length]}">
          <h3>${esc(p.name)}${now ? ` <span class="pill">Now</span>` : ""}</h3>
          <div class="when">${esc(fmt(p.from, { day: "numeric", month: "short" }))} to ${esc(fmt(p.to, { day: "numeric", month: "short", year: "numeric" }))} · ${days.length} days · ${posted} posted</div>
          <p>${esc(p.desc)}</p>
          <div class="pbar"><i style="width:${days.length ? Math.round((posted / days.length) * 100) : 0}%"></i></div>
        </article>`;
      }).join("")}
    </div>
    <p class="muted small" style="margin-top:16px">${total} days in the plan. Phases are edited in data/plan.json.</p>`;
}

// ---------- LinkedIn ghostwriter ----------
function buildPrompt(post, week) {
  const v = state.linkedin.voice || {};
  const end = addDays(week.start, 6);
  const weekDays = state.allDays.filter((k) => k >= week.start && k <= end);
  const learned = weekDays.map((k) => {
    const d = state.days[k] || {};
    const note = entry(k).notes?.trim();
    return `- ${fmt(k, { weekday: "short", day: "numeric", month: "short" })}: ${d.title || "No topic"}${isPosted(k) ? " (posted)" : ""}${note ? `\n  My notes: ${note.replace(/\n+/g, " ")}` : ""}`;
  }).join("\n");
  return [
    "You're my LinkedIn ghostwriter. Write in my voice, as me.",
    "",
    "About me:",
    v.about || "",
    "",
    "Style rules:",
    ...(v.style || []).map((r) => `- ${r}`),
    "",
    "The post idea:",
    `Type: ${post.type}`,
    `Hook: ${post.hook}`,
    `Angle: ${post.angle}`,
    "Outline:",
    ...(post.outline || []).map((o) => `- ${o}`),
    "",
    "What I've been learning and posting this week (use my notes for real detail and my own observations, don't invent experiences I haven't had):",
    learned,
    "",
    "Give me two versions: a short one (under 150 words) and a longer one (up to 250 words). Then give me 3 alternative hooks.",
  ].join("\n");
}

function saveLiDone() { try { localStorage.setItem(LI_KEY, JSON.stringify(state.liDone)); } catch { /* storage unavailable */ } }

function renderLinkedIn() {
  const el = $("#view-linkedin");
  const li = state.linkedin;
  if (!li || !Array.isArray(li.weeks) || !li.weeks.length) {
    el.innerHTML = `<div class="blankslate"><h2>No LinkedIn ideas yet</h2><p class="muted">They arrive with each month's research drop.</p></div>`;
    return;
  }
  const t = todayKey();
  const weeks = [...li.weeks].sort((a, b) => a.start.localeCompare(b.start));
  const cur = weeks.findIndex((w) => t >= w.start && t <= addDays(w.start, 6));
  el.innerHTML = `
    <div class="li-head">
      <div>
        <h2>LinkedIn ghostwriter</h2>
        <p class="muted">Three post ideas a week, built from what you're learning. Copy a prompt into Claude and it drafts the post in your voice, using that week's topics and your notes.</p>
      </div>
    </div>
    ${weeks.map((w, wi) => {
      const end = addDays(w.start, 6);
      const vids = state.allDays.filter((k) => k >= w.start && k <= end);
      return `<section class="li-week ${wi === cur ? "now" : ""}" id="week-${esc(w.start)}">
        <div class="li-week-head">
          <h3>${esc(fmt(w.start, { day: "numeric", month: "short" }))} to ${esc(fmt(end, { day: "numeric", month: "short", year: "numeric" }))}${wi === cur ? ` <span class="pill ph">This week</span>` : ""}</h3>
          <div class="li-vids">${vids.map((k) => `<a class="pill" href="#day-${k}" title="${esc(state.days[k]?.title || "")}">${esc(fmt(k, { weekday: "short" }))}${isPosted(k) ? " ✓" : ""}</a>`).join("")}</div>
        </div>
        <ol class="li-posts">
          ${(w.posts || []).map((p, pi) => {
            const id = `${w.start}-${pi}`;
            const done = !!state.liDone[id];
            return `<li class="li-post ${done ? "done" : ""}">
              <div class="li-meta"><span class="pill">${esc(p.type)}</span>${done ? `<span class="pill ok">Written</span>` : ""}</div>
              <p class="li-hook">${esc(p.hook)}</p>
              <p class="li-angle">${esc(p.angle)}</p>
              <ul class="li-outline">${(p.outline || []).map((o) => `<li>${esc(o)}</li>`).join("")}</ul>
              <div class="li-actions">
                <button class="btn primary" data-copy="${wi}:${pi}">Copy writing prompt</button>
                <button class="btn" data-done="${esc(id)}">${done ? "Mark as not written" : "Mark as written"}</button>
                <span class="small muted" role="status" data-msg="${wi}:${pi}"></span>
              </div>
              <textarea class="li-fallback" data-fallback="${wi}:${pi}" readonly hidden></textarea>
            </li>`;
          }).join("")}
        </ol>
      </section>`;
    }).join("")}`;

  el.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const [wi, pi] = b.dataset.copy.split(":").map(Number);
    const text = buildPrompt(weeks[wi].posts[pi], weeks[wi]);
    const msg = el.querySelector(`[data-msg="${b.dataset.copy}"]`);
    try {
      await navigator.clipboard.writeText(text);
      msg.textContent = "Copied. Paste it into Claude.";
    } catch {
      const ta = el.querySelector(`[data-fallback="${b.dataset.copy}"]`);
      ta.hidden = false; ta.value = text; ta.focus(); ta.select();
      msg.textContent = "Select all and copy the text below.";
    }
  }));
  el.querySelectorAll("[data-done]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.done;
    if (state.liDone[id]) delete state.liDone[id]; else state.liDone[id] = true;
    saveLiDone();
    renderLinkedIn();
  }));
  if (cur >= 0 && !renderLinkedIn.scrolled) {
    renderLinkedIn.scrolled = true;
    document.getElementById(`week-${weeks[cur].start}`)?.scrollIntoView({ block: "start" });
  }
}

// ---------- News ----------
// Live AI stories from Hacker News's free search API, refreshed on demand.
const AI_RE = /\b(AI|A\.I\.|LLMs?|OpenAI|Anthropic|Claude|ChatGPT|GPT[-\w.]*|Gemini|DeepMind|Mistral|Llama|Copilot|Grok|agentic|Nvidia|deepfakes?)\b/i;
const NEWS_CATS = [
  { name: "Jobs and work", re: /\b(jobs?|layoffs?|hiring|workers?|employ\w*|careers?|salar\w*|interns?|graduates?)\b/i,
    tip: "Lead with what changes for people's jobs or careers. Who is affected, and what should they do about it?" },
  { name: "Privacy and security", re: /\b(security|hack\w*|breach\w*|privacy|leak\w*|vulnerab\w*|exploit\w*|malware|injection|scam\w*|password|surveillance|deepfakes?)\b/i,
    tip: "Make it personal: what could happen to someone using AI tools, and the one thing they should check or change." },
  { name: "Laws and rules", re: /\b(law|laws|lawsuit|court|judge|regulat\w*|EU|act|ban\w*|copyright|congress|parliament|government|policy)\b/i,
    tip: "Explain what changes for people using or making things with AI, not the legal details." },
  { name: "Money and business", re: /\b(funding|raises?|valuation|billion|IPO|revenue|stock|shares|investors?|acqui\w*|deal|prices?|pricing|subscription|bubble)\b/i,
    tip: "Why should a normal person care about the money? Prices they pay, which tools survive, or the bubble question." },
  { name: "New tools and models", re: /\b(launch\w*|releases?|released|introduc\w*|announc\w*|new model|open.?source|open.?weights?|update|version|app)\b/i,
    tip: "Skip the spec sheet. What can someone do this week that they couldn't last week? Show it working if you can." },
  { name: "Research", re: /\b(paper|research\w*|study|studies|benchmark\w*|scientists?|experiment\w*|found that)\b/i,
    tip: "Translate the finding into one plain sentence about how AI works or what it still can't do." },
];
const DEFAULT_TIP = "Ask yourself: would someone who uses ChatGPT but doesn't follow AI care? If yes, open with their situation, not the company.";
const categorise = (title) => NEWS_CATS.find((c) => c.re.test(title)) || { name: "General", tip: DEFAULT_TIP };
const agoStr = (s) => { const h = Math.round((Date.now() / 1000 - s) / 3600); return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`; };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "news.ycombinator.com"; } };

async function fetchNews(hours) {
  const since = Math.floor(Date.now() / 1000) - hours * 3600;
  const terms = ["AI", "LLM", "OpenAI", "Anthropic", "Claude", "ChatGPT", "Gemini", "Nvidia"];
  const results = await Promise.all(terms.map((q) =>
    fetch(`https://hn.algolia.com/api/v1/search?tags=story&query=${encodeURIComponent(q)}&restrictSearchableAttributes=title&numericFilters=created_at_i>${since}&hitsPerPage=40`)
      .then((r) => (r.ok ? r.json() : { hits: [] })).catch(() => ({ hits: [] }))));
  const seen = new Set();
  return results.flatMap((r) => r.hits || [])
    .filter((h) => h.title && AI_RE.test(h.title) && !seen.has(h.objectID) && seen.add(h.objectID))
    .sort((x, y) => (y.points || 0) - (x.points || 0))
    .map((h) => ({ id: h.objectID, title: h.title, url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      discuss: `https://news.ycombinator.com/item?id=${h.objectID}`, points: h.points || 0, comments: h.num_comments || 0,
      host: hostOf(h.url), at: h.created_at_i, cat: categorise(h.title) }));
}

function nextFriday() {
  let k = todayKey();
  for (let i = 0; i < 7; i++) { if (parse(k).getDay() === 5) break; k = addDays(k, 1); }
  return inRange(k) ? k : null;
}

function anglePrompt(s) {
  const v = state.linkedin?.voice?.about || "";
  return [
    "I make short videos explaining AI in plain English for people who use tools like ChatGPT but don't follow AI closely.",
    v ? `About me: ${v}` : "",
    "",
    `News story: ${s.title}`,
    `Link: ${s.url}`,
    "",
    "Read the story, then give me:",
    "1. What happened, in two plain sentences",
    "2. Why my audience should care (the 'so what' for a normal person)",
    "3. Three hook options for a 30 to 45 second segment, including a plain-English news hook",
    "4. Anything I should double-check before saying it on camera",
    "No em dashes.",
  ].filter((l, i, arr) => l !== "" || arr[i - 1] !== "").join("\n");
}

function storyRow(s, i, fri) {
  const saved = fri && entry(fri).notes.includes(s.url);
  return `<li class="story">
    <span class="rank">${i + 1}</span>
    <div class="story-body">
      <a class="story-t" href="${esc(safeUrl(s.url) || s.discuss)}" target="_blank" rel="noopener">${esc(s.title)}</a>
      <div class="story-m">${s.points} points · <a href="${esc(s.discuss)}" target="_blank" rel="noopener">${s.comments} comments</a> · ${esc(s.host)} · ${esc(agoStr(s.at))}</div>
      <div class="story-tip"><span class="pill">${esc(s.cat.name)}</span> ${esc(s.cat.tip)}</div>
      <div class="story-a">
        ${fri ? `<button class="btn btn-sm" data-save="${i}" ${saved ? "disabled" : ""}>${saved ? "Saved for Friday" : "Save for Friday"}</button>` : ""}
        <button class="btn btn-sm" data-angle="${i}">Copy angle prompt</button>
        <span class="small muted" data-nmsg="${i}" role="status"></span>
      </div>
    </div>
  </li>`;
}

function bindStories(root, stories, fri, rerender) {
  root.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", () => {
    const s = stories[Number(b.dataset.save)];
    const cur = entry(fri).notes.trim();
    saveDay(fri, { notes: (cur ? cur + "\n" : "") + `- ${s.title} (${s.url})` });
    rerender();
  }));
  root.querySelectorAll("[data-angle]").forEach((b) => b.addEventListener("click", async () => {
    const i = Number(b.dataset.angle);
    const msg = root.querySelector(`[data-nmsg="${i}"]`);
    try { await navigator.clipboard.writeText(anglePrompt(stories[i])); msg.textContent = "Copied. Paste it into Claude."; }
    catch { msg.textContent = "Couldn't copy. Open the story and ask Claude for an angle."; }
  }));
}

async function renderNews(force) {
  const el = $("#view-news");
  const fri = nextFriday();
  const range = state.newsRange || 48;
  el.innerHTML = `
    <div class="li-head news-head">
      <div>
        <h2>AI news</h2>
        <p class="muted">The most talked-about AI stories, live from Hacker News. Each one has a tip for making it land with your audience. Save the best ones for ${fri ? esc(shortDate(fri)) : "Friday"}'s video.</p>
      </div>
      <div class="pager">
        <button class="btn ${range === 48 ? "sel" : ""}" data-range="48">48 hours</button>
        <button class="btn ${range === 168 ? "sel" : ""}" data-range="168">This week</button>
        <button class="btn" id="news-refresh" aria-label="Refresh">↻</button>
      </div>
    </div>
    <ol class="stories" id="stories"><li class="muted story-empty">Loading stories...</li></ol>`;
  el.querySelectorAll("[data-range]").forEach((b) => b.addEventListener("click", () => { state.newsRange = Number(b.dataset.range); state.news = null; renderNews(); }));
  $("#news-refresh").addEventListener("click", () => { state.news = null; renderNews(true); });
  try {
    if (!state.news || force || state.news.range !== range || Date.now() - state.news.at > 15 * 60 * 1000) {
      state.news = { range, at: Date.now(), items: (await fetchNews(range)).slice(0, 20) };
    }
  } catch { state.news = null; }
  const list = $("#stories");
  if (!list) return;
  const items = state.news?.items || [];
  if (!items.length) { list.innerHTML = `<li class="muted story-empty">Couldn't load stories right now. Press ↻ to try again.</li>`; return; }
  list.innerHTML = items.map((s, i) => storyRow(s, i, fri)).join("");
  bindStories(list, items, fri, () => renderNews());
}

async function renderFridayNews(k) {
  const box = $("#friday-news");
  if (!box) return;
  let items = [];
  try { items = (await fetchNews(168)).slice(0, 5); } catch { /* shown below */ }
  if (!$("#friday-news")) return;
  const pb = state.playbook?.formats?.find((f) => f.name === "Plain-English news");
  box.innerHTML = `<div class="film">
    <h4 class="film-h">Filming card</h4>
    ${introBlock(k)}
    <h4 class="film-h" style="margin-top:12px">This week's top AI stories</h4>
    ${pb ? `<p class="small muted">Hook format: <code>${esc(pb.pattern)}</code></p>` : ""}
    ${items.length ? `<ol class="stories compact">${items.map((s, i) => storyRow(s, i, k)).join("")}</ol>` : `<p class="muted small">Couldn't load stories. Check the News tab.</p>`}
  </div>`;
  bindStories(box, items, k, () => render());
}

// ---------- routing ----------
function render() {
  if (!state.plan) return;
  renderStats();
  const h = location.hash.slice(1) || "today";
  let view = h;
  let day = null;
  if (h.startsWith("day-")) { day = h.slice(4); view = "day"; }
  let today = false;
  // Unknown hashes (including the sign-in link's #access_token=...) fall back to Today.
  if (!["day", "month", "year", "news", "linkedin", "roadmap"].includes(view)) view = "today";
  if (view === "today" || (view === "day" && !(day && inRange(day)))) { view = "day"; today = true; }

  for (const v of ["day", "month", "year", "news", "linkedin", "roadmap"]) $("#view-" + v).hidden = v !== view;
  document.querySelectorAll(".tabs a").forEach((a) => {
    const on = a.dataset.view === view || (a.dataset.view === "today" && view === "day" && today);
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });

  if (view === "day") today ? renderToday() : renderDay(day);
  else if (view === "month") {
    if (!state.viewMonth) state.viewMonth = monthOf(clampDay(todayKey()));
    renderMonth(state.viewMonth);
  } else if (view === "year") renderYear();
  else if (view === "news") renderNews();
  else if (view === "linkedin") renderLinkedIn();
  else if (view === "roadmap") renderRoadmap();
}

// ---------- start ----------
(async () => {
  state.progress = loadLocal();
  bindLogin();
  try {
    await loadData();
  } catch (err) {
    const n = $("#load-error");
    n.hidden = false;
    n.textContent = "The plan couldn't load. " + err.message;
    return;
  }
  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });
  render();
  initSupabase();
})();
