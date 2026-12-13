// Posts about the same story are shown as one card, with the others behind "+N more on this story".
// Two posts are the same story when they were written within 12 hours of each other and share
// enough words. The numbers were tuned on real tweets and news, in Hebrew and English.
const STORY_HOURS = 12, STORY_MIN_SHARED = 3, STORY_SIMILAR = 0.35;
const STOP_WORDS = new Set(("אני אתה הוא היא אנחנו אתם הם הן אבל אין היה היו הזה הזאת זאת כמו רק עוד כבר שלא שלו שלה שלי שלנו " +
  "אותו אותה אותם להיות לכל כדי מאוד עכשיו היום אחרי לפני בין יותר כאן the and for that this with from have").split(" "));
const openStories = new Set(); // lead ids of the stories you opened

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

function sameStory(a, b) {
  if (Math.abs(a.time - b.time) > STORY_HOURS * 3600e3 || a.words.size < 4 || b.words.size < 4) return false;
  let shared = 0;
  for (const w of a.words) if (b.words.has(w)) shared++;
  return shared >= STORY_MIN_SHARED && shared / Math.sqrt(a.words.size * b.words.size) >= STORY_SIMILAR;
}

// Keeps the order of the list: each story is where its first post is, and that post leads it.
function groupStories(list) {
  const stories = [];
  for (const i of list) {
    const story = stories.find((s) => s.all.some((x) => sameStory(x, i)));
    if (story) story.all.push(i); else stories.push({ lead: i, all: [i] });
  }
  return stories;
}
