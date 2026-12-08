// Up to 100 tweets, at most 2 per account so that more accounts appear. State is kept on window
// so collection can continue with: await window.__collect()
window.__p ??= new Map(); window.__a ??= {}; window.__s ??= new Set();
const grab = () => document.querySelectorAll('article[data-testid="tweet"]').forEach((a) => {
  const t = a.querySelector('time');
  const m = (t?.closest('a')?.getAttribute('href') || '').match(/^\/(\w+)\/status\/(\d+)/);
  if (!m || window.__s.has(m[2])) return;
  window.__s.add(m[2]);
  if (window.__p.size >= 100 || (window.__a[m[1]] || 0) >= 2) return;
  window.__a[m[1]] = (window.__a[m[1]] || 0) + 1;
  const label = a.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || '';
  const n = (w) => Number((label.match(new RegExp('([\\d,]+) ' + w)) || [0, '0'])[1].replace(/,/g, ''));
  window.__p.set(m[2], JSON.stringify([m[2], m[1],
    (a.querySelector('[data-testid="User-Name"] a')?.innerText || m[1]).trim(),
    t.getAttribute('datetime').slice(0, 19) + 'Z',
    (a.querySelector('[data-testid="socialContext"]')?.innerText || '').replace(/ reposted$/, ''),
    (a.querySelector('[data-testid="tweetText"]')?.innerText || '').replace(/\s+/g, ' ').slice(0, 280),
    n('repl'), n('repost'), n('like'), n('view'),
    a.querySelector('[data-testid="tweetPhoto"],[data-testid="videoPlayer"]') ? 1 : 0]));
});
window.__collect = async () => {
  for (let i = 0; i < 25 && window.__p.size < 100; i++) { grab(); window.scrollBy(0, 900); await new Promise((r) => setTimeout(r, 1000)); }
  grab();
  window.__o = [...window.__p.values()].join('\n');
  return window.__p.size + ' posts from ' + Object.keys(window.__a).length + ' accounts, ' + window.__o.length + ' chars';
};
await window.__collect()
