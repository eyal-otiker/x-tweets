// Posts about the same story are shown as one card, with the others behind "+N more on this story".
// Two posts are the same story when they were written within 12 hours of each other and share
// enough words. Rare words count more than common ones: sharing "פרחי" or "ספרטה" says much more
// than sharing "ממשלה". The numbers were tuned on real tweets and news, in Hebrew and English.
const STORY_HOURS = 12;
const STORY_MIN_SHARED = 14; // the weights of the shared words added up
const STORY_SIMILAR = 0.3; // the share of the shorter post's weight that the shared words make up
const STOP_WORDS = new Set(("אני אתה הוא היא אנחנו אתם הם הן אבל אין היה היו הזה הזאת זאת כמו רק עוד כבר שלא שלו שלה שלי שלנו " +
  "אותו אותה אותם להיות לכל כדי מאוד עכשיו היום אחרי לפני בין יותר כאן the and for that this with from have").split(" "));
const openStories = new Set(); // lead ids of the stories you opened
let wordWeight = new Map();

// The words of a post, without links, mentions, short words and common words. A Hebrew word loses
// one letter in front that may be a prefix (ה, ו, ב, ל, מ, ש, כ), so "הממשלה" matches "ממשלה".
function storyWords(text) {
  const out = new Set();
  for (let w of fold(text).replace(/https?:\/\/\S+|@\w+/g, " ").split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 3 || STOP_WORDS.has(w)) continue;
    if (w.length >= 4 && "הובלמשכ".includes(w[0])) w = w.slice(1);
    out.add(w);
  }
  return out;
}

// Called after the items change. A word's weight is higher the fewer saved items use it. Then each
// item gets the set of items that are the same story (item.alike), so drawing the page is quick.
function weighStoryWords(list) {
  const count = new Map();
  for (const i of list) for (const w of i.words) count.set(w, (count.get(w) || 0) + 1);
  wordWeight = new Map([...count].map(([w, n]) => [w, Math.log(list.length / n)]));
  for (const i of list) { i.weight = 0; for (const w of i.words) i.weight += wordWeight.get(w); i.alike = new Set(); }
  // Items that are the same story always share a rare word (a name, a place), so only those are compared.
  const byRareWord = new Map();
  for (const i of list) for (const w of i.words) if (wordWeight.get(w) >= 3) (byRareWord.get(w) || byRareWord.set(w, []).get(w)).push(i);
  for (const items of byRareWord.values()) {
    for (let x = 0; x < items.length; x++) for (let y = x + 1; y < items.length; y++) {
      const a = items[x], b = items[y];
      if (!a.alike.has(b) && isSameStory(a, b)) { a.alike.add(b); b.alike.add(a); }
    }
  }
  const byTweet = new Map(); // the same tweet, also reposted
  for (const i of list) (byTweet.get(i.shown.id) || byTweet.set(i.shown.id, []).get(i.shown.id)).push(i);
  for (const same of byTweet.values()) for (const a of same) for (const b of same) if (a !== b) a.alike.add(b);
}

function isSameStory(a, b) {
  if (Math.abs(a.time - b.time) > STORY_HOURS * HOUR_MS) return false;
  let shared = 0;
  for (const w of a.words) if (b.words.has(w)) shared += wordWeight.get(w);
  return shared >= STORY_MIN_SHARED && shared / Math.min(a.weight, b.weight) >= STORY_SIMILAR;
}
const sameStory = (a, b) => a.alike.has(b);

// Keeps the order of the list: each story is where its first post is, and that post leads it.
// A post joins a story when it is like at least half of its posts, so one article that covers
// several subjects does not join two different stories into one.
function groupStories(list) {
  const gap = STORY_HOURS * HOUR_MS;
  // Two stories can share posts only if their times are less than 12 hours apart.
  const near = (s, from, to) => s.from - gap <= to && from <= s.to + gap;
  const add = (s, i) => { s.all.push(i); s.from = Math.min(s.from, i.time); s.to = Math.max(s.to, i.time); };
  const stories = [];
  for (const i of list) {
    const story = stories.find((s) => near(s, i.time, i.time) && s.all.filter((x) => sameStory(x, i)).length * 2 >= s.all.length);
    if (story) add(story, i); else stories.push({ lead: i, all: [i], from: i.time, to: i.time });
  }
  // A story can still start in two places, when its first posts were not alike enough. Join two
  // stories when there are at least as many alike pairs between them as posts in the smaller one.
  for (let x = 0; x < stories.length; x++) {
    for (let y = stories.length - 1; y > x; y--) {
      const a = stories[x], b = stories[y];
      if (!near(a, b.from, b.to)) continue;
      let alike = 0;
      for (const i of a.all) for (const j of b.all) if (sameStory(i, j)) alike++;
      if (alike >= Math.min(a.all.length, b.all.length)) { for (const j of b.all) add(a, j); stories.splice(y, 1); }
    }
  }
  return stories;
}
