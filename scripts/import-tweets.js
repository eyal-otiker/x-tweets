// Adds tweets collected from the browser to MongoDB (no X API needed).
// Usage: pipe the tweets in, one per line: node scripts/import-tweets.js < tweets
// Each line: [id, handle, name, createdAt, repostedBy, text, replies, reposts, likes, views, media, quote, replyTo]
// media: 0 = none, 1 = a photo or video without a picture address, or the address of its picture
// on pbs.twimg.com (ending in "#v" for a video).
// quote (may be left out): 0, or the tweet this one quotes, as [id, handle, name, createdAt, text, media].
// Its id is empty when the page did not show it; it is then saved under the quoting tweet's id
// with "q" after it, and its picture opens the quoting tweet on X.
// replyTo (may be left out): 0, or the id of the tweet this one replies to.
const PICTURE = /^https:\/\/pbs\.twimg\.com\/[\w/.-]+(#v)?$/;
const fs = require("fs");
const { openAppDb } = require("../src/db");

const db = openAppDb();

const validQuote = (q) => !q || (Array.isArray(q) && q.length === 6 && /^\d*$/.test(q[0]) && /^\w{1,15}$/.test(q[1]));

const mediaFields = (media) => {
  const picture = PICTURE.test(media) ? media : null;
  return { _hasMedia: !!media, _picture: picture?.replace(/#v$/, "") || undefined, _video: picture?.endsWith("#v") || undefined };
};

async function main() {
  await db.init();
  const store = await db.load();

  const rows = fs.readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean).map((line, i) => {
    const r = JSON.parse(line);
    if (![11, 12, 13].includes(r.length) || !/^\d+$/.test(r[0]) || !/^\w{1,15}$/.test(r[1]) || isNaN(new Date(r[3])) || !validQuote(r[11]) || !/^\d*$/.test(r[12] || "")) {
      throw new Error(`Line ${i + 1} is not a valid tweet`);
    }
    return r;
  });

  const idByHandle = new Map(Object.values(store.users).map((u) => [u.username.toLowerCase(), u.id]));
  // The account with this handle, added if it is not saved yet.
  const authorOf = (handle, name) => {
    const authorId = idByHandle.get(handle.toLowerCase()) || `web:${handle.toLowerCase()}`;
    idByHandle.set(handle.toLowerCase(), authorId);
    store.users[authorId] = { ...store.users[authorId], id: authorId, name, username: handle };
    return authorId;
  };

  // A quoted tweet is saved as a tweet of its own but without _home, so the feed does not list
  // it by itself; the page shows it inside the tweet that quotes it. Returns its id.
  const saveQuote = (quotingId, [qid, handle, name, createdAt, text, media]) => {
    const id = qid || `${quotingId}q`;
    const old = store.tweets[id];
    if (old && !old._web) return id; // keep the fuller copy from the X API
    store.tweets[id] = {
      ...old, id, author_id: authorOf(handle, name), text: old?.text?.length > text.length ? old.text : text,
      created_at: isNaN(new Date(createdAt)) ? old?.created_at : createdAt,
      _web: true, ...mediaFields(media), _xId: qid ? undefined : quotingId,
    };
    return id;
  };

  let added = 0;
  for (const [id, handle, name, createdAt, repostedBy, text, replies, reposts, likes, views, media, quote, replyTo] of rows) {
    const old = store.tweets[id];
    if (old && !old._web) { old._home = true; continue; } // keep the fuller copy from the X API
    if (!old) added++;
    const authorId = authorOf(handle, name);
    // Links to the quoted tweet and to the tweet replied to; a link this update did not see is kept.
    const refs = new Map((old?.referenced_tweets || []).map((r) => [r.type, r.id]));
    if (quote) refs.set("quoted", saveQuote(id, quote));
    if (replyTo) refs.set("replied_to", replyTo);
    // A shorter text that starts the same was cut (with or without "…"); keep the whole text if an
    // earlier update got it.
    const fuller = old?.text?.length > text.length && old.text.startsWith(text.replace(/…$/, ""));
    store.tweets[id] = {
      _savedAt: old?._savedAt, _tags: old?._tags, _words: old?._words, _parentChecked: old?._parentChecked, id, author_id: authorId, created_at: createdAt, text: fuller ? old.text : text,
      public_metrics: { reply_count: replies, retweet_count: reposts, like_count: likes, impression_count: views },
      _home: true, _web: true, _repostedBy: repostedBy || undefined, ...mediaFields(media),
      referenced_tweets: refs.size ? [...refs].map(([type, id]) => ({ type, id })) : undefined, _refsChecked: old?._refsChecked,
    };
  }
  store.lastSync = new Date().toISOString();
  await db.save(store);
  console.log(`${rows.length} read, ${added} new, ${await db.raw.collection("tweets").countDocuments({ _home: true })} saved in total`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
