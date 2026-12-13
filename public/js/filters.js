// ---------- filters (remembered in this browser) ----------
const FILTERS = "filters";
// time: hours back ("1", "3", "12", "24"), one day ("2026-12-08"), or "all" for everything still saved.
const DEFAULTS = { q: "", time: "24", tags: [], sort: "mix", hideRts: false, onlyMedia: false, hideReplies: false, onlyFollowers: false, favOnly: false, newOnly: false, picked: [] };
const saved = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let f = { ...DEFAULTS, ...saved(FILTERS, {}), q: "", find: "", newOnly: false };
// Tags you added yourself are no longer supported: forget them, also as chosen filters.
const oldTopics = saved("myTopics", []).map((w) => "w:" + w);
f.tags = f.tags.filter((x) => !oldTopics.includes(x));
localStorage.removeItem("myTopics");
if (f.topics) { f.tags = [...f.tags, ...f.topics.map((w) => "w:" + w)]; delete f.topics; } // from the older, separate list
let favorites = new Set(saved("favorites", []));
let allTags = false;
let hidden = new Set(saved("hidden", []));
const TIMES = [["1", "Last 1 hour"], ["3", "Last 3 hours"], ["12", "Last 12 hours"], ["24", "Last 24 hours"]];
const ALL = ["all", "All saved"];
const isDay = (time) => /^\d{4}-\d\d-\d\d$/.test(time);

// Live and Archive used to be two pages with separate filters; the old /archive address shows everything.
if (f.hours) f.time = String(f.hours);
delete f.hours; delete f.day;
localStorage.removeItem("filters-archive");
if (location.pathname === "/archive") { f.time = "all"; history.replaceState(null, "", "/"); }
if (!isDay(f.time) && ![...TIMES, ALL].some(([t]) => t === f.time)) f.time = DEFAULTS.time;

// Ordering and filtering by likes, replies and views were removed: those numbers are updated only
// for the tweets collected in the latest update, so older tweets had old numbers.
delete f.minLikes;
if (!["mix", "new", "old"].includes(f.sort)) f.sort = DEFAULTS.sort;

function inTime(i) {
  if (f.time === "all") return true;
  if (isDay(f.time)) return i.day === f.time;
  return i.time >= Date.now() - Number(f.time) * 3600e3;
}
// Popular words are counted differently over a short time than over whole days.
const longTime = () => f.time === "all" || isDay(f.time);
const timeName = (time) => (isDay(time) ? dayName(time) : [...TIMES, ALL].find(([t]) => t === time)[1]);
const dayOf = (ms) => { const d = new Date(ms); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
const dayName = (day) => new Date(day + "T12:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const CHECKS = { hideRts: "No reposts", onlyMedia: "With photos/videos", hideReplies: "No replies", onlyFollowers: "Follows me" };

function persist() {
  localStorage.setItem(FILTERS, JSON.stringify({ ...f, q: "", newOnly: false }));
  localStorage.setItem("favorites", JSON.stringify([...favorites]));
  localStorage.setItem("hidden", JSON.stringify([...hidden]));
}
