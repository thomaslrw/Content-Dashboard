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
  jobs: [],
  jobsCloud: null,
  jobFilter: null,
  jobEdit: null,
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
    await loadJobsCloud();
    loadInbox().then(() => { if (location.hash === "#inbox") renderInbox(); });
  } else {
    state.inbox = null;
    updateInboxCount();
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

// Topics run in order and only move on when one is marked as posted.
// The video to make is the first topic not yet posted, so a missed day never skips a topic:
// the calendar date moves on, the topic doesn't.
const currentKey = () => state.allDays.find((k) => !isPosted(k)) || null;
const nextKey = (k) => { const i = state.allDays.indexOf(k); return i >= 0 && i < state.allDays.length - 1 ? state.allDays[i + 1] : null; };
const behindBy = (k) => (k ? Math.max(0, Math.round((parse(todayKey()) - parse(k)) / 864e5)) : 0);
// When an unposted topic will now go out if you post one a day from today.
function expectedDate(k) {
  const c = currentKey();
  if (!c || isPosted(k)) return null;
  const base = todayKey() > c ? todayKey() : c;
  return addDays(base, state.allDays.indexOf(k) - state.allDays.indexOf(c));
}

// ---------- stats ----------
function renderStats() {
  const total = state.allDays.length;
  const posted = state.allDays.filter((k) => isPosted(k)).length;
  const cur = currentKey();
  if (!cur) {
    $("#s-day").textContent = total; $("#s-day-l").textContent = "Videos, finished";
  } else {
    $("#s-day").textContent = dayNumber(cur); $("#s-day-l").textContent = `Next video, of ${total}`;
  }
  $("#s-posted").textContent = posted;
  $("#s-streak").textContent = behindBy(cur);
  const pct = Math.round((posted / total) * 100);
  $("#s-pct").textContent = pct + "%";
  $("#yearbar-fill").style.width = pct + "%";
  $("#range").textContent = `One video a day, ${fmt(state.plan.start, { day: "numeric", month: "short", year: "numeric" })} to ${fmt(state.plan.end, { day: "numeric", month: "short", year: "numeric" })}`;
}

// ---------- day view ----------
// Each topic is learned in the morning, then filmed and posted the same day.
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

const views = (n) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : n >= 1e3 ? `${Math.round(n / 100) / 10}K` : String(n || 0));
function reelBlock(k) {
  const r = state.days[k]?.reel;
  const url = r && safeUrl(r.url);
  if (!url) return "";
  return `<div class="reel">
    <div class="reel-h"><span class="type">${esc(r.platform)}</span> <strong>Top reel on this topic to break down</strong></div>
    <a href="${esc(url)}" target="_blank" rel="noopener">${esc(r.author)} · ${views(r.views)} views${r.secs ? ` · ${esc(r.secs)}s` : ""}${r.posted ? ` · ${esc(fmt(r.posted, { day: "numeric", month: "short", year: "numeric" }))}` : ""}</a>
    ${r.hook ? `<div class="reel-hook">Hook: "${esc(r.hook)}"</div>` : ""}
    ${r.why ? `<div class="muted small">Why it likely spread: ${esc(r.why)}</div>` : ""}
  </div>`;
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

function audienceBlock(d) {
  const a = d.audience;
  if (!a) return "";
  return `<div class="film-sec film-who"><span class="film-l">Who this one is for</span><p><strong>${esc(a.who)}</strong>${a.level ? ` <span class="pill">${esc(a.level)}</span>` : ""}</p>${a.knows ? `<p class="muted small">They already know: ${esc(a.knows)}</p>` : ""}</div>`;
}

function evidenceBlock(d) {
  const ev = Array.isArray(d.evidence) ? d.evidence : [];
  if (!ev.length) return "";
  return `<div class="film-sec film-evidence"><span class="film-l">Back up what you say</span>
    <p class="muted small">Every claim, the finding behind it and where it's from. The bold line is your on-screen graphic. Say "according to..." and name the source.</p>
    <ol class="evidence">${ev.map((e) => {
      const url = safeUrl(e.url);
      const src = url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(e.source)}</a>` : esc(e.source || "");
      return `<li><div class="ev-claim">${esc(e.claim)}</div><div class="ev-fact">${esc(e.fact)}</div><div class="ev-src">${src}${e.date ? ` · ${esc(e.date)}` : ""}${e.check ? ` · <span class="ev-check">${esc(e.check)}</span>` : ""}</div></li>`;
    }).join("")}</ol></div>`;
}

function applyBlock(d) {
  const ap = d.apply;
  if (!ap) return "";
  return `<div class="film-sec film-apply"><span class="film-l">How this applies to them</span>
    ${ap.why ? `<p>${esc(ap.why)}</p>` : ""}
    <p><strong>What they can do today: ${esc(ap.do)}</strong></p>
    ${ap.steps?.length ? `<ol>${ap.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
    <p class="muted small">Say this after your points. Information is what they learn, education is what they do next.</p></div>`;
}

