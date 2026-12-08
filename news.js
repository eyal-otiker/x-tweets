// Free news feeds (RSS). Fetched only while the website is open, at most once every newsMinutes.
const { XMLParser } = require("fast-xml-parser");
const { loadTags } = require("./tags");

const FEEDS = [
  { id: "n12", name: "N12 / mako", url: "https://rcs.mako.co.il/rss/31750a2610f26110VgnVCM1000005201000aRCRD.xml" },
  { id: "the7eye", name: "העין השביעית", url: "https://www.the7eye.org.il/feed" },
  { id: "ynet", name: "ynet", url: "https://www.ynet.co.il/Integration/StoryRss2.xml" },
  { id: "walla", name: "וואלה", url: "https://rss.walla.co.il/feed/1" },
  { id: "globes", name: "גלובס", url: "https://www.globes.co.il/webservice/rss/rssfeeder.asmx/FeederNode?iID=2" },
  { id: "haaretz", name: "הארץ", url: "https://www.haaretz.co.il/srv/rss---feedly" },
  { id: "maariv", name: "מעריב", url: "https://www.maariv.co.il/Rss/RssChadashot" },
  { id: "zman", name: "זמן ישראל", url: "https://www.zman.co.il/feed/" },
];

const parser = new XMLParser({ processEntities: false, parseTagValue: false, isArray: (name) => name === "item" });
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return NAMED[name.toLowerCase()] ?? all;
  const code = parseInt(hex || dec, hex ? 16 : 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
// Descriptions are HTML inside XML: decode, drop the tags, then decode what was inside the HTML.
const plain = (v) => decode(decode(String(v ?? "")).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function parseFeed(xml, feed) {
  const items = parser.parse(xml)?.rss?.channel?.item;
  if (!items) throw new Error("not a readable RSS feed");
  return items.map((i) => ({
    _id: decode(String(i.link ?? "")).trim(), source: feed.id, sourceName: feed.name,
    title: plain(i.title), summary: plain(i.description).slice(0, 300), publishedAt: new Date(i.pubDate),
  })).filter((n) => /^https?:\/\//.test(n._id) && n.title && !isNaN(n.publishedAt));
}

function createNews(db, minutes = 15) {
  const coll = db.raw.collection("news");
  let lastFetch = 0, running = null, errors = [];

  async function refresh() {
    const oldest = Date.now() - db.retentionDays * 24 * 60 * 60 * 1000;
    const failed = [];
    await Promise.all(FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, { headers: { "User-Agent": "x-tweets personal RSS reader" }, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        // Skip articles older than the retention time, or deleted ones would keep coming back.
        const items = parseFeed(await res.text(), feed).filter((n) => n.publishedAt > oldest);
        if (items.length) await coll.bulkWrite(items.map(({ _id, ...n }) => (
          { updateOne: { filter: { _id }, update: { $set: n, $setOnInsert: { savedAt: new Date() } }, upsert: true } })), { ordered: false });
      } catch (e) {
        failed.push(`${feed.name}: ${e.message}`);
      }
    }));
    errors = failed;
    if (failed.length) console.error(`News not updated from ${failed.join("; ")}`);
  }

  // Returns saved news, fetching new articles first if the last fetch is old enough.
  return async function getNews() {
    if (!running && Date.now() - lastFetch >= minutes * 60 * 1000) {
      lastFetch = Date.now();
      running = refresh().finally(() => { running = null; });
    }
    await running;
    const items = await coll.find().sort({ publishedAt: -1 }).toArray();
    const { autoTags } = await loadTags(db);
    return { items: items.map((n) => ({ ...n, tags: autoTags(n.title + " " + n.summary) })), errors, minutes, lastFetch };
  };
}

module.exports = { createNews, parseFeed, FEEDS };
