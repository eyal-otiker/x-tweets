// ---------- filters (remembered in this browser) ----------
const FILTERS = ARCHIVE ? "filters-archive" : "filters";
const DEFAULTS = { q: "", hours: 0, day: "", tags: [], minLikes: 0, sort: "mix", hideRts: false, onlyMedia: false, hideReplies: false, onlyFollowers: false, favOnly: false, picked: [] };
const saved = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
// Tags you added yourself are no longer supported: forget them, also as chosen filters on both pages.
const oldTopics = saved("myTopics", []).map((w) => "w:" + w);
if (oldTopics.length) {
  for (const key of ["filters", "filters-archive"]) {
    const s = saved(key, null);
    if (s?.tags) localStorage.setItem(key, JSON.stringify({ ...s, tags: s.tags.filter((x) => !oldTopics.includes(x)) }));
  }
}
localStorage.removeItem("myTopics");
let f = { ...DEFAULTS, ...saved(FILTERS, {}), q: "", find: "" };
if (f.topics) { f.tags = [...f.tags, ...f.topics.map((w) => "w:" + w)]; delete f.topics; } // from the older, separate list
let favorites = new Set(saved("favorites", []));
let allTags = false;
let hidden = new Set(saved("hidden", []));
const TIMES = [[0, "24 hours"], [12, "12 hours"], [3, "3 hours"], [1, "1 hour"]];
if (ARCHIVE || !TIMES.some(([h]) => h === f.hours)) f.hours = 0;
const dayOf = (ms) => { const d = new Date(ms); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); };
const dayName = (day) => new Date(day + "T12:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const CHECKS = { hideRts: "No reposts", onlyMedia: "With photos/videos", hideReplies: "No replies", onlyFollowers: "Follows me" };

function persist() {
  localStorage.setItem(FILTERS, JSON.stringify({ ...f, q: "" }));
  localStorage.setItem("favorites", JSON.stringify([...favorites]));
  localStorage.setItem("hidden", JSON.stringify([...hidden]));
}
