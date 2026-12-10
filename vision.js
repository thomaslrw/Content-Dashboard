// The studio: a vision board, daily quote, intention and focus timer
// that sits above the Content and Jobs pages. Self-contained; it only
// reads the URL hash and keeps its own state in localStorage.

const U = (id, w = 900) => `https://images.unsplash.com/photo-${id}?w=${w}&q=72&auto=format&fit=crop`;

const BOARD = {
  content: [
    { id: "1615874959474-d609969a20ed", cap: "Your own place, plants everywhere", big: true },
    { id: "1509042239860-f550ce710b93", cap: "Coffee first, then create" },
    { id: "1517694712202-14dd9538aa97", cap: "One video a day" },
    { id: "1600210492486-724fe5c67fb0", cap: "Light, space, calm" },
    { id: "1536376072261-38c75010e6c9", cap: "A loft full of books" },
  ],
  jobs: [
    { id: "1513635269975-59663e0ac1ad", cap: "London is the next chapter", big: true },
    { id: "1449824913935-59a10b8d2000", cap: "Big-city energy" },
    { id: "1502005229762-cf1b2da7c5d6", cap: "A flat with a staircase" },
    { id: "1506905925346-21bda4d32df4", cap: "Whistler, one day" },
    { id: "1520250497591-112f2f40a3f4", cap: "Trips you can afford" },
  ],
};

const FUTURE = {
  content: ["An audience that grows while you sleep", "Ideas turning into videos the same day", "A brand people recognise", "Learning something new every morning"],
  jobs: ["A role in tech you earned without the shortcut", "Your own flat in the city", "Weekends that feel like a reward", "Proof that starting at the bottom works"],
};

const QUOTES = {
  content: [
    ["You don't need to feel ready. You need to press record.", ""],
    ["Consistency beats talent that stays in drafts.", ""],
    ["Be one step ahead, out loud. That is the whole job.", ""],
    ["Nobody remembers the video that flopped. They remember the person who kept showing up.", ""],
    ["Learn it in the morning, teach it by tonight.", ""],
    ["Perfect is a polite word for scared.", ""],
    ["The impediment to action advances action. What stands in the way becomes the way.", "Marcus Aurelius"],
    ["First say to yourself what you would be; and then do what you have to do.", "Epictetus"],
    ["A journey of a thousand miles begins with a single step.", "Lao Tzu"],
    ["Your future audience is waiting for the version of you that posts today.", ""],
    ["Comparison is research, not a verdict.", ""],
    ["Small, daily, public. Repeat until it compounds.", ""],
  ],
  jobs: [
    ["Nobody asks for the degree once you've shipped the thing.", ""],
    ["Starting at the bottom is still starting.", ""],
    ["Every application is a lottery ticket you wrote yourself.", ""],
    ["A no is just a company telling you where not to waste time.", ""],
    ["You've already done harder things than this interview.", ""],
    ["Luck is what happens when preparation meets opportunity.", "Seneca"],
    ["We suffer more often in imagination than in reality.", "Seneca"],
    ["Ambition with receipts beats experience without hunger.", ""],
    ["Send it before you talk yourself out of it.", ""],
    ["The room you want is full of people who once had no experience either.", ""],
  ],
};

const LS = {
  get(k, d) { try { const v = localStorage.getItem("studio-" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("studio-" + k, JSON.stringify(v)); } catch {} },
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => new Date().toISOString().slice(0, 10);
const dayOfYear = () => Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Still up";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function lights() {
  // A swagged string of fairy lights for the top of the page.
  const n = 26, w = 1200, pts = [];
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w;
    const sag = Math.sin((i / n) * Math.PI * 3) * 10 + 22;
    pts.push([x, sag]);
  }
  const d = pts.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
  const bulbs = pts.slice(1, -1).map(([x, y], i) =>
    `<circle class="bulb" style="animation-delay:${(i % 7) * 0.45}s" cx="${x.toFixed(1)}" cy="${(y + 5).toFixed(1)}" r="3.4"/>`).join("");
  return `<svg class="lights" viewBox="0 0 ${w} 44" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/>${bulbs}</svg>`;
}

