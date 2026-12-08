// Downloads your home timeline and followers list with the paid X API, and saves them in MongoDB.
const { clientId, maxPagesPerSync, autoSyncMinutes } = require("../config");
const { isSignedIn, xGet } = require("./api");

const FOLLOWERS_EVERY_MS = 24 * 60 * 60 * 1000; // X bills per follower too, so refresh daily

const TIMELINE_PARAMS = {
  max_results: 100,
  "tweet.fields": "created_at,public_metrics,entities,attachments,referenced_tweets,author_id,conversation_id,lang",
  expansions: "author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id",
  "user.fields": "name,username,profile_image_url,verified,description",
  "media.fields": "url,preview_image_url,type,width,height,alt_text",
};

// Adds one page of the timeline to the store. Returns how many tweets were new.
function addPage(store, body) {
  for (const u of body.includes?.users || []) store.users[u.id] = u;
  for (const m of body.includes?.media || []) store.media[m.media_key] = m;
  for (const t of body.includes?.tweets || []) if (!store.tweets[t.id]) store.tweets[t.id] = { ...t, _ref: true };

  let added = 0;
  for (const t of body.data || []) {
    const old = store.tweets[t.id];
    if (!old || old._ref) added++;
    store.tweets[t.id] = { ...t, _home: true, _savedAt: old?._savedAt, _tags: old?._tags };
  }
  return added;
}

// Tweets from accounts you follow, newest first. After a rate limit, the pages already read are kept.
async function updateTimeline(store, notes) {
  let added = 0, next;
  try {
    for (let page = 0; page < maxPagesPerSync; page++) {
      const body = await xGet(`/users/${store.me.id}/timelines/reverse_chronological`,
        { ...TIMELINE_PARAMS, pagination_token: next, since_id: store.newestId || undefined });
      added += addPage(store, body);
      next = body.meta?.next_token;
      if (!next) break;
    }
  } catch (e) {
    if (!e.rateLimited) throw e;
    notes.push(e.message);
  }
  return added;
}

// For the "only people who follow me" filter, at most once a day.
async function updateFollowers(store, notes) {
  if (Date.now() - new Date(store.followersSyncedAt || 0) < FOLLOWERS_EVERY_MS) return;
  try {
    const ids = [];
    let next;
    do {
      const body = await xGet(`/users/${store.me.id}/followers`,
        { max_results: 1000, pagination_token: next, "user.fields": "name,username,profile_image_url,verified" });
      for (const u of body.data || []) {
        ids.push(u.id);
        store.users[u.id] = { ...store.users[u.id], ...u };
      }
      next = body.meta?.next_token;
    } while (next);
    store.followerIds = ids;
    store.followersSyncedAt = new Date().toISOString();
  } catch (e) {
    notes.push(`Followers list not updated: ${e.message}`);
  }
}

async function runSync(db) {
  const store = await db.load();
  const notes = []; // problems that did not stop the update
  if (!store.me) store.me = (await xGet("/users/me", { "user.fields": "name,username,profile_image_url" })).data;

  const added = await updateTimeline(store, notes);
  const homeIds = Object.keys(store.tweets).filter((id) => store.tweets[id]._home);
  store.newestId = homeIds.sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1))[0] || store.newestId;
  await updateFollowers(store, notes);

  store.lastSync = new Date().toISOString();
  await db.save(store);
  return { added, total: homeIds.length, followers: store.followerIds.length, notes };
}

function createSync(db) {
  let running = null, lastAttempt = 0, lastError = null;

  // Only one sync runs at a time; a second caller shares the running one.
  function sync() {
    if (!running) {
      lastAttempt = Date.now();
      running = runSync(db)
        .then((r) => { lastError = null; return r; }, (e) => { lastError = e.message; throw e; })
        .finally(() => { running = null; });
    }
    return running;
  }

  async function syncIfDue() {
    try {
      if (running || !clientId || !isSignedIn()) return;
      const last = Math.max(lastAttempt, new Date((await db.meta()).lastSync || 0).getTime());
      if (Date.now() - last < autoSyncMinutes * 60 * 1000) return;
      const r = await sync();
      console.log(`[${new Date().toLocaleString()}] Automatic update: ${r.added} new tweets`);
    } catch (e) {
      console.error(`[${new Date().toLocaleString()}] Automatic update failed: ${e.message}`);
    }
  }

  // Checked every minute, so an overdue update also runs after a restart or sleep.
  function startAutoSync() {
    if (!(autoSyncMinutes > 0)) return;
    setInterval(syncIfDue, 60 * 1000);
    syncIfDue();
  }

  return { sync, startAutoSync, lastError: () => lastError };
}

module.exports = { createSync };
