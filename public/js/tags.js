// Tags: subjects from the server, and words people are using now or that you added.
// Tags say what an item is about; clicking one filters by it. There are two kinds, shown and used
// the same way: subjects ("economy") and words people are using now or that you added ("w:" + word).
const isWord = (x) => x.startsWith("w:");
const tagName = (x) => (isWord(x) ? x.slice(2) : store.tagLabels?.[x] || x);
const hasTag = (i, x) => (isWord(x) ? hasTopic(i, x.slice(2)) : i.tags.includes(x));
let byShown = new Map(); // tweet or article id -> its item
let wordTags = []; // words in use on this page, most used first, after your own
function tagsHtml(t) {
  const i = byShown.get(t.id);
  if (!i) return "";
  const words = wordTags.filter((x) => hasTag(i, x)).slice(0, 3);
  const list = [...(words.length ? i.tags.filter((x) => x !== "other") : i.tags), ...words];
  return `<div class="tags">${list.map((x) => `<button class="tag" data-act="tag" data-key="${esc(x)}" aria-pressed="${f.tags.includes(x)}"><bdi>${esc(tagName(x))}</bdi></button>`).join("")}</div>`;
}

function renderTags() {
  const pool = items.filter((i) => (!f.day || i.day === f.day) && !i.keys.some((k) => hidden.has(k)));
  // A word that is already part of a subject's name would be a duplicate.
  const labels = Object.values(store.tagLabels || {}).map((label) => ({ text: fold(label) }));
  const hot = hotTopics().filter((w) => !myTopics.includes(w) && !labels.some((l) => hasTopic(l, w))).slice(0, 25);
  wordTags = [...myTopics, ...hot].map((w) => "w:" + w);
  const n = new Map();
  for (const x of new Set([...Object.keys(store.tagLabels || {}), ...wordTags, ...f.tags])) n.set(x, pool.filter((i) => hasTag(i, x)).length);
  const mine = new Set(myTopics.map((w) => "w:" + w));
  const list = [...n.keys()].filter((x) => !mine.has(x) && (n.get(x) || f.tags.includes(x)))
    .sort((a, b) => (a === "other") - (b === "other") || n.get(b) - n.get(a));
  const few = 8, show = allTags ? list : list.filter((x, k) => k < few || f.tags.includes(x));
  const button = (x) => `<button class="chip" data-act="tag" data-key="${esc(x)}" aria-pressed="${f.tags.includes(x)}"><bdi>${esc(tagName(x))}</bdi> <small>${n.get(x)}</small></button>`;
  $("tags").innerHTML = [...mine].map((x) => `<span class="mine">${button(x)}<button class="chip" data-act="delTag" data-key="${esc(x)}" aria-label="Delete tag ${esc(tagName(x))}" title="Delete this tag">✕</button></span>`).join("") +
    show.map(button).join("") + (list.length > few ? `<button class="chip" data-act="moreTags" data-key="">${allTags ? "Fewer tags" : "More tags"}</button>` : "");
  $("addTopic").hidden = !allTags && list.length > few;
}

