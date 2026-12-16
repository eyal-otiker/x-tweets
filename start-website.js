// The website: run "node start-website.js" and open http://127.0.0.1:3000 (Node 20+).
//   src/config.js         settings
//   src/db.js             MongoDB storage
//   src/news.js           news articles
//   src/tags.js           subject tags
//   src/launch-claude.js  opens Claude for the Update tweets button
//   src/x/                sign-in and automatic updates with the paid X API
//   scripts/              what Claude runs during an update
//   public/               the page itself
const http = require("http");
const fs = require("fs");
const path = require("path");
const config = require("./src/config");
const { openAppDb } = require("./src/db");
const { createNews } = require("./src/news");
const { loadTags } = require("./src/tags");
const { launchClaude } = require("./src/launch-claude");
const { isSignedIn, startSignIn, finishSignIn, signOut } = require("./src/x/api");
const { createSync } = require("./src/x/sync");

const db = openAppDb();
const getNews = createNews(db, config.newsMinutes);
const { sync, startAutoSync, lastError } = createSync(db);

// ---------- answers ----------
function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

// ---------- what the page asks for ----------
async function getStatus(req, res) {
  const { me, lastSync } = await db.meta();
  send(res, 200, {
    configured: !!config.clientId,
    signedIn: isSignedIn(),
    me,
    lastSync,
    autoSyncMinutes: config.autoSyncMinutes,
    retentionDays: db.retentionDays,
    lastError: lastError(),
  });
}

async function getTweets(req, res) {
  const store = await db.load();
  const { labels, tagsOfTweet } = await loadTags(db);
  for (const t of Object.values(store.tweets)) t.tags = tagsOfTweet(t);
  // Claude's summaries of what each update added, newest first (see scripts/save-summary.js).
  const summaries = (await db.raw.collection("summaries").find({}, { projection: { _id: 0 } }).sort({ savedAt: -1 }).limit(10).toArray())
    .map((s) => ({ ...s, savedAt: s.savedAt.toISOString() }));
  send(res, 200, { ...store, tagLabels: labels, summaries });
}

let lastLaunch = 0;
async function updateTweets(req, res) {
  // Only this website's own page may open Claude, not other sites open in the browser.
  if (![config.siteUrl, `http://localhost:${config.port}`].includes(req.headers.origin)) return send(res, 403, { error: "Not allowed" });
  if (Date.now() - lastLaunch < 2 * 60 * 1000) return send(res, 429, { error: "Claude was just opened. Check its window, or try again in 2 minutes." });
  lastLaunch = Date.now();
  try { await launchClaude(); } catch (e) { lastLaunch = 0; throw e; }
  send(res, 200, { ok: true });
}

// ---------- sign-in with X ----------
function login(req, res) {
  if (!config.clientId) return send(res, 500, "Missing clientId in config.json — see README.md", "text/plain");
  redirect(res, startSignIn());
}

async function loginCallback(req, res, url) {
  const query = url.searchParams;
  if (await finishSignIn(query.get("state"), query.get("code"))) redirect(res, "/?synced=0");
  else send(res, 400, `Sign-in failed: ${query.get("error") || "bad state"}`, "text/plain");
}

function logout(req, res) {
  signOut();
  send(res, 200, { ok: true });
}

// ---------- files in the public folder ----------
const PUBLIC = path.join(__dirname, "public");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

function sendFile(req, res, url) {
  const file = path.join(PUBLIC, ["/", "/archive"].includes(url.pathname) ? "index.html" : url.pathname);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not found", "text/plain");
  send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || "application/octet-stream");
}

// ---------- routes ----------
// Any other address is a file in the public folder.
const ROUTES = {
  "/api/status": getStatus,
  "/api/tweets": getTweets,
  "/api/news": async (req, res) => send(res, 200, await getNews()),
  "POST /api/update-tweets": updateTweets,
  "POST /api/sync": async (req, res) => send(res, 200, await sync()),
  "/login": login,
  "/callback": loginCallback,
  "POST /logout": logout,
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, config.siteUrl);
    const handle = ROUTES[`${req.method} ${url.pathname}`] || ROUTES[url.pathname] || sendFile;
    await handle(req, res, url);
  } catch (e) {
    console.error(e);
    send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
  }
});

// ---------- start ----------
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
  console.error(e.code === "EADDRINUSE" ? `The website is probably already running: open ${config.siteUrl}` : e.message);
  process.exit(1);
});

waitForDb().then(() => server.listen(config.port, "127.0.0.1", () => {
  console.log(`X Feed Viewer running at ${config.siteUrl}`);
  startAutoSync();
  if (!config.clientId) console.log("! No clientId yet: copy config.example.json to config.json and fill it in (see README.md).");
})).catch((e) => {
  console.error(`Cannot start: ${e.message}\nCheck that the MongoDB service is running.`);
  process.exit(1);
});
