// Up to 100 tweets, at most 2 per account so that more accounts appear. State is kept on window
// so collection can continue with: await window.__collect()
window.__p ??= new Map(); window.__a ??= {}; window.__s ??= new Set();
// The first photo, or a video's still picture, written without "?" (pbs.twimg.com serves
// media/ID.jpg the same as media/ID?format=jpg). "#v" marks a video. 1 = media whose picture
// has not loaded yet, 0 = no media.
const mediaOf = (a) => {
  const video = a.querySelector('[data-testid="videoPlayer"]');
  const src = a.querySelector('[data-testid="tweetPhoto"] img')?.src || video?.querySelector('video')?.poster || '';
  const pic = src.match(/^(https:\/\/pbs\.twimg\.com\/[\w\/.-]+)(?:\?format=(\w+))?/);
  if (pic) return pic[1] + (pic[2] ? '.' + pic[2] : '') + (video ? '#v' : '');
  return a.querySelector('[data-testid="tweetPhoto"]') || video ? 1 : 0;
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
const textOf = (a) => {
  const el = a.querySelector('[data-testid="tweetText"]');
  if (!el) return '';
  let text = el.innerText.replace(/\s+/g, ' ');
  for (const link of el.querySelectorAll('a')) {
    const url = link.textContent.replace(/…$/, '');
    if (/^https?:\/\/\S+$/.test(url)) text = text.replace(link.innerText.replace(/\s+/g, ' '), ' ' + url + ' ');
  }
  return text.replace(/\s+/g, ' ').trim();
};
const grab = () => document.querySelectorAll('article[data-testid="tweet"]').forEach((a) => {
  const t = a.querySelector('time');
  const m = (t?.closest('a')?.getAttribute('href') || '').match(/^\/(\w+)\/status\/(\d+)/);
  if (!m) return;
  if (window.__s.has(m[2])) {
    // X loads pictures as they scroll into view: add one that was still missing.
    const row = window.__p.get(m[2]) && JSON.parse(window.__p.get(m[2]));
    if (row?.[10] === 1 && typeof mediaOf(a) === 'string') { row[10] = mediaOf(a); window.__p.set(m[2], JSON.stringify(row)); }
    return;
  }
  window.__s.add(m[2]);
  if (window.__p.size >= 100 || (window.__a[m[1]] || 0) >= 2) return;
  window.__a[m[1]] = (window.__a[m[1]] || 0) + 1;
  const label = a.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || '';
  const n = (w) => Number((label.match(new RegExp('([\\d,]+) ' + w)) || [0, '0'])[1].replace(/,/g, ''));
  window.__p.set(m[2], JSON.stringify([m[2], m[1],
    (a.querySelector('[data-testid="User-Name"] a')?.innerText || m[1]).trim(),
    t.getAttribute('datetime').slice(0, 19) + 'Z',
    (a.querySelector('[data-testid="socialContext"]')?.innerText || '').replace(/ reposted$/, ''),
    // "…" marks a tweet whose rest did not open, or that is longer than 2000 characters.
    textOf(a).slice(0, 2000) + (a.querySelector(SHOW_MORE) ? '…' : ''),
    n('repl'), n('repost'), n('like'), n('view'),
    mediaOf(a)]));
});
window.__collect = async () => {
  for (let i = 0; i < 25 && window.__p.size < 100; i++) { await expand(); grab(); window.scrollBy(0, 900); await new Promise((r) => setTimeout(r, 1000)); }
  await expand(); grab();
  window.__o = [...window.__p.values()].join('\n');
  return window.__p.size + ' posts from ' + Object.keys(window.__a).length + ' accounts, ' + window.__o.length + ' chars';
};
await window.__collect()
