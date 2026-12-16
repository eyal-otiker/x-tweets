// A summary of the tweets one update added, written by Claude after reading them, in Hebrew.
// The website shows the newest at the top of the page; MongoDB deletes each after retentionDays.
//   node scripts/save-summary.js --new 76 < text
// The text: one line for each main topic, each starting with "- ". A line without "- " is shown
// as a short opening sentence.
const fs = require("fs");
const { openAppDb } = require("../src/db");

const db = openAppDb();

async function main() {
  const at = process.argv.indexOf("--new");
  const newCount = Number(process.argv[at + 1]);
  if (at < 0 || !Number.isInteger(newCount) || newCount < 0) throw new Error("Give the number of new tweets: --new <number>");
  const lines = fs.readFileSync(0, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error("No summary given");
  if (lines.length > 12 || lines.some((l) => l.length > 400)) throw new Error("Keep it short: at most 12 lines of up to 400 characters");
  await db.init();
  await db.raw.collection("summaries").insertOne({ savedAt: new Date(), newCount, lines });
  console.log(`Summary saved (${lines.length} lines, ${newCount} new tweets)`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
