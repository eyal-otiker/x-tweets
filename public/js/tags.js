// Tags: subjects from the server, and words people are using now.
// Tags say what an item is about; clicking one filters by it. There are two kinds, shown and used
// the same way: subjects ("economy") and words people are using now ("w:" + word).
const isWord = (x) => x.startsWith("w:");
const tagName = (x) => (isWord(x) ? x.slice(2) : store.tagLabels?.[x] || x);
const hasTag = (i, x) => (isWord(x) ? hasTopic(i, x.slice(2)) : i.tags.includes(x));
let byShown = new Map(); // tweet or article id -> its item
let wordTags = []; // words in use on this page, most used first
function tagsHtml(t) {
  const i = byShown.get(t.id);
  if (!i) return "";
  const words = wordTags.filter((x) => hasTag(i, x)).slice(0, 3);
  const list = [...(words.length ? i.tags.filter((x) => x !== "other") : i.tags), ...words];
  return `<div class="tags">${list.map((x) => `<button class="tag" data-act="tag" data-key="${esc(x)}" aria-pressed="${f.tags.includes(x)}"><bdi>${esc(tagName(x))}</bdi></button>`).join("")}</div>`;
}

function renderTags() {
  const pool = items.filter((i) => inTime(i) && !i.keys.some((k) => hidden.has(k)));
  // A word that is already part of a subject's name would be a duplicate.
  const labels = Object.values(store.tagLabels || {}).map((label) => ({ text: fold(label) }));
  wordTags = hotTopics().filter((w) => !labels.some((l) => hasTopic(l, w))).slice(0, 25).map((w) => "w:" + w);
  const n = new Map();
  for (const x of new Set([...Object.keys(store.tagLabels || {}), ...wordTags, ...f.tags])) n.set(x, pool.filter((i) => hasTag(i, x)).length);
  const list = [...n.keys()].filter((x) => n.get(x) || f.tags.includes(x))
    .sort((a, b) => (a === "other") - (b === "other") || n.get(b) - n.get(a));
  const few = 8, show = allTags ? list : list.filter((x, k) => k < few || f.tags.includes(x));
  const button = (x) => `<button class="chip" data-act="tag" data-key="${esc(x)}" aria-pressed="${f.tags.includes(x)}"><bdi>${esc(tagName(x))}</bdi> <small>${n.get(x)}</small></button>`;
  $("tags").innerHTML = show.map(button).join("") + (list.length > few ? `<button class="chip" data-act="moreTags" data-key="">${allTags ? "Fewer tags" : "More tags"}</button>` : "");
}

// Word tags come only from the key words Claude chose for each tweet after reading it: the people,
// places, organizations, events and issues it is about (see scripts/tag-tweets.js). Words without
// a meaning of their own are never chosen, so no list of words to skip is needed.
// Up to 24 hours: key words found in the most different accounts. Whole days: in the most tweets
// and articles, because most older items come from a few news sites.
function hotTopics() {
  const long = longTime(), pool = items.filter((i) => inTime(i) && !i.keys.some((k) => hidden.has(k)));
  const words = new Set();
  for (const i of pool) for (const w of i.shown._words || []) words.add(w);
  const count = new Map();
  for (const w of words) count.set(w, new Set(pool.filter((i) => hasTopic(i, w)).map((i) => (long ? i.t.id : i.keys[0]))).size);
  const min = long ? 3 : 5;
  const sorted = [...words].filter((w) => count.get(w) >= min).sort((a, b) => count.get(b) - count.get(a) || b.length - a.length);
  // One tag per subject: a key word inside another one (עמית, השופט עמית) is the same subject.
  const kept = [];
  for (const w of sorted) if (!kept.some((k) => hasTopic({ text: fold(k) }, w) || hasTopic({ text: fold(w) }, k))) kept.push(w);
  return kept;
}

// A word matches whole words only, allowing Hebrew prefix letters before it. Only what the item
// says counts (body), not the name of who wrote it.
const topicTests = new Map();
function hasTopic(i, w) {
  if (!topicTests.has(w)) topicTests.set(w, new RegExp("(?<!\\p{L})[והבלמשכה]{0,3}" + fold(w).replace(/[.*+?^$()|{}\[\]\\\/]/g, "\\$&") + "(?!\\p{L})", "u"));
  return topicTests.get(w).test(i.body ?? i.text);
}
