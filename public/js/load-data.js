// Getting tweets, news and the sign-in status from this website's server.
async function load() {
  const text = await (await fetch("/api/tweets")).text();
  if (text === load.last) return; // nothing added or deleted
  load.last = text;
  store = JSON.parse(text);
  followerSet = new Set(store.followerIds);
  addNews(); buildItems(); renderSummary(); render();
}

// News articles are shown in the same list as tweets.
let newsItems = [];
function addNews() {
  for (const id in store.tweets) if (store.tweets[id]._news) delete store.tweets[id];
  for (const n of newsItems) {
    const site = "news:" + n.source;
    store.users[site] = { id: site, name: n.sourceName, username: n.source };
    store.tweets[n._id] = { id: n._id, author_id: site, created_at: n.publishedAt, _savedAt: Date.parse(n.savedAt), text: n.title + " " + n.summary, _title: n.title, _summary: n.summary, tags: n.tags, _news: true, _home: true };
  }
}

// Asking for news also makes the server fetch new articles when it is time.
async function loadNews() {
  try {
    const r = await fetch("/api/news");
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    // Sites that could not be read are left out of the page; they are tried again next time.
    $("newsInfo").textContent = `News checked ${fmtDate(j.lastFetch)}, every ${j.minutes} minutes while this page is open`;
    if (j.errors.length) console.warn("News not updated:", j.errors.join("; "));
    const text = JSON.stringify(j.items);
    if (text === loadNews.last) return;
    loadNews.last = text;
    newsItems = j.items;
    addNews(); buildItems(); render();
  } catch (e) { console.warn("News could not be loaded:", e.message); }
}

async function status() {
  const s = await (await fetch("/api/status")).json();
  $("loginBtn").hidden = s.signedIn || !s.configured;
  $("claudeBtn").hidden = s.signedIn;
  $("logoutBtn").hidden = !s.signedIn;
  $("syncBtn").hidden = !s.signedIn;
  keepDays = s.retentionDays || keepDays;
  $("intro").textContent = `New items appear by themselves. Choose a longer time to see older ones; only the last ${keepDays} days are kept.`;
  $("me").textContent = s.me ? `@${s.me.username}` : "";
  $("autoSync").textContent = !s.signedIn ? 'To get new tweets, click Update tweets'
    : s.autoSyncMinutes > 0 ? `Updates automatically every ${s.autoSyncMinutes} minutes` : "Automatic updates are off";
  if (s.lastError) console.warn("Last automatic update failed:", s.lastError);
  return s;
}

async function doSync() {
  const b = $("syncBtn"); b.disabled = true; b.textContent = "Downloading…";
  try {
    const r = await fetch("/api/sync", { method: "POST" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    toast(`${j.added} new tweets · ${j.total} saved · ${j.followers} followers` + (j.notes.length ? "\n" + j.notes.join(" ") : ""), 8000);
    await status(); await load();
  } catch (e) { toast(e.message, 10000); }
  b.disabled = false; b.textContent = "Get new tweets";
}