const LEAF = `<svg class="sprig" viewBox="0 0 120 160" aria-hidden="true"><path d="M60 158 C58 110 62 70 60 8" /><path d="M60 120 C40 112 26 96 22 78 C42 82 56 96 60 120Z"/><path d="M60 98 C80 90 94 74 98 56 C78 60 64 74 60 98Z"/><path d="M60 74 C42 66 32 52 30 36 C48 40 58 54 60 74Z"/><path d="M60 52 C76 44 86 32 88 18 C72 22 62 34 60 52Z"/></svg>`;

let mode = null;
let quoteShift = 0;
let timer = null;

function currentMode() {
  const h = location.hash.replace("#", "");
  if (h.startsWith("jobs")) return "jobs";
  if (h.startsWith("inbox")) return null;
  return "content";
}

function board(m) {
  const pins = LS.get("pins-" + m, []);
  const tiles = [...BOARD[m], ...pins.map((p) => ({ url: p.url, cap: p.cap, mine: true }))];
  return `<div class="board">${tiles.map((t, i) => `
    <figure class="tile${t.big ? " big" : ""}${t.mine ? " mine" : ""}" style="--r:${((i * 37) % 7) - 3}deg">
      <img loading="lazy" src="${esc(t.url || U(t.id, t.big ? 1100 : 600))}" alt="">
      <figcaption>${esc(t.cap || "")}</figcaption>
      ${t.mine ? `<button class="unpin" data-unpin="${i - BOARD[m].length}" aria-label="Remove">×</button>` : ""}
    </figure>`).join("")}
    <button class="tile add" id="pin-add"><span>+</span>Pin your own</button>
  </div>`;
}

function quote(m) {
  const list = QUOTES[m];
  const [q, by] = list[(dayOfYear() + quoteShift) % list.length];
  return `<blockquote class="quote"><p>${esc(q)}</p>${by ? `<cite>${esc(by)}</cite>` : ""}
    <button class="btn ghost btn-sm" id="quote-next">Another</button></blockquote>`;
}

