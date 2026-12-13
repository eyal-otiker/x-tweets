// Shared helpers and page state, used by the other scripts.
const $ = (id) => document.getElementById(id);
let store = null, limit = 50;
const HOUR_MS = 60 * 60 * 1000, DAY_MS = 24 * HOUR_MS;
// How many days back the page shows: the server's retentionDays, or this until it answers.
const DEFAULT_KEEP_DAYS = 7;
let keepDays = DEFAULT_KEEP_DAYS;
const shownSince = () => Date.now() - keepDays * DAY_MS;

function toast(msg, ms = 5000) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), ms);
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (d) => new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

let followerSet = new Set();

// Hebrew text uses several kinds of quote marks; treat them as the same.
const norm = (x) => String(x ?? "").toLowerCase().replace(/[״“”]/g, '"').replace(/[׳‘’]/g, "'");

// Hebrew spellings differ in double yod or vav (the same name can be written both ways).
const fold = (x) => norm(x).replace(/יי+/g, "י").replace(/וו+/g, "ו");
