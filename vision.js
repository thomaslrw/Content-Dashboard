// A photo strip and a daily quote above the Content and Jobs pages. Self-contained; it only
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

let mode = null;
let quoteShift = 0;

function currentMode() {
  const h = location.hash.replace("#", "");
  if (h.startsWith("jobs")) return "jobs";
  if (h.startsWith("inbox")) return null;
  return "content";
}

function quote(m) {
  const list = QUOTES[m];
  const [q, by] = list[(dayOfYear() + quoteShift) % list.length];
  return `<blockquote class="quote"><p>${esc(q)}</p>${by ? `<cite>${esc(by)}</cite>` : ""}
    <button class="quote-next" id="quote-next" aria-label="Another quote">↻</button></blockquote>`;
}

function render() {
  const el = document.getElementById("studio");
  if (!el) return;
  const m = currentMode();
  if (!m) { el.hidden = true; return; }
  el.hidden = false;
  mode = m;
  el.className = "studio " + m;
  el.innerHTML = `${strip(m)}${quote(m)}`;
  const qn = el.querySelector("#quote-next");
  if (qn) qn.onclick = () => { quoteShift++; render(); };
}

function strip(m) {
  return `<div class="strip">${BOARD[m].map((t, i) => `
    <figure class="tile" style="--r:${((i * 37) % 5) - 2}deg"><img loading="lazy" src="${U(t.id, 600)}" alt=""></figure>`).join("")}</div>`;
}

function init() {
  render();
  window.addEventListener("hashchange", () => { if (currentMode() !== mode) { quoteShift = 0; render(); } });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
