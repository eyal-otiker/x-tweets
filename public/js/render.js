// Drawing the page: the feed, the account list and the active filters.
// Everything except the choice of accounts, so the account list can show counts.
function matching() {
  const words = fold(f.q).split(/\s+/).filter(Boolean);
  return items.filter((i) =>
    (f.newOnly ? fresh.has(i.t.id) : inTime(i)) && words.every((w) => i.text.includes(w)) &&
    (!f.tags.length || f.tags.some((x) => hasTag(i, x))));
}

function ordered(list) {
  const newest = (a, b) => b.time - a.time;
  if (f.sort === "old") return list.sort((a, b) => a.time - b.time);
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
  if (f.newOnly) c.push(["newOnly", "", "New only"]);
  if (f.q.trim()) c.push(["clear-q", "", "Search: " + f.q.trim()]);
  if (f.time !== DEFAULTS.time && !f.newOnly) c.push(["time", DEFAULTS.time, timeName(f.time)]);
  for (const x of f.tags) c.push(["tag", x, tagName(x)]);
  if (f.favOnly) c.push(["favOnly", "", "Favorites"]);
  for (const k of f.picked) c.push(["pick", k, sources.get(k)?.user.name || k.replace(/^name:/, "")]);
  // New items since your last visit: a button that shows only them, and one that marks them seen.
  const newChip = fresh.size && !f.newOnly
    ? `<button class="chip fresh-chip" data-act="newOnly" data-key="">${fresh.size} new since your last visit</button>` : "";
  const seenChip = fresh.size ? '<button class="chip" data-act="seen" data-key="">Mark all as seen</button>' : "";
  $("active").innerHTML = newChip + c.map(([act, key, label]) => `<button class="chip" data-act="${act}" data-key="${esc(key)}" aria-label="Remove filter ${esc(label)}">${esc(label)} ✕</button>`).join("") +
    (c.length ? '<button class="chip" data-act="clear" data-key="">Clear all</button>' : "") + seenChip;
  document.title = fresh.size ? `(${fresh.size}) My X Feed` : "My X Feed";
}

// One post, or the first post of a story with a button that opens the others under it.
function storyCard({ lead, all }) {
  const card = tweetCard(lead.t);
  card.dataset.story = lead.t.id;
  if (all.length === 1) return card;
  const box = document.createElement("div"), id = lead.t.id, open = openStories.has(id), more = all.length - 1;
  box.className = "story";
  box.dataset.story = id;
  box.append(card);
  const label = open ? "Hide the other posts" : `+${more} more ${more === 1 ? "post" : "posts"} on this story`;
  box.insertAdjacentHTML("beforeend", `<button class="story-toggle" data-act="story" data-key="${esc(id)}" aria-expanded="${open}">${label}</button>`);
  if (open) {
    const rest = document.createElement("div");
    rest.className = "story-rest";
    rest.append(...all.slice(1).map((i) => tweetCard(i.t)));
    box.append(rest);
  }
  return box;
}

// Puts the cards in the feed. A playing video would start over if its card were drawn again,
// so while it is still in the list, that card stays as it is and the others go around it.
function fillFeed(feed, cards) {
  const playing = feed.querySelector(".player")?.closest("#feed > [data-story]");
  const at = playing ? cards.findIndex((c) => c.dataset.story === playing.dataset.story) : -1;
  if (at < 0) return feed.replaceChildren(...cards);
  for (const c of [...feed.children]) if (c !== playing) c.remove();
  playing.before(...cards.slice(0, at));
  playing.after(...cards.slice(at + 1));
}

// Claude's summary of the newest update, in the tooltip of the "ⓘ" button above the feed; earlier
// ones fold away under it.
function renderSummary() {
  const list = store.summaries || [];
  $("summary").hidden = !list.length;
  if (!list.length) return;
  const one = (s) => {
    const points = s.lines.filter((l) => l.startsWith("- ")).map((l) => `<li>${esc(l.slice(2))}</li>`).join("");
    const opening = s.lines.filter((l) => !l.startsWith("- ")).map((l) => `<p>${esc(l)}</p>`).join("");
    return `<div class="summary-head">סיכום העדכון · <bdi>${esc(fmtDate(s.savedAt))}</bdi> · ${s.newCount} ציוצים חדשים</div>${opening}${points ? `<ul>${points}</ul>` : ""}`;
  };
  const [latest, ...older] = list;
  $("summaryPop").innerHTML = one(latest) + (older.length
    ? `<details><summary>עדכונים קודמים (${older.length})</summary>${older.map((s) => `<div class="summary-old">${one(s)}</div>`).join("")}</details>` : "");
}

function render() {
  if (!store) return;
  const focus = document.activeElement?.dataset?.act && { ...document.activeElement.dataset, box: document.activeElement.closest("[id]:not(button)")?.id };

  if (document.activeElement !== $("q")) $("q").value = f.q;
  $("sort").value = f.sort;
  $("favOnly").setAttribute("aria-pressed", f.favOnly);
  const days = [...new Set(items.map((i) => i.day))].sort().reverse();
  if (isDays(f.time)) { // chosen days that have been deleted are dropped
    const keep = pickedDays(f.time).filter((d) => days.includes(d));
    f.time = keep.length ? "days:" + keep.join(",") : DEFAULTS.time;
  }
  setOptions($("time"), [...TIMES, PICK, ALL], isDays(f.time) ? PICK[0] : f.time);
  // With "Choose days…": a button for each saved day; any of them can be on.
  $("dayPicks").hidden = !isDays(f.time);
  if (isDays(f.time)) $("dayPicks").innerHTML = days.map((d) =>
    `<button class="chip" data-act="day" data-key="${d}" aria-pressed="${pickedDays(f.time).includes(d)}">${esc(dayName(d))}</button>`).join("");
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
  if (!items.length) feed.innerHTML = '<div class="empty">Nothing saved yet.<br>Click <b>Update tweets</b> to get new tweets.</div>';
  else if (!list.length) feed.innerHTML = `<div class="empty">${f.favOnly && !favorites.size ? "You have no favorites yet. Click ☆ next to an account to add one."
    : f.time === "all" ? "Nothing matches your filters." : `Nothing matches your filters in this time (${esc(timeName(f.time))}).<br>Try a longer time.`}</div>`;
  else {
    const stories = groupStories(list);
    fillFeed(feed, stories.slice(0, limit).map(storyCard));
    if (stories.length > limit) feed.insertAdjacentHTML("beforeend", `<button class="more" id="more">Show more (${stories.length - limit} left)</button>`);
  }

  // Redrawing replaces the buttons, so give keyboard focus back to the same one.
  if (focus?.box) [...document.querySelectorAll("#" + focus.box + " [data-act]")].find((b) => b.dataset.act === focus.act && b.dataset.key === focus.key)?.focus({ preventScroll: true });
}
