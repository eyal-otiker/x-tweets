// X Feed Viewer — Node server (Node 20+).
// Signs you in to X with OAuth 2.0 (PKCE), downloads your home timeline and
// your followers list, stores them in MongoDB, and serves the web page.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { openAppDb } = require("./db");
const { createNews } = require("./news");
const { launchClaude } = require("./launch-claude");
const { loadTags } = require("./tags");

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const TOKENS_FILE = path.join(DATA_DIR, "tokens.json");
const CONFIG_FILE = path.join(ROOT, "config.json");

const config = fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) : {};
const PORT = Number(process.env.PORT || config.port || 3000);
const CLIENT_ID = process.env.X_CLIENT_ID || config.clientId;
const CLIENT_SECRET = process.env.X_CLIENT_SECRET || config.clientSecret || "";
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const MAX_PAGES = Number(config.maxPagesPerSync || 1); // 100 tweets per page; X bills per tweet
const AUTO_SYNC_MINUTES = Number(config.autoSyncMinutes ?? 60); // 0 turns automatic updates off
const FOLLOWERS_EVERY_MS = 24 * 60 * 60 * 1000; // X bills per follower too, so refresh daily

const API = "https://api.x.com/2";
const SCOPES = "tweet.read users.read follows.read offline.access";

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- storage ----------
const readJson = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : fallback);
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
const db = openAppDb();
const getNews = createNews(db, Math.max(5, Number(config.newsMinutes) || 15));

// ---------- OAuth ----------
const pending = new Map(); // state -> code_verifier
const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function tokenRequest(params) {
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (CLIENT_SECRET) {
    headers.Authorization = "Basic " + Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
  } else {
    params.client_id = CLIENT_ID;
  }
  const res = await fetch(`${API}/oauth2/token`, { method: "POST", headers, body: new URLSearchParams(params) });
  const body = await res.json();
  if (!res.ok) throw new Error(`Token error ${res.status}: ${JSON.stringify(body)}`);
  const tokens = { ...body, expires_at: Date.now() + (body.expires_in - 60) * 1000 };
  writeJson(TOKENS_FILE, tokens);
  return tokens;
}

async function accessToken() {
  let t = readJson(TOKENS_FILE, null);
  if (!t) throw Object.assign(new Error("Not signed in"), { status: 401 });
  if (Date.now() > t.expires_at) {
    if (!t.refresh_token) throw Object.assign(new Error("Session expired, sign in again"), { status: 401 });
    t = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  }
  return t.access_token;
}

async function xGet(pathname, params = {}) {
  const url = new URL(API + pathname);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reset = res.headers.get("x-rate-limit-reset");
    const msg =
      res.status === 429
        ? `X rate limit reached. Try again after ${reset ? new Date(reset * 1000).toLocaleTimeString() : "a few minutes"}.`
        : `X API ${res.status}: ${body.detail || body.title || JSON.stringify(body)}`;
    throw Object.assign(new Error(msg), { status: res.status, partialOk: res.status === 429 });
  }
  return body;
}

// ---------- sync ----------
const TIMELINE_PARAMS = {
  max_results: 100,
  "tweet.fields": "created_at,public_metrics,entities,attachments,referenced_tweets,author_id,conversation_id,lang",
  expansions: "author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id",
  "user.fields": "name,username,profile_image_url,verified,description",
  "media.fields": "url,preview_image_url,type,width,height,alt_text",
};

function mergeIncludes(store, body) {
  for (const u of body.includes?.users || []) store.users[u.id] = u;
  for (const m of body.includes?.media || []) store.media[m.media_key] = m;
  for (const t of body.includes?.tweets || []) if (!store.tweets[t.id]) store.tweets[t.id] = { ...t, _ref: true };
}

async function runSync() {
  const store = await db.load();
  const notes = [];

  if (!store.me) store.me = (await xGet("/users/me", { "user.fields": "name,username,profile_image_url" })).data;
  const meId = store.me.id;

  // Home timeline (tweets from accounts you follow), newest first.
  let added = 0;
  let token;
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const body = await xGet(`/users/${meId}/timelines/reverse_chronological`, {
        ...TIMELINE_PARAMS,
        pagination_token: token,
        since_id: store.newestId || undefined,
      });
      mergeIncludes(store, body);
      for (const t of body.data || []) {
        if (!store.tweets[t.id] || store.tweets[t.id]._ref) added++;
        store.tweets[t.id] = { ...t, _home: true, _savedAt: store.tweets[t.id]?._savedAt, _tags: store.tweets[t.id]?._tags };
      }
      token = body.meta?.next_token;
      if (!token) break;
    }
  } catch (e) {
    if (!e.partialOk) throw e;
    notes.push(e.message);
  }

  const homeIds = Object.keys(store.tweets).filter((id) => store.tweets[id]._home);
  store.newestId = homeIds.sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1))[0] || store.newestId;

  // Followers list (for the "only people who follow me" filter), at most once a day.
  if (Date.now() - new Date(store.followersSyncedAt || 0) >= FOLLOWERS_EVERY_MS) try {
    const ids = [];
    let ftoken;
    do {
      const body = await xGet(`/users/${meId}/followers`, {
        max_results: 1000,
        pagination_token: ftoken,
        "user.fields": "name,username,profile_image_url,verified",
      });
      for (const u of body.data || []) {
        ids.push(u.id);
        store.users[u.id] = { ...store.users[u.id], ...u };
      }
      ftoken = body.meta?.next_token;
    } while (ftoken);
    store.followerIds = ids;
    store.followersSyncedAt = new Date().toISOString();
  } catch (e) {
    notes.push(`Followers list not updated: ${e.message}`);
  }

  store.lastSync = new Date().toISOString();
  await db.save(store);
  return { added, total: homeIds.length, followers: store.followerIds.length, notes };
}

