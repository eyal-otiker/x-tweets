// Subject tags. They are stored in MongoDB, in the "tags" collection:
//   { _id: key, label: name on the website, words: "keyword|keyword", fixed: true, order }
// Claude tags tweets by reading them (see tag-tweets.js); news, and tweets that Claude has not
// tagged yet, are tagged by the keywords. A * at the end of a keyword allows any ending.
// Tags that Claude adds have usedAt instead of fixed, and are deleted when not used (see db.js).

// Only the starting list, copied to MongoDB when it has no fixed tags. Later changes here do nothing.
const DEFAULTS = {
  gov: ["הקמת הממשלה", "הקמת ממשלה|הקמת הממשלה|ממשלת אחדות|ממשלת חירום|ממשלת איזנקוט|ממשלת שינוי|הסכמים קואליציוניים|קואליציה|קואליציוני*|השבעת הממשלה|השבעת ממשלה|עלה בידי|עלה בידו|משא ומתן קואליציוני|הממשלה החדשה|הממשלה המתגבשת"],
  politics: ["פוליטיקה", "נתניהו|ביבי|איזנקוט|בנט|לפיד|ליברמן|סמוטריץ|בן גביר|כנסת|ח\"כ|ח\"כים|ליכוד|אופוזיציה|גוש השינוי|גוש נתניהו|ימין|שמאל|יו\"ר הליכוד|מפלגה|מפלגת|מפלגות|הצעת חוק|eisenkot|netanyahu|knesset"],
  elections: ["בחירות", "בחירות|קלפי|קלפיות|מנדטים|אחוז החסימה|סקר|סקרים|מצביעים|מצביעי|קמפיין|election|elections"],
  security: ["ביטחון", "צה\"ל|צבא|חיילים|חייל|חיילי|לוחמים|מילואים|שב\"כ|מוסד|חמאס|חיזבאללה|איראן|טרור|מחבל|מחבלים|פיגוע|רמטכ\"ל|מלחמה|טיל|טילים|כטב\"ם|רחפן|לבנון|תקיפה|מטען|hamas|hezbollah|iran|idf"],
  oct7: ["7 באוקטובר", "7 באוקטובר|7.10|שבעה באוקטובר|השבעה באוקטובר|הטבח|טבח|חטופים|חטוף|חטופה|נובה|ועדת חקירה ממלכתית|ועדת חקירה"],
  territories: ["עזה והשטחים", "עזה|עזתים|רצועה|רצועת עזה|הגדה|גדה|גדה המערבית|יהודה ושומרון|מתנחלים|מתנחל|התנחלות|התנחלויות|מאחז|מאחזים|פלסטיני*|פלסטינ|פלסטינים|הרשות הפלסטינית|gaza|west bank"],
  law: ["משפט ופלילים", "בג\"ץ|בית המשפט|ביהמ\"ש|בית משפט|העליון|שופט|שופטת|שופטים|היועמ\"שית|יועמ\"שית|פרקליטות|כתב אישום|משטרה|מעצר|נעצר|נעצרו|חשוד|חשודים|חשד|רצח|נרצח|נרצחה|הורשע|עתירה|תביעה|תובע|תובעת|עבריינים|אלימות|התעללות"],
  economy: ["כלכלה", "כלכלה|כלכלי|כלכלית|אוצר|מס|מס הכנסה|מיסים|מסים|מיסוי|מע\"מ|ריבית|בנק|בנקים|בנק ישראל|תקציב|בורסה|מניות|מדד|אינפלציה|שכר|מחירים|מחירי|יוקר המחיה|נדל\"ן|דירה|דירות|משכנתא|מיליארד|עסקה|השקעות|השקעה|דולר|economy"],
  religion: ["דת וחרדים", "חרדי|חרדים|חרדית|חרדיות|יהדות התורה|ש\"ס|דגל התורה|אגודת ישראל|רב|רבנים|רבנות|שבת|גיוס|פטור מגיוס|חוק הגיוס|השתמטות|ישיבה|ישיבות|חנוכה|כשרות|כותל|כנסיות|כנסייה"],
  arabs: ["החברה הערבית", "חברה הערבית|החברה הערבית|חברה ערבית|ערבים|ערבי|ערבית|המגזר הערבי|רע\"מ|בל\"ד|חד\"ש|תע\"ל|הרשימה המשותפת|מנסור עבאס|בדואי|בדואים"],
  media: ["תקשורת", "ערוץ 14|ערוץ 12|ערוץ 13|כאן 11|עיתונאי|עיתונאית|עיתונאים|עיתונות|תקשורת|ינון מגל|עמית סגל|תאגיד השידור|ניו יורק טיימס|פודקאסט"],
  world: ["עולם", "ארה\"ב|טראמפ|הבית הלבן|וושינגטון|אירופה|האיחוד האירופי|גרמניה|צרפת|בריטניה|רוסיה|אוקראינה|סין|או\"ם|סוריה|טורקיה|מצרים|ירדן|סעודיה|פוטין|זלנסקי|שגריר|trump|europe|ukraine|russia"],
  society: ["חברה", "גזענות|גזעני|גזענית|להט\"ב|להט\"בים|מחאה|הפגנה|הפגנות|מפגינים|חינוך|בית ספר|תלמידים|תלמיד|מורים|מורה|גן ילדים|גני ילדים|מעונות|רווחה|נשים|אנטישמיות|עולים|אתיופים"],
  city: ["עיר ותחבורה", "תחבורה|תחבורה ציבורית|רכבת|אוטובוס|אוטובוסים|כביש|כבישים|נתיב|פקקים|תאונה|תאונת דרכים|תאונת|עירייה|עיריית|ראש העיר|טיילת|קניון|רכב|מטרו|נתב\"ג|טיסה|טיסות"],
  weather: ["מזג אוויר", "מזג אוויר|מזג האוויר|שלג|חרמון|גשם|גשמים|גשום|סופה|שיטפון|שיטפונות|תחזית|שרב|הצפות"],
  culture: ["תרבות ובידור", "סרט|סרטים|סדרה|סדרת|מוזיקה|זמר|זמרת|שחקן|שחקנית|הופעה|תיאטרון|ספר|ספרה|ספרו|אמן|אמנות|צלם|פסטיבל|קולנוע|טלוויזיה|תערוכה|ריאליטי|אלבום|נטפליקס"],
  sport: ["ספורט", "ספורט|כדורגל|כדורסל|נבחרת|הפועל|מכבי|בית\"ר|ליגה|ליגת האלופות|מאמן|מונדיאל|אולימפי*|אליפות|גביע|nba|שער ניצחון|אלופות|שמינייה|יובנטוס|ריאל מדריד|ברצלונה|מנצ'סטר|הלאנד|קבוצות"],
  health: ["בריאות", "בריאות|משרד הבריאות|בית חולים|בתי חולים|ביה\"ח|רופא|רופאה|רופאים|אחיות|מחלה|מחלות|חיסון|חיסונים|סרטן|תרופה|תרופות|שפעת|חצבת|מטופלים|הרזיה"],
  tech: ["הייטק ומדע", "הייטק|סייבר|סטארטאפ|סטארט-אפ|יוניקורן|יוניקורנים|בינה מלאכותית|ai|טכנולוגיה|גוגל|אפל|אנבידיה|חלל|תחנת החלל|מדע|מדענים|מחקר|חוקרים|מאסק|openai"],
  personal: ["אישי והומור", ""], // only Claude uses this one: jokes, small talk and personal posts
  other: ["אחר", ""], // the text does not say what it is about
};

const fold = (x) => String(x ?? "").toLowerCase().replace(/[״“”]/g, '"').replace(/[׳‘’]/g, "'").replace(/יי+/g, "י").replace(/וו+/g, "ו");
const escapeRe = (x) => x.replace(/[.*+?^$()|{}[\]\\/]/g, "\\$&");
function testOf(words) {
  const list = words.split("|").filter(Boolean).map((w) => (w.endsWith("*") ? escapeRe(fold(w.slice(0, -1))) + "\\p{L}*" : escapeRe(fold(w))));
  return new RegExp(`(?<![\\p{L}\\p{N}])[והבלמשכ]{0,3}(?:${list.join("|")})(?![\\p{L}\\p{N}])`, "gu");
}

async function loadTags(db) {
  const coll = db.raw.collection("tags");
  if (!(await coll.findOne({ fixed: true }))) await coll.bulkWrite(Object.entries(DEFAULTS).map(([_id, [label, words]], order) => (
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
