// Every item gets its sources: the author and, for a repost, also the person who reposted it.
// everything = all saved items; items = the ones that belong on this page.
let everything = [], items = [], sources = new Map();
let known = null; // ids already here when the page opened
const fresh = new Set(); // ids that arrived since
const keyOf = (u) => (String(u.id).startsWith("news:") ? u.id : "@" + u.username.toLowerCase());
function buildItems() {
  sources = new Map();
  const byName = new Map();
  for (const u of Object.values(store.users)) if (u.username) byName.set(u.name.trim(), u);
  const add = (u, news) => { const key = u.username ? keyOf(u) : "name:" + u.name; if (!sources.has(key)) sources.set(key, { key, user: u, news }); return key; };
  everything = Object.values(store.tweets).filter((t) => t._home).map((t) => {
    const shown = shownOf(t), u = user(shown.author_id);
    const keys = new Set([add(u, !!t._news)]);
    if (shown !== t) keys.add(add(user(t.author_id), false));
    const by = (shown._repostedBy || "").trim();
    if (by) keys.add(add(byName.get(by) || { name: by }, false));
    const m = shown.public_metrics || {};
    return { t, shown, keys: [...keys], tags: shown.tags || [], news: !!t._news, time: Date.parse(shown.created_at), day: dayOf(Date.parse(shown.created_at)), text: fold((shown.note_tweet?.text || shown.text) + " " + u.name + " " + u.username),
      likes: m.like_count || 0, replies: m.reply_count || 0, views: m.impression_count || 0 };
  });
  byShown = new Map(everything.map((i) => [i.shown.id, i]));
  if (known) for (const { t } of everything) if (!known.has(t.id)) { known.add(t.id); fresh.add(t.id); }
  // Someone first seen only as a reposter may now have a username: carry the choices over.
  for (const [name, u] of byName) for (const set of [favorites, hidden]) if (set.delete("name:" + name)) set.add(keyOf(u));
  f.picked = f.picked.map((k) => (k.startsWith("name:") && byName.has(k.slice(5)) ? keyOf(byName.get(k.slice(5))) : k));
}
