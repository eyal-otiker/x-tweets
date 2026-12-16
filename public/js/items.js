// Every item gets its sources: the author and, for a repost, also the person who reposted it.
// items = all saved tweets and news articles.
let items = [], sources = new Map();
// threadOf: the feed item's tweet id -> every tweet of its thread, oldest first (see joinThreads).
let threadOf = new Map();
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
    return { t, shown, keys: [...keys], tags: shown.tags || [], news: !!t._news, time: Date.parse(shown.created_at), day: dayOf(Date.parse(shown.created_at)), text: fold((shown.note_tweet?.text || shown.text) + " " + u.name + " " + u.username), body: fold(shown.note_tweet?.text || shown.text),
      saved: t._savedAt || 0, words: storyWords(shown._title ? shown._title + " " + shown._summary : shown.note_tweet?.text || shown.text) };
  });
  joinThreads();
  byShown = new Map(items.map((i) => [i.shown.id, i]));
  weighStoryWords(items);
  fresh.clear();
  for (const i of items) if (i.saved > seenUntil) fresh.add(i.t.id);
  // Someone first seen only as a reposter may now have a username: carry the choices over.
  for (const [name, u] of byName) for (const set of [favorites, hidden]) if (set.delete("name:" + name)) set.add(keyOf(u));
  f.picked = f.picked.map((k) => (k.startsWith("name:") && byName.has(k.slice(5)) ? keyOf(byName.get(k.slice(5))) : k));
}

// An account's tweets that continue each other (each replies to the one before, by the same
// account) are one thread, shown together in one card, oldest first, as X shows them.
// The thread is listed once in the feed, at its newest part, which is moved up when the thread
// continues. Its item finds the words of every part in a search, and is new when any part is.
function joinThreads() {
  threadOf = new Map();
  const parentOf = (t) => {
    const p = store.tweets[refOf(t, "replied_to")?.id];
    return p && p !== t && p.author_id === t.author_id ? p : null;
  };
  const rootOf = (t) => { const seen = new Set([t]); for (let p; (p = parentOf(t)) && !seen.has(p); t = p) seen.add(p); return t; };
  const kids = new Map();
  for (const t of Object.values(store.tweets)) {
    const p = parentOf(t);
    if (p) { if (!kids.has(p.id)) kids.set(p.id, []); kids.get(p.id).push(t); }
  }
  const groups = new Map(); // first tweet of a thread -> its items in the feed
  for (const i of items) {
    if (i.news) continue;
    const root = rootOf(i.shown);
    if (root === i.shown && !kids.has(root.id)) continue;
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(i);
  }
  const drop = new Set();
  for (const [root, its] of groups) {
    const all = [], seen = new Set();
    const walk = (t) => { if (seen.has(t)) return; seen.add(t); all.push(t); for (const k of kids.get(t.id) || []) walk(k); };
    walk(root);
    if (all.length < 2) continue;
    // Parts written in the same second: tweet ids grow with time, so they keep the order.
    all.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    its.sort((a, b) => b.time - a.time);
    const lead = its[0];
    const inFeed = new Set(its.map((i) => i.shown));
    lead.text += all.filter((t) => t !== lead.shown).map((t) => " " + fold(t.note_tweet?.text || t.text || "")).join("");
    for (const i of its.slice(1)) {
      drop.add(i);
      lead.saved = Math.max(lead.saved, i.saved);
      lead.tags = [...new Set([...lead.tags, ...i.tags])];
    }
    threadOf.set(lead.t.id, all.map((t) => (t === lead.shown ? lead.t : inFeed.has(t) ? its.find((i) => i.shown === t).t : t)));
  }
  items = items.filter((i) => !drop.has(i));
}