// Live: words used by the most different accounts. Archive: words in the most tweets and articles,
// because most of it comes from a few news sites.
const STOP = new Set(("הפכה הפך למי ומה רון הפוליטי פוליטי פוליטית באוקטובר מדיניות הסכמים לשלטון שלטון השלטון יהודית יהודי יהודים באופן אופן פתיחת פתיחה הודעה הודעת המלצה המלצת ברית נשאר נשארו עתיד בפתח פתח מחנה חיים ערוץ נגמר מחוז הארץ פנים ראשי אנשי פעוט משרד מלא מלאה בצע ועד שכל אמת חזר משא קור יו\"ר ח\"כים ח\"כ משפט הכנסת הבריאות הביטחון משפחה החוץ נפץ לבקש ארכה אחריות הרשימה רשימה מדינות שלישית שלישי טוענים מפלגתו מפלגה במסגרת מסגרת הגבלות ביטול חולים סיעתו סיעה מיעוט פרטים המנדט מנדט בנוגע הוציא הפילו הציג אמון רשות ניתן קורא מחיר מקור נכתב מהלך שופט חבל שום להן כוח ששת ככל כלא נער בתי חיות סוכנות הידיעות דיווחים התקבלה הכרעה הצליח להרכיב בימים בבסיס במישור בדרום בצפון ממשלה תקשורת פוליטיקה ביטחון כלכלה חמושים משרתים המס נשים אלימות בית עבר ארגון הודיע הודיעה חברי חבר הקמת רקע בראשות חמישה ארבעה שלושה שישה שבעה שניים עשרות מאות אלפי משותפת המשותפת מקורות לפעול מתווה תפקיד כוחות קיבל קיבלה מפלגת מרכז ליד טען טענה טוען חצי עיר בעקבות האחרונות ניסיון שירות מערכת נהרגו החליט החליטה צפוי צפויה צפויים בכיר בכירים מסרה מסר הגיע הגיעה הגיעו ביחד דובר טרם עלה עולה כלל ידע יודע יודעת עבור לבד לכן נכון הורה לילה הציבור שידור העליונים דרמטית דרמטי מעניין מדהים תמונות עבודה תקווה השבעת יונתן בני אדם אדם נמצא נמצאת נמצאים מספר לדבר דיבר מדבר נראה ברור קשה רבים רבות רבה רב חברה קבוצת נושא מצב המצב זמן הזמן ביותר לאורך בקרב הקרוב הקרובים הקרובה השנים חודש חודשים שבוע שבועות דקות שעה בוקר ערב הערב הבוקר כתב כתבה כתבת פרשן סיפור סיפר סיפרה חשף נחשף נחשפת כולל לצד לרבות בנוסף בעוד בעבר בשנת היחיד היחידה לתת נתן לקחת לקח ללכת לבוא לומר להגיד לראות רואה רואים לדעת להיכנס להגיע להביא להקים לקיים לקבל להעביר ביקש ביקשה קרא קראה פנה פועל פועלים עומד עומדת עומדים הולך הולכת חושב חושבת חושבים מבין מבינים תושבי תושבים מתוך מעל מתחת בלבד לחלוטין מיוחד מיוחדת אתר תוך גבי ידי יחד שאר רוב מרבית אפילו הללו כלומר לכך מכך בכך שכן ולכן לאן היכן מתי וכי האם עצמי כיום ואילו אולם אך ואף תגובה בתגובה לדברי לדבריו לדבריה דברי הכי רוב מאז אביב גוש ראש רגע ישראל ישראלי ישראלית ישראלים מדינה מדינת ממשלת נגד דעה כולם כולנו לקראת חוק של את על לא זה כי גם אם או אבל הוא היא הם הן אני אתה אתם אנחנו יש אין עם כל מה מי איך למה כמו רק עוד כבר היה היתה הייתה היו יהיה תהיה להיות יותר פחות בין אחרי לפני עד אל אז כך כן כדי שלא שלו שלה שלי שלך שלנו שלהם אותו אותה אותם אותי אתכם לו לה לי לך לנו להם בו בה בהם זו זאת אלה אלו הזה הזאת הזו האלה כאן שם פה היום אתמול מחר עכשיו כעת עדיין תמיד אף פעם מאוד ממש הרבה כמה ככה לכל בכל מכל הכל הכול אחד אחת שני שתי שלוש שנים שנה ימים יום שעות השנה השבוע חדש חדשה חדשות ראשון ראשונה לראשונה אחר אחרת אחרים אחרון האחרון האחרונה האחרונים צריך צריכים יכול יכולה יכולים רוצה רוצים אומר אומרת אמר אמרה אומרים איש אנשים האנשים דבר דברים משהו מישהו מול נגד תחת דרך לפי בגלל למרות ללא בלי בתוך מתוך לתוך אחריו אשר כאשר כמעט אולי פשוט בעצם דווקא איזה איזו לאחר במהלך סביב עצמו עצמם עצמה ואז וגם ולא וזה והוא והיא שהוא שהיא שזה שהם שיש שאין שאני מזה בזה לזה מהם ממנו אליו עליו עליה עליהם איתו איתם לעשות עושה עושים לפחות מיליון מיליארד אלף שקל שקלים טוב טובה גדול גדולה הגדול הגדולה חשוב מדי בסוף סוף בפני כלפי לבין ועוד צפו חלק מקום פרסום תודה וכן הנה היי אפשר באמת לגמרי שוב הפך הופך במקום בשביל אצל לעומת כזה כזו כאלה משום " +
  "the and for that with this from you are was not have has his her its they but who what all can will about more than one our out into over been were their there would could just like https http www com co il rt amp").split(" "));
