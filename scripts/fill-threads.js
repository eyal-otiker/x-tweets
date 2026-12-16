// Run after import-tweets.js. For each new tweet, X's public embed data (the data X's embedded
// tweets are drawn from) tells which tweet it quotes and which it replies to. This saves:
//   - the link to the quoted tweet, and the quoted tweet itself;
//   - the link to the tweet replied to;
//   - when an account continues its own thread, the earlier parts of the thread that were not
//     collected, so the page can show the whole thread together, as X does.
// Usage: node scripts/fill-threads.js
// One request at a time, with a pause between them; it stops if X refuses.
const { openAppDb } = require("../src/db");

const db = openAppDb();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAUSE = 700;
const MAX_THREAD = 25; // earlier parts fetched for one tweet at most

// X's embed data is read with a token computed from the tweet id, as X's own embed script does.
const tokenOf = (id) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
async function embedData(id) {
  const r = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${tokenOf(id)}&lang=en`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`X answered ${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

// Text as the page shows it: links written out whole, links to the tweet's own media removed.
function cleanText(t) {
  let text = t.text || "";
  for (const u of t.entities?.urls || []) text = text.split(u.url).join(u.expanded_url);
  return text.replace(/\s*https:\/\/t\.co\/\w+/g, "").replace(/\s+/g, " ").trim();
}
const pictureOf = (t) => {
  const m = t.mediaDetails?.[0];
  if (!m) return { _hasMedia: false, _picture: undefined, _video: undefined };
  return { _hasMedia: true, _picture: m.media_url_https, _video: m.type !== "photo" || undefined };
};
const isoOf = (date) => new Date(date).toISOString().slice(0, 19) + "Z";
const setRef = (t, type, id) => { t.referenced_tweets = [...(t.referenced_tweets || []).filter((r) => r.type !== type), { type, id }]; };
const replyOf = (t) => t.referenced_tweets?.find((r) => r.type === "replied_to")?.id;

async function main() {
  await db.init();
  const store = await db.load();
  const idByHandle = new Map(Object.values(store.users).map((u) => [u.username.toLowerCase(), u.id]));
  const authorOf = (user) => {
    const id = idByHandle.get(user.screen_name.toLowerCase()) || `web:${user.screen_name.toLowerCase()}`;
    idByHandle.set(user.screen_name.toLowerCase(), id);
    store.users[id] = { ...store.users[id], id, name: user.name, username: user.screen_name };
    return id;
  };

  // A tweet from the embed data, saved when it is not saved yet (not shown in the feed by itself).
  // Returns the saved tweet.
  const saveFromEmbed = (d) => {
    const old = store.tweets[d.id_str];
    if (old && !old._web) return old; // keep the fuller copy from the X API
    const t = store.tweets[d.id_str] = {
      ...old, id: d.id_str, author_id: authorOf(d.user), created_at: isoOf(d.created_at),
      text: old?.text?.length > cleanText(d).length ? old.text : cleanText(d), _web: true, ...(old ? {} : pictureOf(d)),
    };
    if (d.in_reply_to_status_id_str) setRef(t, "replied_to", d.in_reply_to_status_id_str);
    if (d.quoted_tweet?.id_str && d.quoted_tweet.user) setRef(t, "quoted", saveFromEmbed(d.quoted_tweet).id);
    return t;
  };

  // New tweets, and tweets that reply to a tweet that is not saved (an earlier part of a thread,
  // or the other account's tweet being answered, may be missing).
  // Also tweets long enough to have been cut by X's timeline whose length was not checked yet.
  const todo = Object.values(store.tweets).filter((t) => t._home && t._web &&
    (!t._refsChecked || (replyOf(t) && !store.tweets[replyOf(t)] && !t._parentChecked) ||
     (!t._lengthChecked && (t.text || "").length > 200)));
  console.log(`${todo.length} tweets to check`);
  let quotes = 0, replies = 0, parents = 0, filled = 0, cutFound = 0, checked = 0, stopped = false;

  const check = async (id) => {
    try { return await embedData(id); }
    catch (e) { console.log(`Stopped: ${e.message}`); stopped = true; return null; }
    finally { await sleep(PAUSE); }
  };

  for (const t of todo) {
    const data = await check(t.id);
    if (stopped) break;
    checked++;
    if (data) {
      // A long post (note_tweet) is previewed by X only up to about 280 characters. When the preview
      // reached that limit and the saved text is no longer than it, the saved text was cut: the page
      // then links to the whole tweet on X. (Some short posts are note_tweets too; their preview
      // ends sooner, and is the whole text.) Earlier updates also cut texts at 2000 characters.
      const len = (t.text || "").replace(/…$/, "").length;
      const [from, to] = data.display_text_range || [0, (data.text || "").length];
      const preview = cleanText({ ...data, text: (data.text || "").slice(from, to) }).length;
      const cut = !!data.note_tweet && ((to >= 270 && len <= preview + 5) || len === 2000);
      if (cut && !t._cut) cutFound++;
      t._cut = cut || undefined;
      if (data.quoted_tweet?.id_str && data.quoted_tweet.user) {
        setRef(t, "quoted", saveFromEmbed(data.quoted_tweet).id);
        quotes++;
        // A picture saved with the tweet was the quoted tweet's when the tweet has none itself.
        if (!data.mediaDetails?.length) Object.assign(t, pictureOf(data));
      }
      if (data.in_reply_to_status_id_str) { setRef(t, "replied_to", data.in_reply_to_status_id_str); replies++; }
      // A reply to another account: the tweet it answers, so the page can show it above the reply.
      const own = data.in_reply_to_screen_name?.toLowerCase() === data.user?.screen_name?.toLowerCase();
      if (!own && data.parent?.id_str && data.parent.user) { if (!store.tweets[data.parent.id_str]) parents++; saveFromEmbed(data.parent); }
      // Earlier parts of the author's own thread: the embed data has the parent tweet; for the
      // ones before it, each parent is asked for in turn.
      let parent = own ? data.parent : null;
      for (let n = 0; parent?.id_str && n < MAX_THREAD; n++) {
        const known = store.tweets[parent.id_str];
        if (known && (!replyOf(known) || store.tweets[replyOf(known)])) break;
        if (!known) filled++;
        saveFromEmbed(parent);
        if (!parent.in_reply_to_status_id_str || parent.in_reply_to_screen_name?.toLowerCase() !== parent.user?.screen_name?.toLowerCase()) break;
        if (store.tweets[parent.in_reply_to_status_id_str]) break;
        const up = await check(parent.in_reply_to_status_id_str);
        if (stopped || !up) break;
        parent = up;
      }
    }
    t._refsChecked = true;
    t._parentChecked = true;
    t._lengthChecked = true;
    if (checked % 50 === 0) { await db.save(store); console.log(`${checked} checked, ${quotes} quotes, ${replies} replies, ${parents} replied-to tweets added, ${filled} thread parts added`); }
    if (stopped) break;
  }
  await db.save(store);
  console.log(`${checked} checked: ${quotes} quote tweets, ${replies} replies, ${parents} replied-to tweets added, ${filled} earlier thread parts added, ${cutFound} cut long tweets found`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
