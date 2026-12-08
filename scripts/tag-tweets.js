// Subject tags chosen by Claude after reading each tweet.
//   node scripts/tag-tweets.js --list    prints tweets that have no tags from Claude yet
//   node scripts/tag-tweets.js < lines   saves tags, one tweet per line: <id> <tag>,<tag>   (1 to 3 tags)
// A line can also add a tag for a new subject:   new <key>: <name> = <keyword>|<keyword>
const fs = require("fs");
const { openAppDb } = require("../src/db");
const { loadTags, fold } = require("../src/tags");

const MAX_NEW = 3; // new tags in one run
const MIN_TWEETS = 3; // tweets in the same run that a new tag must be given to

const db = openAppDb();

function parseNew(line, labels) {
  const m = line.match(/^new ([a-z][a-z0-9-]{1,29}): ([^=]{2,30}?) = (.+)$/);
  if (!m) throw new Error("Not valid: " + line);
  const [, key, label] = m, words = m[3].split("|").map((w) => w.trim());
  // A very short keyword would match almost everything.
  if (words.some((w) => w.replace(/\*$/, "").length < 3)) throw new Error("Keywords need at least 3 letters: " + line);
  if (Object.hasOwn(labels, key) || Object.values(labels).some((x) => fold(x) === fold(label))) throw new Error("This tag already exists: " + line);
  labels[key] = label;
  return { key, label, words: words.join("|") };
}

async function main() {
  await db.init();
  const tweets = db.raw.collection("tweets");
  const untagged = { _home: true, _tags: { $exists: false } };
  const { labels, autoTags } = await loadTags(db);

  if (process.argv[2] === "--list") {
    console.log("Tags: " + Object.entries(labels).map(([k, label]) => `${k} (${label})`).join(", "));
    for await (const t of tweets.find(untagged).sort({ _id: 1 }))
      console.log(`${t._id} ${t.author_id.replace(/^web:/, "@")}${t._hasMedia ? " [media]" : ""}: ${t.text} {${autoTags(t.text).join(",")}}`);
    return;
  }

  // Everything is checked before anything is saved.
  const lines = fs.readFileSync(0, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const added = lines.filter((l) => l.startsWith("new ")).map((l) => parseNew(l, labels));
  if (added.length > MAX_NEW) throw new Error(`At most ${MAX_NEW} new tags at a time`);

  const chosen = new Map(lines.filter((l) => !l.startsWith("new ")).map((line) => {
    const [id, list, ...rest] = line.split(/\s+/);
    const tags = (list || "").split(",");
    if (!/^\d+$/.test(id) || rest.length || tags.length > 3 || !tags.every((t) => Object.hasOwn(labels, t))) throw new Error("Not valid: " + line);
    return [id, tags];
  }));
  if (!chosen.size) throw new Error("No tags given");
  const saved = new Set((await tweets.find({ _id: { $in: [...chosen.keys()] } }, { projection: { _id: 1 } }).toArray()).map((t) => t._id));
  for (const { key } of added) {
    const n = [...chosen].filter(([id, tags]) => saved.has(id) && tags.includes(key)).length;
    if (n < MIN_TWEETS) throw new Error(`New tag ${key} is on ${n} tweets; it needs at least ${MIN_TWEETS}`);
  }

  const usedAt = new Date();
  if (added.length) await db.raw.collection("tags").insertMany(added.map(({ key, label, words }) => ({ _id: key, label, words, usedAt })));
  const r = await tweets.bulkWrite([...chosen].map(([id, tags]) => ({ updateOne: { filter: { _id: id }, update: { $set: { _tags: tags } } } })), { ordered: false });
  await db.raw.collection("tags").updateMany({ _id: { $in: [...new Set([...chosen.values()].flat())] }, fixed: { $ne: true } }, { $set: { usedAt } });
  console.log(`${r.matchedCount} of ${chosen.size} tweets tagged, ${await tweets.countDocuments(untagged)} still without tags` +
    (added.length ? `. New tags: ${added.map((x) => x.label).join(", ")}` : ""));
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
