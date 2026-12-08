// Subject tags. They are stored in MongoDB, in the "tags" collection:
//   { _id: key, label: name on the website, words: "keyword|keyword", fixed: true, order }
// Claude tags tweets by reading them (see scripts/tag-tweets.js); news, and tweets that Claude has not
// tagged yet, are tagged by the keywords. A * at the end of a keyword allows any ending.
// "personal" (jokes, small talk) and "other" (no clear subject) have no keywords.
// Tags that Claude adds have usedAt instead of fixed, and are deleted when not used (see db.js).

// The starting list, copied to MongoDB when it has no fixed tags. Later changes to that file do nothing.
const DEFAULTS = require("./default-tags.json");

const fold = (x) => String(x ?? "").toLowerCase().replace(/[״“”]/g, '"').replace(/[׳‘’]/g, "'").replace(/יי+/g, "י").replace(/וו+/g, "ו");
const escapeRe = (x) => x.replace(/[.*+?^$()|{}[\]\\/]/g, "\\$&");
function testOf(words) {
  const list = words.split("|").filter(Boolean).map((w) => (w.endsWith("*") ? escapeRe(fold(w.slice(0, -1))) + "\\p{L}*" : escapeRe(fold(w))));
  return new RegExp(`(?<![\\p{L}\\p{N}])[והבלמשכ]{0,3}(?:${list.join("|")})(?![\\p{L}\\p{N}])`, "gu");
}

async function loadTags(db) {
  const coll = db.raw.collection("tags");
  if (!(await coll.findOne({ fixed: true }))) await coll.bulkWrite(DEFAULTS.map(({ key: _id, label, words }, order) => (
    { updateOne: { filter: { _id }, update: { $set: { label, words, fixed: true, order }, $unset: { usedAt: "" } }, upsert: true } })));
  // Tags that Claude added have no order, so they come first and win ties.
  const all = await coll.find().sort({ order: 1, _id: 1 }).toArray();
  const labels = Object.fromEntries(all.map((x) => [x._id, x.label]));
  const tests = all.filter((x) => x.words).map((x) => [x._id, testOf(x.words)]);

  // The 3 tags whose keywords appear most often in the text.
  function autoTags(text) {
    const t = fold(text);
    const found = tests.map(([key, re]) => [key, new Set(t.match(re)).size]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key]) => key);
    return found.length ? found : ["other"];
  }
  function tagsOfTweet(t) {
    const known = (t._tags || []).filter((x) => Object.hasOwn(labels, x));
    return known.length ? known : autoTags(t.note_tweet?.text || t.text);
  }
  return { labels, autoTags, tagsOfTweet };
}

module.exports = { fold, loadTags };
