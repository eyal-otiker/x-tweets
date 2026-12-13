// Adds tweets collected from the browser to MongoDB (no X API needed).
// Usage: pipe the tweets in, one per line: node scripts/import-tweets.js < tweets
// Each line: [id, handle, name, createdAt, repostedBy, text, replies, reposts, likes, views, media]
// media: 0 = none, 1 = a photo or video without a picture address, or the address of its picture
// on pbs.twimg.com (ending in "#v" for a video).
const PICTURE = /^https:\/\/pbs\.twimg\.com\/[\w/.-]+(#v)?$/;
const fs = require("fs");
const { openAppDb } = require("../src/db");

const db = openAppDb();

async function main() {
  await db.init();
  const store = await db.load();

  const rows = fs.readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean).map((line, i) => {
    const r = JSON.parse(line);
    if (r.length !== 11 || !/^\d+$/.test(r[0]) || !/^\w{1,15}$/.test(r[1]) || isNaN(new Date(r[3]))) {
      throw new Error(`Line ${i + 1} is not a valid tweet`);
    }
    return r;
  });

  const idByHandle = new Map(Object.values(store.users).map((u) => [u.username.toLowerCase(), u.id]));
  let added = 0;
  for (const [id, handle, name, createdAt, repostedBy, text, replies, reposts, likes, views, media] of rows) {
    const picture = PICTURE.test(media) ? media : null;
    const old = store.tweets[id];
    if (old && !old._web) { old._home = true; continue; } // keep the fuller copy from the X API
    if (!old) added++;
    const authorId = idByHandle.get(handle.toLowerCase()) || `web:${handle.toLowerCase()}`;
    idByHandle.set(handle.toLowerCase(), authorId);
    store.users[authorId] = { ...store.users[authorId], id: authorId, name, username: handle };
    // A text ending in "…" was cut; keep the whole text if an earlier update got it.
    const fuller = text.endsWith("…") && old?.text?.length > text.length && old.text.startsWith(text.slice(0, -1));
    store.tweets[id] = {
      _savedAt: old?._savedAt, _tags: old?._tags, id, author_id: authorId, created_at: createdAt, text: fuller ? old.text : text,
      public_metrics: { reply_count: replies, retweet_count: reposts, like_count: likes, impression_count: views },
      _home: true, _web: true, _hasMedia: !!media, _repostedBy: repostedBy || undefined,
      _picture: picture?.replace(/#v$/, "") || undefined, _video: picture?.endsWith("#v") || undefined,
    };
  }
  store.lastSync = new Date().toISOString();
  await db.save(store);
  console.log(`${rows.length} read, ${added} new, ${await db.raw.collection("tweets").countDocuments({ _home: true })} saved in total`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