function filmingCard(k) {
  const d = state.days[k] || {};
  return `<div class="film">
    <h4 class="film-h">Filming card</h4>
    ${audienceBlock(d)}
    ${introBlock(k)}
    ${d.hooks ? `<div class="film-sec"><span class="film-l">Hook options</span><ol class="hooks">${d.hooks.map((h) => `<li>${esc(h)}</li>`).join("")}</ol></div>` : ""}
    ${d.points ? `<div class="film-sec"><span class="film-l">Key points</span><ol>${d.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ol></div>` : ""}
    ${evidenceBlock(d)}
    ${applyBlock(d)}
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
  const k = currentKey();
  const late = behindBy(k);
  const isNews = k && state.days[k]?.format === "News";

  const card = k ? `
    <section class="card step ${isPosted(k) ? "complete" : ""}">
      <div class="step-head"><span class="step-n">${dayNumber(k)}</span><div><h3>Today's video</h3><p class="muted small">Learn it this morning, film, edit and post it today${late ? `. Planned for ${esc(shortDate(k))}, it stays here until you mark it posted` : ""}</p></div></div>
      ${topicHead(k)}
      <div class="phase-row">
        <div class="phase ${isLearned(k) ? "done" : ""}"><span class="phase-n">1</span><div><strong>Morning: learn</strong><div class="muted small">${isNews ? "Pick this week's stories" : `Resources below${learnMins(k) ? `, about ${Math.round(learnMins(k) / 6) / 10} hrs` : ""}`}</div></div></div>
        <div class="phase"><span class="phase-n">2</span><div><strong>Film and edit</strong><div class="muted small">Use the filming card and the evidence for graphics</div></div></div>
        <div class="phase ${isPosted(k) ? "done" : ""}"><span class="phase-n">3</span><div><strong>Post</strong><div class="muted small">Mark it posted to move on</div></div></div>
      </div>
      ${isNews ? "" : `<h4 class="section-h sub"><span>1. Learn first</span>${hrs(learnMins(k))}</h4>${learnList(k)}${reelBlock(k)}`}
      ${isNews ? `<div id="friday-news" class="friday"><p class="muted small">Loading this week's stories...</p></div>` : filmingCard(k)}
      <div class="step-body">
        ${notesBox(k, isNews ? "Stories you saved this week" : "What you learned", "Hook, key points, examples, things that surprised you...")}
        <div class="btn-row">${actionBtn(k, "learn")}${actionBtn(k, "post")}</div>
      </div>
    </section>`
    : `<section class="card step"><div class="step-head"><span class="step-n">✓</span><div><h3>All videos posted</h3><p class="muted small">The plan has finished.</p></div></div></section>`;

  const nk = k ? nextKey(k) : null;
  const next = nk ? `<p class="muted small up-next">Up next: <a href="#day-${nk}">${esc(state.days[nk]?.title || "Topic coming soon")}</a></p>` : "";

  el.innerHTML = `
    <div class="day-head">
      <div>
        <div class="kicker">Today${k ? ` · Video ${dayNumber(k)} of ${state.allDays.length}` : ""}${late ? ` · ${late} ${late === 1 ? "day" : "days"} behind the original dates` : ""}</div>
        <h2>${esc(fmt(t, { weekday: "long", day: "numeric", month: "long" }))}</h2>
      </div>
    </div>
    <div class="steps">${card}</div>
    ${next}
    ${playbookPanel()}`;
  bindTopic(el);
  if (isNews) renderFridayNews(k);
}

function renderDay(k) {
  const el = $("#view-day");
  const prev = k > state.plan.start ? addDays(k, -1) : null;
  const next = k < state.plan.end ? addDays(k, 1) : null;
  el.innerHTML = `
    <div class="day-head">
      <div>
        <div class="kicker">Video ${dayNumber(k)} of ${state.allDays.length} · ${isPosted(k) ? "Posted" : k === currentKey() ? "Up now" : `Now due ${esc(shortDate(expectedDate(k)))}`} · Originally ${esc(shortDate(k))}</div>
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
        ${reelBlock(k)}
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
  const cur = currentKey();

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
        return `<li><a class="mrow ${k === cur ? "today" : ""}" href="#day-${k}">
          <span class="d">${esc(fmt(k, { day: "numeric" }))}<small>${esc(fmt(k, { weekday: "short" }))}</small></span>
          <span><span class="t ${d.title ? "" : "empty"}">${esc(d.title || "Topic coming soon")}</span>${d.format ? `<span class="f">${esc(d.format)}</span>` : ""}${k === cur ? `<span class="f">Up now</span>` : !isPosted(k) && expectedDate(k) !== k ? `<span class="f">Now ${esc(shortDate(expectedDate(k)))}</span>` : ""}</span>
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
  const cur = currentKey();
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
          return `<a class="cell ${d?.title ? "has" : ""} ${k === cur ? "today" : ""}" data-p="${isPosted(k) ? 2 : isLearned(k) ? 1 : 0}" href="#day-${k}" title="${esc(label)}" aria-label="${esc(label)}"></a>`;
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


// ---------- Inbox: job emails ----------
// A scheduled task reads Gmail (read-only) and adds a short summary of every job-related
// email to the Supabase "inbox_items" table. Only the signed-in owner can read them.
const INBOX_KINDS = ["Interview", "Offer", "Assessment", "Reply", "Rejection", "Confirmation", "Registration", "Other"];
async function loadInbox() {
  if (!state.sb || !state.user) { state.inbox = null; return; }
  const { data, error } = await state.sb.from("inbox_items").select("*").order("received_at", { ascending: false }).limit(300);
  state.inboxMissing = !!error;
  state.inbox = error ? [] : data;
  updateInboxCount();
}
function updateInboxCount() {
  const n = (state.inbox || []).filter((i) => !i.done).length;
  const el = $("#inbox-count");
  if (!el) return;
  el.hidden = !n;
  el.textContent = n;
}
async function setInboxDone(item, done) {
  item.done = done;
  updateInboxCount();
  renderInbox();
  const { error } = await state.sb.from("inbox_items").update({ done }).eq("id", item.id);
  setSync(error ? "Couldn't save, try again" : "Synced", !error);
}
// Apple Mail opens a specific email from its Message-ID header: message://%3C<id>%3E
const mailLink = (id) => {
  if (typeof id !== "string") return null;
  const clean = id.trim().replace(/^<|>$/g, "");
  return /^[^\s<>]+@[^\s<>]+$/.test(clean) ? `message://%3C${encodeURIComponent(clean)}%3E` : null;
};
function inboxRow(i) {
  const when = i.received_at ? new Date(i.received_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "";
  const kind = INBOX_KINDS.includes(i.kind) ? i.kind : "Other";
  return `<li class="inbox-item ${i.done ? "done" : ""}">
    <div class="job-main">
      <div class="job-t"><strong>${esc(i.company || i.sender || "Unknown sender")}</strong> <span class="pill ik-${kind.toLowerCase()}">${esc(kind)}</span> <span class="muted small">${esc(when)}</span></div>
      <div class="job-r">${esc(i.subject || "")}</div>
      ${i.summary ? `<div class="small job-n">${esc(i.summary)}</div>` : ""}
      ${i.action ? `<div class="small inbox-action">To do: ${esc(i.action)}${i.due ? ` · by ${esc(dShort(i.due))}` : ""}</div>` : ""}
    </div>
    <div class="job-side">
      ${mailLink(i.message_id) ? `<a class="btn btn-sm" href="${esc(mailLink(i.message_id))}">Open in Mail</a>${safeUrl(i.link) ? `<a class="small muted gmail-link" href="${esc(i.link)}" target="_blank" rel="noopener">Gmail</a>` : ""}`
        : safeUrl(i.link) ? `<a class="btn btn-sm" href="${esc(i.link)}" target="_blank" rel="noopener">Open in Gmail</a>` : ""}
      <button class="btn btn-sm ${i.done ? "" : "primary"}" data-done="${esc(i.id)}">${i.done ? "Undo" : "Done"}</button>
    </div>
  </li>`;
}
// Generic emails: application received, talent sign-up confirmed, and anything else that needs nothing from you.
const isGenericInbox = (i) => ["Confirmation", "Registration"].includes(i.kind) || (!INBOX_KINDS.includes(i.kind) || i.kind === "Other") && !i.action;
const INBOX_HIDE_KEY = "content-dashboard-inbox-hide-generic-v1";
async function renderInbox() {
  const el = $("#view-inbox");
  if (!state.sb || !state.user) {
    el.innerHTML = `<div class="li-head news-head"><div><h2>Inbox</h2><p class="muted">Every job email in one place: replies, interviews, assessments, confirmations and talent sign-ups.</p></div></div>
      <p class="notice">Sign in (top right) to see your inbox. Your emails are private to your account and never stored in the website's code.</p>`;
    return;
  }
  if (state.inbox == null) { el.innerHTML = `<p class="muted">Loading your inbox...</p>`; await loadInbox(); }
  const filter = state.inboxFilter || "New";
  if (state.inboxHideGeneric == null) { try { state.inboxHideGeneric = localStorage.getItem(INBOX_HIDE_KEY) === "1"; } catch { state.inboxHideGeneric = false; } }
  const all = state.inbox || [];
  const hiddenCount = all.filter((i) => isGenericInbox(i) && !i.done).length;
  const items = state.inboxHideGeneric ? all.filter((i) => !isGenericInbox(i)) : all;
  const shown = items.filter((i) => filter === "All" ? true : filter === "New" ? !i.done : !i.done && i.action);
  const toAct = items.filter((i) => !i.done && i.action).length;
  el.innerHTML = `
    <div class="li-head news-head">
      <div><h2>Inbox</h2><p class="muted">Every job email in one place: replies, interviews, assessments, confirmations and talent sign-ups. Checked in Gmail three times a day.</p></div>
      <button class="btn" id="inbox-refresh">Refresh</button>
    </div>
    ${state.inboxMissing ? `<p class="notice">The inbox table isn't set up yet. Run <code>supabase/inbox.sql</code> in Supabase once, plus the private setup line.</p>` : ""}
    <div class="pager job-filter">${["New", "To do", "All"].map((f) => `<button class="btn btn-sm ${f === filter ? "sel" : ""}" data-ifilter="${f}">${f}${f === "To do" ? ` (${toAct})` : f === "New" ? ` (${items.filter((i) => !i.done).length})` : ""}</button>`).join("")}
      <label class="switch small"><input type="checkbox" id="inbox-hide-generic" ${state.inboxHideGeneric ? "checked" : ""}><span class="switch-track"></span>Hide confirmations and sign-ups${state.inboxHideGeneric && hiddenCount ? ` (${hiddenCount} hidden)` : ""}</label></div>
    ${shown.length ? `<ul class="jobs">${shown.map(inboxRow).join("")}</ul>` : `<div class="blankslate"><h3>${items.length ? "All caught up" : "Nothing here yet"}</h3><p class="muted">${items.length ? "New job emails will show up here." : "Job emails appear after the next Gmail check."}</p></div>`}`;
  el.querySelectorAll("[data-ifilter]").forEach((b) => b.addEventListener("click", () => { state.inboxFilter = b.dataset.ifilter; renderInbox(); }));
  el.querySelectorAll("[data-done]").forEach((b) => b.addEventListener("click", () => {
    const it = items.find((i) => i.id === b.dataset.done);
    if (it) setInboxDone(it, !it.done);
  }));
  $("#inbox-hide-generic").addEventListener("change", (e) => { state.inboxHideGeneric = e.target.checked; try { localStorage.setItem(INBOX_HIDE_KEY, e.target.checked ? "1" : "0"); } catch { /* storage unavailable */ } renderInbox(); });
  $("#inbox-refresh").addEventListener("click", async () => { state.inbox = null; renderInbox(); });
}

// ---------- Jobs: application tracker ----------
// Saved on this device, and synced to the Supabase "applications" table when signed in.
const JOBS_KEY = "content-dashboard-jobs-v1";
const JOB_STATUSES = ["To apply", "Applied", "Interview", "Offer", "Rejected"];
const JOB_KINDS = ["Startup", "Apprenticeship", "Internship", "Job"];
const FOLLOW_UP_DAYS = 7;

function loadJobs() {
  try { const j = JSON.parse(localStorage.getItem(JOBS_KEY)); return Array.isArray(j) ? j : []; } catch { return []; }
}
function saveJobsLocal() {
  try { localStorage.setItem(JOBS_KEY, JSON.stringify(state.jobs)); } catch { /* storage unavailable */ }
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

async function pushJob(job) {
  if (!state.sb || !state.user || state.jobsCloud === false) return;
  const { error } = await state.sb.from("applications").upsert(
    { id: job.id, user_id: state.user.id, data: job, updated_at: new Date().toISOString() }, { onConflict: "id" });
  setSync(error ? "Sync failed, saved here" : "Synced", !error);
}
async function dropJob(id) {
  if (!state.sb || !state.user || state.jobsCloud === false) return;
  const { error } = await state.sb.from("applications").delete().eq("id", id);
  setSync(error ? "Sync failed, saved here" : "Synced", !error);
}

async function loadJobsCloud() {
  const { data, error } = await state.sb.from("applications").select("id, data");
  if (error) { state.jobsCloud = false; return; } // table not created yet: keep working on this device
  state.jobsCloud = true;
  const byId = new Map(data.map((r) => [r.id, r.data]));
  const toPush = [];
  for (const j of state.jobs) {
    const c = byId.get(j.id);
    if (!c || (j.updated || "") > (c.updated || "")) { byId.set(j.id, j); toPush.push(j); }
  }
  state.jobs = [...byId.values()];
  saveJobsLocal();
  for (const j of toPush) await pushJob(j);
}

function upsertJob(job) {
  job.updated = new Date().toISOString();
  const i = state.jobs.findIndex((j) => j.id === job.id);
  if (i >= 0) state.jobs[i] = job; else state.jobs.push(job);
  saveJobsLocal();
  pushJob(job);
}
function removeJob(id) {
  state.jobs = state.jobs.filter((j) => j.id !== id);
  saveJobsLocal();
  dropJob(id);
}
function setStatus(job, status) {
  job.status = status;
  if (status === "Applied" && !job.applied) {
    job.applied = todayKey();
    if (!job.followUp) job.followUp = addDays(job.applied, FOLLOW_UP_DAYS);
  }
  upsertJob(job);
}

const dShort = (k) => (k ? fmt(k, { day: "numeric", month: "short" }) : "");
const daysTo = (k) => Math.round((parse(k) - parse(todayKey())) / 86400000);

function attentionItems() {
  const out = [];
  for (const j of state.jobs) {
    if (j.status === "To apply" && j.deadline && daysTo(j.deadline) <= 21 && daysTo(j.deadline) >= 0)
      out.push({ j, when: j.deadline, text: `Apply by ${dShort(j.deadline)} (${daysTo(j.deadline)} days)` });
    if (j.status === "Applied" && j.followUp && daysTo(j.followUp) <= 0)
      out.push({ j, when: j.followUp, text: `Follow up (due ${dShort(j.followUp)})` });
    if (j.status === "Interview" && j.interview && daysTo(j.interview) >= 0 && daysTo(j.interview) <= 7)
      out.push({ j, when: j.interview, text: `Interview ${dShort(j.interview)}` });
  }
  return out.sort((a, b) => a.when.localeCompare(b.when));
}

// Job leads: adverts researched for you, refreshed twice a week by a scheduled task.
async function loadLeads() {
  if (state.leads) return;
  try {
    const r = await fetch("data/job-leads.json", { cache: "no-cache" });
    state.leads = r.ok ? await r.json() : { leads: [] };
  } catch { state.leads = { leads: [] }; }
}
const norm = (u) => (u || "").replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
const tracked = (l) => state.jobs.some((j) => norm(j.url) === norm(l.url) || (j.company === l.company && j.role === l.role));

const openLeads = () => (state.leads?.leads || []).filter((l) => (!l.deadline || daysTo(l.deadline) >= 0) && !tracked(l) && !(state.hiddenLeads || []).includes(norm(l.url)));
const comingLeads = () => (state.leads?.coming || []).filter((l) => !tracked(l) && !(state.hiddenLeads || []).includes(norm(l.url)));
const watchLeads = () => (state.leads?.watch || []).filter((l) => !tracked(l) && !(state.hiddenLeads || []).includes(norm(l.url)));

// Sorting and filtering for job leads. chance and fit are 1 to 5 estimates set with each lead.
const LEAD_SORTS = [["soon", "Closing soonest"], ["chance", "Best chance first"], ["fit", "Best fit first"], ["pay", "Highest pay"]];
const isLondon = (l) => /london|\b(EC|WC)\d|\b(E|N|NW|SE|SW|W)\d{1,2}\b/i.test(l.location || "") && !/^remote/i.test(l.location || "");
const leadPay = (l) => { const m = String(l.pay || "").replace(/,/g, "").match(/£(\d+)/g); return m ? Math.max(...m.map((x) => Number(x.slice(1)))) : 0; };
const LEAD_TYPES = [["all", "All"], ["startup", "Startups"], ["job", "Jobs"], ["internship", "Internships"]];
const leadType = (l) => /intern|programme/i.test(l.kind || "") ? "internship" : /startup/i.test(l.kind || "") ? "startup" : "job";
const leadTypeSel = () => { const t = (state.leadFilter || {}).type; return LEAD_TYPES.some(([v]) => v === t) ? t : "all"; };
function shapeLeads(arr) {
  const f = state.leadFilter || {};
  let rows = arr.map((l, i) => [l, i]);
  if (leadTypeSel() !== "all") rows = rows.filter(([l]) => leadType(l) === leadTypeSel());
  if (f.place === "london") rows = rows.filter(([l]) => isLondon(l));
  if (f.place === "outside") rows = rows.filter(([l]) => !isLondon(l));
  const s = f.sort || "soon";
  const by = {
    soon: (a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"),
    chance: (a, b) => (b.chance || 0) - (a.chance || 0) || (b.fit || 0) - (a.fit || 0),
    fit: (a, b) => (b.fit || 0) - (a.fit || 0) || (b.chance || 0) - (a.chance || 0),
    pay: (a, b) => leadPay(b) - leadPay(a),
  }[s];
  return rows.sort(([a], [b]) => by(a, b));
}
const dots = (n) => "●".repeat(n || 0) + "○".repeat(5 - (n || 0));

function leadsPanel() {
  if (!state.leadFilter) { try { state.leadFilter = JSON.parse(localStorage.getItem("content-dashboard-lead-filter-v1") || "{}"); } catch { state.leadFilter = {}; } }
  const all = (state.leads?.leads || []).filter((l) => !l.deadline || daysTo(l.deadline) >= 0);
  const soon = state.leads?.coming || [];
  const firms = state.leads?.watch || [];
  if (!all.length && !soon.length && !firms.length) return "";
  const tab = ["coming", "watch"].includes(state.leadsTab) ? state.leadsTab : "open";
  const fresh = openLeads();
  const later = comingLeads();
  const watch = watchLeads();
  const item = (l, i, key) => `<li class="lead">
    <div class="job-main">
      <div class="job-t"><a href="${esc(safeUrl(l.url) || "#")}" target="_blank" rel="noopener">${esc(l.company)}</a> <span class="pill">${esc(l.kind)}</span></div>
      <div class="job-r">${esc(l.role)}</div>
      ${l.chance || l.fit ? `<div class="small lead-score"><span title="My estimate of your chance of getting it">Chance <b>${dots(l.chance)}</b></span><span title="How close it is to your interests in tech, data and AI">Fit <b>${dots(l.fit)}</b></span></div>` : ""}
      <div class="small muted">${[l.location, l.pay, l.opens ? `Opens ${l.opens}` : "", l.deadline ? `Closes ${dShort(l.deadline)} (${daysTo(l.deadline)} day${daysTo(l.deadline) === 1 ? "" : "s"})` : ""].filter(Boolean).map(esc).join(" · ")}</div>
      ${l.why ? `<div class="small job-n">${esc(l.why)}</div>` : ""}
      ${l.when ? `<div class="small muted">Usually hires: ${esc(l.when)}</div>` : ""}
      ${l.checked ? `<div class="small lead-check">${CHECK} ${esc(l.checked)}</div>` : ""}
    </div>
    <div class="job-side"><button class="btn btn-sm primary" data-${key}="${i}">${key === "lead" ? "Add to tracker" : "Track it"}</button><button class="btn btn-sm" data-hide-${key}="${i}">Not for me</button></div>
  </li>`;
  const list = tab === "open" ? fresh : tab === "coming" ? later : watch;
  const key = tab === "open" ? "lead" : tab === "coming" ? "soon" : "watch";
  const empty = tab === "open" ? "You've added or hidden every lead. New ones arrive twice a week." : tab === "coming" ? "Nothing coming up right now. The refresh adds schemes here before they open." : "No companies on the watch list right now.";
  return `<details class="card leads" ${state.leadsOpen === false ? "" : "open"}>
    <summary><strong>Job leads</strong> <span class="muted small">${fresh.length} open · ${later.length} coming up · ${watch.length} to watch · updated ${esc(state.leads.updated ? dShort(state.leads.updated) : "")}</span></summary>
    <div class="pager lead-tabs"><button class="btn btn-sm ${tab === "open" ? "sel" : ""}" data-ltab="open">Open now (${fresh.length})</button><button class="btn btn-sm ${tab === "coming" ? "sel" : ""}" data-ltab="coming">Coming up (${later.length})</button><button class="btn btn-sm ${tab === "watch" ? "sel" : ""}" data-ltab="watch">Companies to watch (${watch.length})</button></div>
    ${tab === "watch" ? `<p class="muted small">No open advert right now, but these firms regularly take on people without a degree. Get on their talent lists so you hear first.</p>` : ""}
    <div class="lead-controls">
      <label class="small">Sort <select id="lead-sort">${LEAD_SORTS.map(([v, n]) => `<option value="${v}" ${((state.leadFilter || {}).sort || "soon") === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <div class="pager">${LEAD_TYPES.map(([v, n]) => `<button class="btn btn-sm ${leadTypeSel() === v ? "sel" : ""}" data-ltype="${v}">${n}</button>`).join("")}</div>
      <div class="pager">${[["all", "Anywhere"], ["london", "London"], ["outside", "Outside London"]].map(([v, n]) => `<button class="btn btn-sm ${((state.leadFilter || {}).place || "all") === v ? "sel" : ""}" data-lplace="${v}">${n}</button>`).join("")}</div>
    </div>
    ${(() => { const shown = shapeLeads(list); return shown.length ? `<ul class="jobs">${shown.map(([l, i]) => item(l, i, key)).join("")}</ul>` : `<p class="muted small">${list.length ? "Nothing matches these filters." : empty}</p>`; })()}
  </details>`;
}

function jobForm(j) {
  const v = (f) => esc(j?.[f] || "");
  const opts = (list, cur) => list.map((o) => `<option ${o === cur ? "selected" : ""}>${esc(o)}</option>`).join("");
  return `<form class="card job-form" id="job-form">
    <h3>${j ? "Edit application" : "Add application"}</h3>
    <div class="jf-grid">
      <label>Company<input name="company" required value="${v("company")}"></label>
      <label>Role<input name="role" required value="${v("role")}"></label>
      <label>Type<select name="kind">${opts(JOB_KINDS, j?.kind || "Startup")}</select></label>
      <label>Status<select name="status">${opts(JOB_STATUSES, j?.status || "To apply")}</select></label>
      <label class="wide">Link<input name="url" type="url" placeholder="https://" value="${v("url")}"></label>
      <label>Deadline<input name="deadline" type="date" value="${v("deadline")}"></label>
      <label>Applied on<input name="applied" type="date" value="${v("applied")}"></label>
      <label>Follow up on<input name="followUp" type="date" value="${v("followUp")}"></label>
      <label>Interview on<input name="interview" type="date" value="${v("interview")}"></label>
      <label>Salary<input name="salary" placeholder="e.g. £28k" value="${v("salary")}"></label>
      <label>Contact<input name="contact" placeholder="Name or email" value="${v("contact")}"></label>
      <label class="wide">Notes<textarea name="notes" rows="3">${v("notes")}</textarea></label>
    </div>
    <div class="row">
      <button type="button" class="btn ghost" id="job-cancel">Cancel</button>
      <button type="submit" class="btn primary">${j ? "Save" : "Add"}</button>
    </div>
  </form>`;
}

function jobRow(j) {
  const url = safeUrl(j.url);
  const dates = [
    j.deadline && j.status === "To apply" ? `Deadline ${dShort(j.deadline)}` : "",
    j.applied ? `Applied ${dShort(j.applied)}` : "",
    j.followUp && j.status === "Applied" ? `Follow up ${dShort(j.followUp)}` : "",
    j.interview ? `Interview ${dShort(j.interview)}` : "",
    j.salary ? esc(j.salary) : "",
  ].filter(Boolean).join(" · ");
  return `<li class="job" data-id="${esc(j.id)}">
    <div class="job-main">
      <div class="job-t">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(j.company)}</a>` : esc(j.company)} <span class="pill">${esc(j.kind)}</span></div>
      <div class="job-r">${esc(j.role)}</div>
      ${dates ? `<div class="small muted">${dates}</div>` : ""}
      ${j.contact ? `<div class="small muted">Contact: ${esc(j.contact)}</div>` : ""}
      ${j.notes ? `<div class="small job-n">${esc(j.notes)}</div>` : ""}
    </div>
    <div class="job-side">
      <select class="job-status st-${esc(j.status.replace(/\s/g, "-").toLowerCase())}" data-status aria-label="Status">${JOB_STATUSES.map((s) => `<option ${s === j.status ? "selected" : ""}>${s}</option>`).join("")}</select>
      <div class="job-btns"><button class="btn btn-sm" data-edit>Edit</button><button class="btn btn-sm danger" data-del>Delete</button></div>
    </div>
  </li>`;
}

function renderJobs() {
  const el = $("#view-jobs");
  const filter = state.jobFilter || "Active";
  const count = (s) => state.jobs.filter((j) => j.status === s).length;
  const active = (j) => j.status !== "Rejected";
  const shown = state.jobs
    .filter((j) => filter === "All" ? true : filter === "Active" ? active(j) : j.status === filter)
    .sort((a, b) => JOB_STATUSES.indexOf(a.status) - JOB_STATUSES.indexOf(b.status) || (b.updated || "").localeCompare(a.updated || ""));
  const attn = attentionItems();
  const editing = state.jobEdit === "new" ? null : state.jobs.find((j) => j.id === state.jobEdit);
  if (!state.jobsTab) { try { state.jobsTab = localStorage.getItem("content-dashboard-jobs-tab-v1") || "pipeline"; } catch { state.jobsTab = "pipeline"; } }
  const jt = ["leads", "interview"].includes(state.jobsTab) ? state.jobsTab : "pipeline";
  const leadCount = openLeads().length;
  const pipeCount = state.jobs.filter(active).length;
  el.innerHTML = `
    <div class="li-head news-head">
      <div><h2>Job applications</h2><p class="muted">Every role you're going for, what's due, and who to chase.</p></div>
      <button class="btn primary" id="job-add">Add application</button>
    </div>
    <div class="pager jobs-tabs" role="tablist">
      <button class="btn ${jt === "pipeline" ? "sel" : ""}" role="tab" aria-selected="${jt === "pipeline"}" data-jtab="pipeline">Pipeline <span class="muted small">${pipeCount}</span></button>
      <button class="btn ${jt === "leads" ? "sel" : ""}" role="tab" aria-selected="${jt === "leads"}" data-jtab="leads">Job leads <span class="muted small">${leadCount}</span></button>
      <button class="btn ${jt === "interview" ? "sel" : ""}" role="tab" aria-selected="${jt === "interview"}" data-jtab="interview">Interview trainer</button>
    </div>
    ${state.jobsCloud === false && state.user ? `<p class="notice">Applications are only saved on this device until the jobs table is added in Supabase. Run <code>supabase/applications.sql</code> once to sync them.</p>` : ""}
    ${state.jobEdit ? jobForm(editing) : ""}
    ${jt === "interview" ? `<div id="iv-trainer"></div>` : jt === "leads" ? (leadsPanel() || `<div class="blankslate"><h3>No job leads right now</h3><p class="muted">New ones arrive twice a week.</p></div>`) : `
    <div class="stats job-stats">
      <div class="stat"><span class="stat-n">${count("To apply")}</span><span class="stat-l">To apply</span></div>
      <div class="stat"><span class="stat-n">${count("Applied")}</span><span class="stat-l">Applied</span></div>
      <div class="stat"><span class="stat-n">${count("Interview")}</span><span class="stat-l">Interviews</span></div>
      <div class="stat"><span class="stat-n">${count("Offer")}</span><span class="stat-l">Offers</span></div>
    </div>
    ${attn.length ? `<div class="card attn"><h3>Needs attention</h3><ul>${attn.map((a) => `<li><strong>${esc(a.j.company)}</strong> <span class="muted">${esc(a.j.role)}</span><br><span class="small">${esc(a.text)}</span></li>`).join("")}</ul></div>` : ""}
    <div class="pager job-filter">${["Active", ...JOB_STATUSES, "All"].map((f) => `<button class="btn btn-sm ${f === filter ? "sel" : ""}" data-filter="${f}">${f}</button>`).join("")}</div>
    ${shown.length ? `<ul class="jobs">${shown.map(jobRow).join("")}</ul>` : `<div class="blankslate">
      <h3>${state.jobs.length ? "Nothing here" : "No applications yet"}</h3>
      <p class="muted">${state.jobs.length ? "Try another filter." : "Add one yourself, or add one from the Job leads tab."}</p>
    </div>`}`}`;

  if (jt === "interview" && window.InterviewTrainer) window.InterviewTrainer.mount(el.querySelector("#iv-trainer"));
  const fresh = openLeads();
  const later = comingLeads();
  const watch = watchLeads();
  const hide = (l) => {
    state.hiddenLeads = [...(state.hiddenLeads || []), norm(l.url)];
    try { localStorage.setItem("content-dashboard-hidden-leads-v1", JSON.stringify(state.hiddenLeads)); } catch { /* storage unavailable */ }
    renderJobs();
  };
  const track = (l) => {
    upsertJob({ id: newId(), status: "To apply", company: l.company, role: l.role, kind: JOB_KINDS.includes(l.kind) ? l.kind : "Job", url: l.url, deadline: l.deadline || "", salary: l.pay || "", notes: [l.opens ? `Opens ${l.opens}` : "", l.when ? `Usually hires ${l.when}` : "", l.location, l.why, l.checked].filter(Boolean).join(". ") });
    renderJobs();
  };
  el.querySelectorAll("[data-jtab]").forEach((b) => b.addEventListener("click", () => { state.jobsTab = b.dataset.jtab; try { localStorage.setItem("content-dashboard-jobs-tab-v1", state.jobsTab); } catch { /* storage unavailable */ } renderJobs(); }));
  el.querySelector(".leads")?.addEventListener("toggle", (e) => { state.leadsOpen = e.target.open; });
  const setLF = (k, v) => { state.leadFilter = { ...(state.leadFilter || {}), [k]: v }; try { localStorage.setItem("content-dashboard-lead-filter-v1", JSON.stringify(state.leadFilter)); } catch { /* storage unavailable */ } renderJobs(); };
  el.querySelector("#lead-sort")?.addEventListener("change", (e) => setLF("sort", e.target.value));
  el.querySelectorAll("[data-ltype]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); setLF("type", b.dataset.ltype); }));
  el.querySelectorAll("[data-lplace]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); setLF("place", b.dataset.lplace); }));
  el.querySelectorAll("[data-ltab]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); state.leadsTab = b.dataset.ltab; renderJobs(); }));
  el.querySelectorAll("[data-lead]").forEach((b) => b.addEventListener("click", () => track(fresh[Number(b.dataset.lead)])));
  el.querySelectorAll("[data-soon]").forEach((b) => b.addEventListener("click", () => track(later[Number(b.dataset.soon)])));
  el.querySelectorAll("[data-hide-lead]").forEach((b) => b.addEventListener("click", () => hide(fresh[Number(b.dataset.hideLead)])));
  el.querySelectorAll("[data-hide-soon]").forEach((b) => b.addEventListener("click", () => hide(later[Number(b.dataset.hideSoon)])));
  el.querySelectorAll("[data-watch]").forEach((b) => b.addEventListener("click", () => track(watch[Number(b.dataset.watch)])));
  el.querySelectorAll("[data-hide-watch]").forEach((b) => b.addEventListener("click", () => hide(watch[Number(b.dataset.hideWatch)])));
  $("#job-add").addEventListener("click", () => { state.jobEdit = "new"; renderJobs(); $("#job-form input")?.focus(); });
  el.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => { state.jobFilter = b.dataset.filter; renderJobs(); }));
  const form = $("#job-form");
  if (form) {
    $("#job-cancel").addEventListener("click", () => { state.jobEdit = null; renderJobs(); });
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(form).entries());
      for (const k of Object.keys(f)) f[k] = f[k].trim();
      const job = { ...(editing || { id: newId() }), ...f };
      if (job.status === "Applied" && !job.applied) job.applied = todayKey();
      if (job.applied && !job.followUp && job.status === "Applied") job.followUp = addDays(job.applied, FOLLOW_UP_DAYS);
      upsertJob(job);
      state.jobEdit = null;
      renderJobs();
    });
  }
  el.querySelectorAll(".job").forEach((li) => {
    const job = state.jobs.find((j) => j.id === li.dataset.id);
    li.querySelector("[data-status]").addEventListener("change", (e) => { setStatus(job, e.target.value); renderJobs(); });
    li.querySelector("[data-edit]").addEventListener("click", () => { state.jobEdit = job.id; renderJobs(); window.scrollTo(0, 0); });
    li.querySelector("[data-del]").addEventListener("click", (e) => {
      const b = e.currentTarget;
      if (b.dataset.confirm) { removeJob(job.id); renderJobs(); return; }
      b.dataset.confirm = "1"; b.textContent = "Confirm delete";
      setTimeout(() => { if (b.isConnected) { delete b.dataset.confirm; b.textContent = "Delete"; } }, 3000);
    });
  });
}

// ---------- routing ----------
function render() {
  const h = location.hash.slice(1) || "today";
  const app = h === "jobs" ? "jobs" : h === "inbox" ? "inbox" : "content";
  const jobs = app === "jobs";
  $("#content-head").hidden = app !== "content";
  document.querySelectorAll(".apps a").forEach((a) => {
    const on = a.dataset.app === app;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  $("#view-inbox").hidden = app !== "inbox";
  if (app === "inbox") {
    for (const v of ["day", "month", "year", "news", "linkedin", "roadmap", "jobs"]) $("#view-" + v).hidden = true;
    renderInbox();
    return;
  }
  if (jobs) {
    for (const v of ["day", "month", "year", "news", "linkedin", "roadmap"]) $("#view-" + v).hidden = true;
    $("#view-jobs").hidden = false;
    renderJobs();
    if (!state.leads) loadLeads().then(() => { if (location.hash === "#jobs") renderJobs(); });
    return;
  }
  $("#view-jobs").hidden = true;
  if (!state.plan) return;
  renderStats();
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
    if (!state.viewMonth) state.viewMonth = monthOf(currentKey() || clampDay(todayKey()));
    renderMonth(state.viewMonth);
  } else if (view === "year") renderYear();
  else if (view === "news") renderNews();
  else if (view === "linkedin") renderLinkedIn();
  else if (view === "roadmap") renderRoadmap();
}

// ---------- start ----------
(async () => {
  state.progress = loadLocal();
  state.jobs = loadJobs();
  try { state.hiddenLeads = JSON.parse(localStorage.getItem("content-dashboard-hidden-leads-v1")) || []; } catch { state.hiddenLeads = []; }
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
