// Every item gets its sources: the author and, for a repost, also the person who reposted it.
// items = all saved tweets and news articles.
let items = [], sources = new Map();
// "New" = saved after you last looked at this page (on your first visit, after it opened).
const LAST_VISIT = "lastVisit";
let seenUntil = Number(localStorage.getItem(LAST_VISIT)) || Date.now();
const fresh = new Set(); // ids of the new items
// Hiding the page (another tab, minimizing, closing) counts as having looked. Items that arrive
// while it is hidden stay new for the next visit.
document.addEventListener("visibilitychange", () => { if (document.hidden) localStorage.setItem(LAST_VISIT, Date.now()); });
function markSeen() {
  seenUntil = Date.now();
  localStorage.setItem(LAST_VISIT, seenUntil);
  fresh.clear();
}
const keyOf = (u) => (String(u.id).startsWith("news:") ? u.id : "@" + u.username.toLowerCase());
function buildItems() {
  sources = new Map();
  const byName = new Map();
  for (const u of Object.values(store.users)) if (u.username) byName.set(u.name.trim(), u);
  const add = (u, news) => { const key = u.username ? keyOf(u) : "name:" + u.name; if (!sources.has(key)) sources.set(key, { key, user: u, news }); return key; };
  // Only what was written in the last keepDays days. Something older can still be saved, when it
  // was reposted or published in the news later, but it is not shown.
  const since = shownSince();
  items = Object.values(store.tweets).filter((t) => t._home && Date.parse(shownOf(t).created_at) >= since).map((t) => {
    const shown = shownOf(t), u = user(shown.author_id);
    const keys = new Set([add(u, !!t._news)]);
    if (shown !== t) keys.add(add(user(t.author_id), false));
    const by = (shown._repostedBy || "").trim();
    if (by) keys.add(add(byName.get(by) || { name: by }, false));
    return { t, shown, keys: [...keys], tags: shown.tags || [], news: !!t._news, time: Date.parse(shown.created_at), day: dayOf(Date.parse(shown.created_at)), text: fold((shown.note_tweet?.text || shown.text) + " " + u.name + " " + u.username),
      saved: t._savedAt || 0, words: storyWords(shown._title ? shown._title + " " + shown._summary : shown.note_tweet?.text || shown.text) };
  });
  byShown = new Map(items.map((i) => [i.shown.id, i]));
  weighStoryWords(items);
  fresh.clear();
  for (const i of items) if (i.saved > seenUntil) fresh.add(i.t.id);
  // Someone first seen only as a reposter may now have a username: carry the choices over.
  for (const [name, u] of byName) for (const set of [favorites, hidden]) if (set.delete("name:" + name)) set.add(keyOf(u));
  f.picked = f.picked.map((k) => (k.startsWith("name:") && byName.has(k.slice(5)) ? keyOf(byName.get(k.slice(5))) : k));
}
