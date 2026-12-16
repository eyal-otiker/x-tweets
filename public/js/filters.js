// ---------- filters (remembered in this browser) ----------
const FILTERS = "filters";
// time: hours back ("1", "3", "12", "24"), whole days back counting today ("d2", "d3", "d5"),
// days you chose ("days:2026-12-08,2026-12-10"), or "all" for everything still saved.
const DEFAULTS = { q: "", time: "24", tags: [], sort: "mix", favOnly: false, newOnly: false, picked: [] };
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
const TIMES = [["1", "Last 1 hour"], ["3", "Last 3 hours"], ["12", "Last 12 hours"], ["24", "Last 24 hours"],
  ["d2", "Last 2 days"], ["d3", "Last 3 days"], ["d5", "Last 5 days"]];
const PICK = ["pick", "Choose days…"]; // shows a button for each saved day, to turn on any of them
const ALL = ["all", "All saved"];
const isDays = (time) => /^days:\d{4}-\d\d-\d\d(,\d{4}-\d\d-\d\d)*$/.test(time);
const pickedDays = (time) => (isDays(time) ? time.slice(5).split(",") : []);

// Live and Archive used to be two pages with separate filters; the old /archive address shows everything.
if (f.hours) f.time = String(f.hours);
delete f.hours; delete f.day;
localStorage.removeItem("filters-archive");
if (location.pathname === "/archive") { f.time = "all"; history.replaceState(null, "", "/"); }
if (/^\d{4}-\d\d-\d\d$/.test(f.time)) f.time = "days:" + f.time; // one day, as it used to be saved
if (!isDays(f.time) && ![...TIMES, ALL].some(([t]) => t === f.time)) f.time = DEFAULTS.time;

// Ordering and filtering by likes, replies and views were removed: those numbers are updated only
// for the tweets collected in the latest update, so older tweets had old numbers.
delete f.minLikes;
// So were the "More filters" (reposts, replies, photos/videos, people who follow me).
for (const k of ["hideRts", "onlyMedia", "hideReplies", "onlyFollowers"]) delete f[k];
if (!["mix", "new", "old"].includes(f.sort)) f.sort = DEFAULTS.sort;

function inTime(i) {
  if (f.time === "all") return true;
  if (isDays(f.time)) return pickedDays(f.time).includes(i.day);
  if (f.time.startsWith("d")) return i.day >= dayOf(Date.now() - (Number(f.time.slice(1)) - 1) * DAY_MS);
  return i.time >= Date.now() - Number(f.time) * HOUR_MS;
}
// Popular words are counted differently over a few hours than over whole days.
const longTime = () => !/^\d+$/.test(f.time);
function timeName(time) {
  const days = pickedDays(time);
  if (!days.length) return [...TIMES, ALL].find(([t]) => t === time)[1];
  return days.length <= 2 ? days.map(dayName).join(" + ") : `${days.length} days`;
}
const dayOf = (ms) => { const d = new Date(ms); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
const dayName = (day) => new Date(day + "T12:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

function persist() {
  localStorage.setItem(FILTERS, JSON.stringify({ ...f, q: "", newOnly: false }));
  localStorage.setItem("favorites", JSON.stringify([...favorites]));
  localStorage.setItem("hidden", JSON.stringify([...hidden]));
}