function render() {
  const el = document.getElementById("studio");
  if (!el) return;
  const m = currentMode();
  if (!m) { el.hidden = true; return; }
  el.hidden = false;
  mode = m;
  const collapsed = LS.get("collapsed", false);
  const intent = LS.get("intent", {});
  const why = LS.get("why", "");
  const d = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const sub = m === "content"
    ? "Learn something, make something, put it out there."
    : "Every application is a step towards the flat, the city and the work you want.";

  el.className = "studio " + m + (collapsed ? " collapsed" : "");
  el.innerHTML = `
    ${LEAF}${LEAF.replace('class="sprig"', 'class="sprig r"')}
    <div class="studio-head">
      <div>
        <p class="date">${esc(d)}</p>
        <h1 class="hello">${greeting()}<span class="dot">.</span></h1>
        <p class="sub">${sub}</p>
      </div>
      <button class="btn ghost btn-sm" id="studio-toggle">${collapsed ? "Show vision board" : "Hide vision board"}</button>
    </div>
    ${collapsed ? "" : `
    <div class="studio-grid">
      <div class="studio-main">
        ${board(m)}
        <div class="future"><p class="future-h">When I follow the plan</p>
          <ul>${FUTURE[m].map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>
      </div>
      <div class="studio-side">
        ${quote(m)}
        <div class="nook intent">
          <label for="intent-in">${m === "content" ? "Today I will make" : "Today I will apply to"}</label>
          <input id="intent-in" placeholder="${m === "content" ? "one video about…" : "two roles at…"}" value="${esc(intent[today() + m] || "")}">
          <p class="hand" id="intent-note">${intent[today() + m] ? "Written down. Now go do it." : "Write one thing. Just one."}</p>
        </div>
        <div class="nook focus">
          <div class="ring" id="ring"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle id="ring-p" cx="22" cy="22" r="19"/></svg><span id="ring-t">25:00</span></div>
          <div>
            <p class="nook-h">Deep work</p>
            <div class="btn-row">
              <button class="btn btn-sm" data-focus="25">25 min</button>
              <button class="btn btn-sm" data-focus="50">50 min</button>
              <button class="btn ghost btn-sm" id="focus-stop" hidden>Stop</button>
            </div>
            <p class="small muted" id="focus-count">${LS.get("sessions-" + today(), 0)} sessions today</p>
          </div>
        </div>
        <details class="nook why">
          <summary>When you feel like stopping, read this</summary>
          <textarea id="why-in" placeholder="Why you started. What life looks like when you follow the plan. Write it to yourself.">${esc(why)}</textarea>
        </details>
      </div>
    </div>`}
  `;
  wire(el);
}

function wire(el) {
  el.querySelector("#studio-toggle").onclick = () => { LS.set("collapsed", !LS.get("collapsed", false)); render(); };
  const qn = el.querySelector("#quote-next");
  if (qn) qn.onclick = () => { quoteShift++; el.querySelector(".quote").outerHTML = quote(mode); wire(el); };
  const ii = el.querySelector("#intent-in");
  if (ii) ii.oninput = () => {
    const all = LS.get("intent", {}); all[today() + mode] = ii.value; LS.set("intent", all);
    el.querySelector("#intent-note").textContent = ii.value ? "Written down. Now go do it." : "Write one thing. Just one.";
  };
  const wi = el.querySelector("#why-in");
  if (wi) wi.oninput = () => LS.set("why", wi.value);
  const add = el.querySelector("#pin-add");
  if (add) add.onclick = () => {
    const url = prompt("Paste an image link (right-click an image, Copy image address)");
    if (!url || !/^https?:\/\//.test(url)) return;
    const cap = prompt("Caption (optional)") || "";
    const pins = LS.get("pins-" + mode, []); pins.push({ url, cap }); LS.set("pins-" + mode, pins); render();
  };
  el.querySelectorAll("[data-unpin]").forEach((b) => b.onclick = () => {
    const pins = LS.get("pins-" + mode, []); pins.splice(+b.dataset.unpin, 1); LS.set("pins-" + mode, pins); render();
  });
  el.querySelectorAll("[data-focus]").forEach((b) => b.onclick = () => startFocus(+b.dataset.focus));
  const st = el.querySelector("#focus-stop");
  if (st) st.onclick = stopFocus;
  if (timer) paintFocus();
}

function startFocus(min) {
  timer = { end: Date.now() + min * 6e4, total: min * 6e4 };
  clearInterval(timer.iv);
  timer.iv = setInterval(paintFocus, 1000);
  paintFocus();
}
function stopFocus() { if (timer) clearInterval(timer.iv); timer = null; paintFocus(); }
function paintFocus() {
  const t = document.getElementById("ring-t"), p = document.getElementById("ring-p"), s = document.getElementById("focus-stop");
  if (!t) return;
  if (!timer) { t.textContent = "25:00"; p.style.strokeDashoffset = 0; s.hidden = true; document.title = "Dashboard"; return; }
  const left = Math.max(0, timer.end - Date.now());
  const mm = String(Math.floor(left / 6e4)).padStart(2, "0"), ss = String(Math.floor(left / 1e3) % 60).padStart(2, "0");
  t.textContent = `${mm}:${ss}`;
  p.style.strokeDashoffset = (119.4 * (1 - left / timer.total)).toFixed(1);
  s.hidden = false;
  document.title = `${mm}:${ss} · Deep work`;
  if (!left) {
    clearInterval(timer.iv); timer = null;
    LS.set("sessions-" + today(), LS.get("sessions-" + today(), 0) + 1);
    document.title = "Done. Take a breath.";
    render();
  }
}

function init() {
  const top = document.querySelector("header.top");
  if (top && !top.querySelector(".lights")) top.insertAdjacentHTML("afterbegin", lights());
  render();
  window.addEventListener("hashchange", () => { if (currentMode() !== mode) { quoteShift = 0; render(); } });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
