// Up to 100 tweets, at most 2 per account so that more accounts appear (a whole thread counts as one). State is kept on window
// so collection can continue with: await window.__collect()
window.__p ??= new Map(); window.__a ??= {}; window.__s ??= new Set();
// A tweet that quotes another shows it in a box inside the article. The box is the part that
// holds the second name; everything in it belongs to the quoted tweet, not the outer one.
const quoteBox = (a) => a.querySelectorAll('[data-testid="User-Name"]')[1]?.closest('[role="link"]') || null;
// The first element in "root" matching "sel" that is not inside "skip".
const find = (root, sel, skip) => [...root.querySelectorAll(sel)].find((el) => !skip?.contains(el)) || null;
// The first photo, or a video's still picture, written without "?" (pbs.twimg.com serves
// media/ID.jpg the same as media/ID?format=jpg). "#v" marks a video. 1 = media whose picture
// has not loaded yet, 0 = no media.
const mediaOf = (a, skip) => {
  const video = find(a, '[data-testid="videoPlayer"]', skip);
  const src = find(a, '[data-testid="tweetPhoto"] img', skip)?.src || video?.querySelector('video')?.poster || '';
  const pic = src.match(/^(https:\/\/pbs\.twimg\.com\/[\w\/.-]+)(?:\?format=(\w+))?/);
  if (pic) return pic[1] + (pic[2] ? '.' + pic[2] : '') + (video ? '#v' : '');
  return find(a, '[data-testid="tweetPhoto"]', skip) || video ? 1 : 0;
};
// X shows only the start of a long tweet, with a "Show more" button that opens the rest in place.
const SHOW_MORE = '[data-testid="tweet-text-show-more-link"]';
const expand = async () => {
  const buttons = document.querySelectorAll('article[data-testid="tweet"] button' + SHOW_MORE);
  buttons.forEach((b) => b.click());
  if (buttons.length) await new Promise((r) => setTimeout(r, 800));
};
// The tweet's text. X shows a link in pieces ("https://" and the end are hidden), so each link
// is written back as its whole address.
const textOf = (a, skip) => {
  const el = find(a, '[data-testid="tweetText"]', skip);
  if (!el) return '';
  let text = el.innerText.replace(/\s+/g, ' ');
  for (const link of el.querySelectorAll('a')) {
    const url = link.textContent.replace(/…$/, '');
    if (/^https?:\/\/\S+$/.test(url)) text = text.replace(link.innerText.replace(/\s+/g, ' '), ' ' + url + ' ');
  }
  return text.replace(/\s+/g, ' ').trim();
};
// The quoted tweet's id is not in a link on the page; it is in the data X's page drew the box
// from. Empty when it cannot be found there (the box is still saved, without its own id).
const quotedId = (box) => {
  let f = box[Object.keys(box).find((k) => k.startsWith('__reactFiber'))];
  for (let i = 0; f && i < 30; i++, f = f.return) {
    const p = f.memoizedProps;
    if (p?.quotingTweet && p.tweet?.id_str) return p.tweet.id_str;
  }
  return '';
};
// The tweet this one replies to, from the data X's page drew the article from: its id, and
// whether it is by the same account (the tweet continues the account's own thread).
const replyTo = (a, id) => {
  let f = a[Object.keys(a).find((k) => k.startsWith('__reactFiber'))];
  for (let i = 0; f && i < 30; i++, f = f.return) {
    const t = f.memoizedProps?.tweet;
    if (t?.id_str === id) return { id: t.in_reply_to_status_id_str || 0, own: !!t.in_reply_to_user_id_str && t.in_reply_to_user_id_str === t.user_id_str };
  }
  return { id: 0, own: false };
};
// [id, handle, name, createdAt, text, media] of the quoted tweet, or 0 when there is none.
const quoteOf = (a) => {
  const box = quoteBox(a);
  if (!box) return 0;
  const lines = box.querySelector('[data-testid="User-Name"]').innerText.split('\n').map((s) => s.trim());
  const handle = (lines.find((s) => /^@\w{1,15}$/.test(s)) || '').slice(1);
  if (!handle) return 0;
  return [quotedId(box), handle, lines[0] || handle,
    (box.querySelector('time')?.getAttribute('datetime') || '').slice(0, 19) + 'Z',
    textOf(box).slice(0, 2000), mediaOf(box)];
};
const grab = () => document.querySelectorAll('article[data-testid="tweet"]').forEach((a) => {
  const box = quoteBox(a);
  const t = find(a, 'time', box);
  const m = (t?.closest('a')?.getAttribute('href') || '').match(/^\/(\w+)\/status\/(\d+)/);
  if (!m) return;
  if (window.__s.has(m[2])) {
    // X loads pictures as they scroll into view: add one that was still missing.
    const row = window.__p.get(m[2]) && JSON.parse(window.__p.get(m[2]));
    if (!row) return;
    let changed = false;
    if (row[10] === 1 && typeof mediaOf(a, box) === 'string') { row[10] = mediaOf(a, box); changed = true; }
    if (row[11]?.[5] === 1 && box && typeof mediaOf(box) === 'string') { row[11][5] = mediaOf(box); changed = true; }
    if (changed) window.__p.set(m[2], JSON.stringify(row));
    return;
  }
  window.__s.add(m[2]);
  // A tweet that continues the account's own thread does not count toward its 2 tweets.
  const reply = replyTo(a, m[2]);
  if (window.__p.size >= 100 || (!reply.own && (window.__a[m[1]] || 0) >= 2)) return;
  if (!reply.own) window.__a[m[1]] = (window.__a[m[1]] || 0) + 1;
  const label = a.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || '';
  const n = (w) => Number((label.match(new RegExp('([\\d,]+) ' + w)) || [0, '0'])[1].replace(/,/g, ''));
  window.__p.set(m[2], JSON.stringify([m[2], m[1],
    (a.querySelector('[data-testid="User-Name"] a')?.innerText || m[1]).trim(),
    t.getAttribute('datetime').slice(0, 19) + 'Z',
    (a.querySelector('[data-testid="socialContext"]')?.innerText || '').replace(/ reposted$/, ''),
    // "…" marks a tweet whose rest did not open, or that is longer than 2000 characters.
    textOf(a, box).slice(0, 2000) + (find(a, SHOW_MORE, box) ? '…' : ''),
    n('repl'), n('repost'), n('like'), n('view'),
    mediaOf(a, box), quoteOf(a), reply.id]));
});
window.__collect = async () => {
  for (let i = 0; i < 25 && window.__p.size < 100; i++) { await expand(); grab(); window.scrollBy(0, 900); await new Promise((r) => setTimeout(r, 1000)); }
  await expand(); grab();
  window.__o = [...window.__p.values()].join('\n');
  return window.__p.size + ' posts from ' + Object.keys(window.__a).length + ' accounts, ' + window.__o.length + ' chars';
};
await window.__collect()