// Only one sync runs at a time; a second caller shares the running one.
let running = null;
let lastAttempt = 0;
let lastError = null;
function sync() {
  if (!running) {
    lastAttempt = Date.now();
    running = runSync()
      .then((r) => { lastError = null; return r; }, (e) => { lastError = e.message; throw e; })
      .finally(() => { running = null; });
  }
  return running;
}

// Checked every minute, so an overdue update also runs after a restart or sleep.
async function autoSync() {
  try {
    if (running || !CLIENT_ID || !fs.existsSync(TOKENS_FILE)) return;
    const last = Math.max(lastAttempt, new Date((await db.meta()).lastSync || 0).getTime());
    if (Date.now() - last < AUTO_SYNC_MINUTES * 60 * 1000) return;
    const r = await sync();
    console.log(`[${new Date().toLocaleString()}] Automatic update: ${r.added} new tweets`);
  } catch (e) {
    console.error(`[${new Date().toLocaleString()}] Automatic update failed: ${e.message}`);
  }
}

// ---------- http ----------
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

let lastLaunch = 0; // last time the Update tweets button opened Claude

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT_URI);
  try {
    if (url.pathname === "/login") {
      if (!CLIENT_ID) return send(res, 500, "Missing clientId in config.json — see README.md", "text/plain");
      const state = b64url(crypto.randomBytes(16));
      const verifier = b64url(crypto.randomBytes(32));
      pending.set(state, verifier);
      const auth = new URL("https://x.com/i/oauth2/authorize");
      auth.search = new URLSearchParams({
        response_type: "code",
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        scope: SCOPES,
        state,
        code_challenge: b64url(crypto.createHash("sha256").update(verifier).digest()),
        code_challenge_method: "S256",
      });
      res.writeHead(302, { Location: auth.toString() });
      return res.end();
    }

    if (url.pathname === "/callback") {
      const verifier = pending.get(url.searchParams.get("state"));
      if (!verifier || !url.searchParams.get("code")) {
        return send(res, 400, `Sign-in failed: ${url.searchParams.get("error") || "bad state"}`, "text/plain");
      }
      pending.delete(url.searchParams.get("state"));
      await tokenRequest({
        grant_type: "authorization_code",
        code: url.searchParams.get("code"),
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
      });
      res.writeHead(302, { Location: "/?synced=0" });
      return res.end();
    }

    if (url.pathname === "/logout" && req.method === "POST") {
      if (fs.existsSync(TOKENS_FILE)) fs.unlinkSync(TOKENS_FILE);
      return send(res, 200, { ok: true });
    }

    if (url.pathname === "/api/status") {
      const store = await db.meta();
      return send(res, 200, {
        configured: !!CLIENT_ID,
        signedIn: fs.existsSync(TOKENS_FILE),
        me: store.me,
        lastSync: store.lastSync,
        autoSyncMinutes: AUTO_SYNC_MINUTES,
        retentionDays: db.retentionDays,
        lastError,
      });
    }

    if (url.pathname === "/api/sync" && req.method === "POST") return send(res, 200, await sync());

    if (url.pathname === "/api/update-tweets" && req.method === "POST") {
      // Only this website's own page may open Claude, not other sites open in the browser.
      if (![`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`].includes(req.headers.origin)) return send(res, 403, { error: "Not allowed" });
      if (Date.now() - lastLaunch < 2 * 60 * 1000) return send(res, 429, { error: "Claude was just opened. Check its window, or try again in 2 minutes." });
      lastLaunch = Date.now();
      try { await launchClaude(); } catch (e) { lastLaunch = 0; throw e; }
      return send(res, 200, { ok: true });
    }

    if (url.pathname === "/api/news") return send(res, 200, await getNews());

    if (url.pathname === "/api/tweets") {
      const s = await db.load();
      const { labels, tagsOfTweet } = await loadTags(db);
      for (const t of Object.values(s.tweets)) t.tags = tagsOfTweet(t);
      s.tagLabels = labels;
      return send(res, 200, s);
    }

    // static
    const file = path.join(ROOT, "public", ["/", "/archive"].includes(url.pathname) ? "index.html" : url.pathname);
    if (file.startsWith(path.join(ROOT, "public")) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || "application/octet-stream");
    }
    send(res, 404, "Not found", "text/plain");
  } catch (e) {
    console.error(e);
    send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
  }
});

// After a reboot MongoDB may still be starting, so keep trying for about 2 minutes.
async function waitForDb() {
  const giveUp = Date.now() + 2 * 60 * 1000;
  for (;;) {
    try { return await db.init(); } catch (e) {
      if (Date.now() > giveUp) throw e;
      console.log("Waiting for MongoDB…");
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `The website is probably already running: open http://127.0.0.1:${PORT}` : e.message);
  process.exit(1);
});

waitForDb().then(() => server.listen(PORT, "127.0.0.1", () => {
  console.log(`X Feed Viewer running at http://127.0.0.1:${PORT}`);
  if (AUTO_SYNC_MINUTES > 0) {
    setInterval(autoSync, 60 * 1000);
    autoSync();
  }
  if (!CLIENT_ID) console.log("! No clientId yet: copy config.example.json to config.json and fill it in (see README.md).");
})).catch((e) => {
  console.error(`Cannot start: ${e.message}\nCheck that the MongoDB service is running.`);
  process.exit(1);
});
