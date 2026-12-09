// Shared helpers and page state, used by the other scripts.
const $ = (id) => document.getElementById(id);
let store = null, limit = 50;

// Two pages share these files: Live has the last 24 hours, Archive has everything older that is still saved.
const ARCHIVE = location.pathname === "/archive";
const LIVE_MS = 24 * 3600e3;
document.title = (ARCHIVE ? "Archive" : "Live") + " · My X Feed";
$(ARCHIVE ? "navArchive" : "navLive").setAttribute("aria-current", "page");
if (ARCHIVE) $("timeLabel").textContent = "Day";

function toast(msg, ms = 5000) {
  const t = $("toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.style.display = "none"), ms);
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : n || 0);
const fmtDate = (d) => new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

let followerSet = new Set();

// Hebrew text uses several kinds of quote marks; treat them as the same.
const norm = (x) => String(x ?? "").toLowerCase().replace(/[״“”]/g, '"').replace(/[׳‘’]/g, "'");

// Hebrew spellings differ in double yod or vav (the same name can be written both ways).
const fold = (x) => norm(x).replace(/יי+/g, "י").replace(/וו+/g, "ו");