function hotTopics() {
  const seen = new Map();
  const add = (w, i) => { if (!seen.has(w)) seen.set(w, new Set()); seen.get(w).add(ARCHIVE ? i.t.id : i.keys[0]); };
  for (const i of items) {
    if ((f.day && i.day !== f.day) || i.keys.some((k) => hidden.has(k))) continue;
    const text = norm(i.news ? i.t._title + " . " + (ARCHIVE ? i.t._summary : "") : i.shown.text).replace(/https?:\S*(\s\S+\.\S+)?|@\w+/g, " . ");
    // Phrases never cross punctuation, so split on it first.
    for (const part of text.split(/[^\p{L}\p{M}"'\s]+|\s["']|["']\s/u)) {
      const words = part.match(/[\p{L}][\p{L}\p{M}]*(?:["'][\p{L}]+)*/gu) || [];
      words.forEach((w, n) => {
        if (w.length < 3 || STOP.has(w)) return;
        add(w, i);
        const next = words[n + 1];
        if (next?.length >= 3 && !STOP.has(next)) add(w + " " + next, i);
      });
    }
  }
  // Join forms with a one-letter Hebrew prefix to the plain word (for example "and X", "to X").
  for (const [w, who] of [...seen].sort((a, b) => b[0].length - a[0].length)) {
    const stem = w.slice(1);
    if (!/^[והבלמשכ]/.test(w)) continue;
    if (STOP.has(stem)) { seen.delete(w); continue; }
    if (stem.length < 3) continue;
    if (seen.has(stem)) { for (const k of who) seen.get(stem).add(k); seen.delete(w); }
  }
  // Join the two spellings of a word, keeping the more common one.
  const best = new Map();
  for (const [w, who] of [...seen].sort((a, b) => b[1].size - a[1].size)) {
    const first = best.get(fold(w));
    if (first) { for (const k of who) seen.get(first).add(k); seen.delete(w); } else best.set(fold(w), w);
  }
  const min = ARCHIVE ? 3 : 5;
  for (const [w, who] of seen) if (who.size < min) seen.delete(w);
  // When a word appears mostly inside one phrase, keep only the phrase.
  for (const [w, who] of [...seen]) {
    if (!w.includes(" ")) continue;
    for (const part of w.split(" ")) for (const x of [part, part.slice(1)]) if (seen.has(x) && seen.get(x).size <= who.size * 1.5) seen.delete(x);
  }
  return [...seen].sort((a, b) => b[1].size - a[1].size || b[0].length - a[0].length).map(([w]) => w);
}

// A word matches whole words only, allowing Hebrew prefix letters before it.
const topicTests = new Map();
function hasTopic(i, w) {
  if (!topicTests.has(w)) topicTests.set(w, new RegExp("(?<!\\p{L})[והבלמשכ]{0,3}" + fold(w).replace(/[.*+?^$()|{}\[\]\\\/]/g, "\\$&") + "(?!\\p{L})", "u"));
  return topicTests.get(w).test(i.text);
}
