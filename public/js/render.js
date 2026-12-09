// Drawing the page: the feed, the account list and the active filters.
// Everything except the choice of accounts, so the account list can show counts.
function matching() {
  const words = fold(f.q).split(/\s+/).filter(Boolean), since = f.hours ? Date.now() - f.hours * 3600e3 : 0;
  return items.filter((i) =>
    i.time >= since && (!f.day || i.day === f.day) && words.every((w) => i.text.includes(w)) &&
    (!f.tags.length || f.tags.some((x) => hasTag(i, x))) &&
    (!f.minLikes || i.likes >= f.minLikes) &&
    (!f.hideRts || !isRt(i.t)) && (!f.hideReplies || !isReply(i.shown)) &&
    (!f.onlyMedia || i.shown._hasMedia || i.shown.attachments?.media_keys?.length) &&
    (!f.onlyFollowers || followerSet.has(i.t.author_id)));
}

function ordered(list) {
  const newest = (a, b) => b.time - a.time;
  if (f.sort === "old") return list.sort((a, b) => a.time - b.time);
  if (f.sort in { likes: 1, replies: 1, views: 1 }) return list.sort((a, b) => b[f.sort] - a[f.sort] || newest(a, b));
  list.sort(newest);
  if (f.sort !== "mix") return list;
  // Balanced mix: one news article after every three tweets, each newest first.
  const tweets = list.filter((i) => !i.news), news = list.filter((i) => i.news), out = [];
  while (tweets.length || news.length) out.push(...tweets.splice(0, 3), ...news.splice(0, 1));
  return out;
}

// Redrawing an unchanged list would close it while it is open.
function setOptions(select, options, value) {
  const html = options.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join("");
  if (select.dataset.html !== html) { select.innerHTML = html; select.dataset.html = html; }
  select.value = value;
}

const avatar = (u) => u.profile_image_url ? `<img class="av" loading="lazy" src="${esc(u.profile_image_url)}" alt="">`
  : `<span class="av ph" aria-hidden="true">${esc([...(u.name || "?")][0])}</span>`;

function renderSources(base) {
  const counts = new Map();
  for (const i of base) for (const k of i.keys) counts.set(k, (counts.get(k) || 0) + 1);
  const find = norm(f.find).trim();
  const row = (x) => {
    const name = x.user.name, on = f.picked.includes(x.key), off = hidden.has(x.key), fav = favorites.has(x.key), k = esc(x.key);
    return `<div class="source ${on ? "on" : ""} ${off ? "off" : ""}">
      <button class="star" data-act="fav" data-key="${k}" aria-pressed="${fav}" aria-label="Favorite ${esc(name)}" title="Favorite">${fav ? "★" : "☆"}</button>
      <button class="author-btn" data-act="pick" data-key="${k}" aria-pressed="${on}" title="${esc(name)}">${avatar(x.user)}<span class="nm" dir="auto">${esc(name)}</span><span class="n">${counts.get(x.key) || 0}</span></button>
      <button class="hide" data-act="hide" data-key="${k}" aria-label="${off ? "Show" : "Hide"} ${esc(name)}" title="${off ? "Show again" : "Hide from the list"}">${off ? "Show" : "Hide"}</button>
    </div>`;
  };
  const list = [...sources.values()]
    .filter((x) => (!find || norm(x.user.name + " " + (x.user.username || "")).includes(find)) && (counts.get(x.key) || f.picked.includes(x.key) || favorites.has(x.key) || hidden.has(x.key)))
    .sort((a, b) => (counts.get(b.key) || 0) - (counts.get(a.key) || 0) || a.user.name.localeCompare(b.user.name));
  const group = (title, xs) => (xs.length ? `<h3>${title} (${xs.length})</h3>` + xs.map(row).join("") : "");
  const open = list.filter((x) => !hidden.has(x.key));
  const box = $("authors"), top = box.scrollTop;
  box.innerHTML = group("Favorites", open.filter((x) => favorites.has(x.key))) + group("Accounts", open.filter((x) => !favorites.has(x.key))) + group("Hidden", list.filter((x) => hidden.has(x.key))) || '<span class="me">No accounts found</span>';
  box.scrollTop = top;
}

