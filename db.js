// MongoDB storage for tweets. TTL indexes make MongoDB itself delete each tweet
// a set number of days after it was first saved, even when the website is not running.
const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");

const META = ["me", "followerIds", "lastSync", "newestId", "followersSyncedAt"];

function openDb({ url = "mongodb://127.0.0.1:27017", name = "x_tweets", retentionDays = 7 } = {}) {
  if (!(retentionDays > 0)) throw new Error("retentionDays must be a number above 0");
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5000, ignoreUndefined: true });
  const db = client.db(name);
  const expireAfterSeconds = Math.round(retentionDays * 24 * 60 * 60);

  // Creates the TTL indexes, or updates them if retentionDays was changed.
  // A tag that Claude added is deleted when no tweet has been given it for that long.
  async function init() {
    for (const [coll, field] of [["tweets", "savedAt"], ["news", "savedAt"], ["tags", "usedAt"], ["users", "seenAt"], ["media", "seenAt"]]) {
      const c = db.collection(coll);
      const indexes = await c.indexes().catch((e) => { if (e.codeName === "NamespaceNotFound") return []; throw e; });
      const ttl = indexes.find((i) => i.name === `${field}_1`);
      if (!ttl) await c.createIndex({ [field]: 1 }, { expireAfterSeconds });
      else if (ttl.expireAfterSeconds !== expireAfterSeconds)
        await db.command({ collMod: coll, index: { name: ttl.name, expireAfterSeconds } });
    }
  }

  const meta = async () => ({ me: null, followerIds: [], lastSync: null, newestId: null, ...(await db.collection("meta").findOne({ _id: "state" }, { projection: { _id: 0 } })) });

  async function load() {
    const store = { ...(await meta()), tweets: {}, users: {}, media: {} };
    for await (const { _id, savedAt, ...t } of db.collection("tweets").find()) store.tweets[_id] = { ...t, _savedAt: savedAt.getTime() };
    for (const coll of ["users", "media"])
      for await (const { _id, seenAt, ...d } of db.collection(coll).find()) store[coll][_id] = d;
    return store;
  }

  async function save(store) {
    const now = new Date();
    const put = (coll, docs) => docs.length && db.collection(coll).bulkWrite(
      docs.map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })), { ordered: false });

    // Accounts and media still in use are refreshed, so they always outlive their tweets.
    const tweets = Object.values(store.tweets);
    const users = new Set([...tweets.map((t) => t.author_id), ...store.followerIds]);
    const media = new Set(tweets.flatMap((t) => t.attachments?.media_keys || []));
    await put("users", [...users].filter((id) => store.users[id]).map((id) => ({ ...store.users[id], _id: id, seenAt: now })));
    await put("media", [...media].filter((id) => store.media[id]).map((id) => ({ ...store.media[id], _id: id, seenAt: now })));
    // savedAt is kept from the first save, so seeing a tweet again does not extend its week.
    await put("tweets", tweets.map(({ _savedAt, ...t }) => ({ ...t, _id: t.id, savedAt: _savedAt ? new Date(_savedAt) : now })));
    await db.collection("meta").replaceOne({ _id: "state" }, Object.fromEntries(META.map((k) => [k, store[k]])), { upsert: true });
  }

  return { init, meta, load, save, retentionDays, raw: db, close: () => client.close() };
}

function openAppDb() {
  const file = path.join(__dirname, "config.json");
  const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  return openDb({ url: config.mongoUrl, name: config.mongoDatabase, retentionDays: Number(config.retentionDays ?? 7) });
}

module.exports = { openDb, openAppDb };