function renderActive() {
  const c = [];
  if (f.q.trim()) c.push(["clear-q", "", "Search: " + f.q.trim()]);
  if (f.day) c.push(["day", "", dayName(f.day)]);
  if (f.hours) c.push(["time", 0, "Last " + TIMES.find(([h]) => h === f.hours)[1]]);
  for (const x of f.tags) c.push(["tag", x, tagName(x)]);
  if (f.minLikes) c.push(["clear-likes", "", f.minLikes + "+ likes"]);
  for (const k in CHECKS) if (f[k]) c.push(["clear-check", k, CHECKS[k]]);
  if (f.favOnly) c.push(["favOnly", "", "Favorites"]);
  for (const k of f.picked) c.push(["pick", k, sources.get(k)?.user.name || k.replace(/^name:/, "")]);
  $("active").innerHTML = c.map(([act, key, label]) => `<button class="chip" data-act="${act}" data-key="${esc(key)}" aria-label="Remove filter ${esc(label)}">${esc(label)} ✕</button>`).join("") +
    (c.length ? '<button class="chip" data-act="clear">Clear all</button>' : "");
}

function render() {
  if (!store) return;
  const focus = document.activeElement?.dataset?.act && { ...document.activeElement.dataset, box: document.activeElement.closest("[id]:not(button)")?.id };

  const edge = Date.now() - LIVE_MS;
  items = everything.filter((i) => (ARCHIVE ? i.time < edge : i.time >= edge));

  // These two need data that only the X API provides.
  $("followersRow").hidden = !store.followerIds.length;
  $("repliesRow").hidden = !items.some((i) => isReply(i.shown));
  if ($("followersRow").hidden) f.onlyFollowers = false;
  if ($("repliesRow").hidden) f.hideReplies = false;

  if (document.activeElement !== $("q")) $("q").value = f.q;
  for (const k in CHECKS) $(k).checked = f[k];
  $("minLikes").value = f.minLikes;
  $("sort").value = f.sort;
  $("favOnly").setAttribute("aria-pressed", f.favOnly);
  if (ARCHIVE) {
    const days = [...new Set(items.map((i) => i.day))].sort().reverse();
    if (f.day && !days.includes(f.day)) f.day = ""; // that day has been deleted
    setOptions($("time"), [["", "All days"], ...days.map((d) => [d, dayName(d)])], f.day);
  } else setOptions($("time"), TIMES.map(([h, label]) => [h, label]), f.hours);
  renderTags();

  const base = matching();
  const list = ordered(base.filter((i) =>
    (f.picked.length ? i.keys.some((k) => f.picked.includes(k)) : !i.keys.some((k) => hidden.has(k))) &&
    (!f.favOnly || i.keys.some((k) => favorites.has(k)))));
  renderSources(base);
  renderActive();

  const news = items.filter((i) => i.news).length;
  $("sTotal").textContent = items.length - news;
  $("sNews").textContent = news;
  $("sShown").textContent = list.length;
  $("sAuthors").textContent = new Set(items.flatMap((i) => i.keys)).size;
  $("sFollowers").textContent = store.followerIds.length;
  $("lastSync").textContent = store.lastSync ? "Tweets last updated " + fmtDate(store.lastSync) : "";

  const feed = $("feed");
  if (!items.length) feed.innerHTML = ARCHIVE ? '<div class="empty">The archive is empty. Tweets and news move here 24 hours after they were posted.</div>'
    : '<div class="empty">Nothing from the last 24 hours.<br>Click <b>Update tweets</b> to get new tweets. Older ones are in the <a href="/archive">Archive</a>.</div>';
  else if (!list.length) feed.innerHTML = `<div class="empty">${f.favOnly && !favorites.size ? "You have no favorites yet. Click ☆ next to an account to add one." : "Nothing matches your filters."}</div>`;
  else {
    feed.replaceChildren(...list.slice(0, limit).map((i) => tweetCard(i.t)));
    if (list.length > limit) feed.insertAdjacentHTML("beforeend", `<button class="more" id="more">Show more (${list.length - limit} left)</button>`);
  }

  // Redrawing replaces the buttons, so give keyboard focus back to the same one.
  if (focus?.box) [...document.querySelectorAll("#" + focus.box + " [data-act]")].find((b) => b.dataset.act === focus.act && b.dataset.key === focus.key)?.focus({ preventScroll: true });
}
