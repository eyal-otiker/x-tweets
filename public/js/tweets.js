// How one tweet or news article looks. The markup is in the <template> elements of index.html;
// this file only fills them in.

const link = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`;

// Web addresses written in the text, as links. Tweets collected before links were saved whole
// have "https:// " with a space; that is joined again.
function linkAddresses(text) {
  text = text.replace(/(https?:\/\/) (?=[\w-]+\.)/g, "$1");
  let html = "", last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>…]+/g)) {
    const url = m[0].replace(/[.,;:!?)\]״]+$/, ""); // punctuation after the address
    const label = url.replace(/^https?:\/\/(www\.)?/, "");
    html += esc(text.slice(last, m.index)) + link(url, label.length > 45 ? label.slice(0, 44) + "…" : label);
    last = m.index + url.length;
  }
  return html + esc(text.slice(last));
}

// Turn tweet text + entities into safe HTML with links. Tweets from the X API list their links
// (entities); tweets collected from the browser have the addresses in the text.
function richText(t) {
  const text = t.note_tweet?.text || t.text || "";
  const urls = t.entities?.urls || [];
  let html = urls.length ? esc(text) : linkAddresses(text);
  for (const u of urls) {
    const isMedia = u.media_key || /\/(photo|video)\/\d$/.test(u.expanded_url || "");
    html = html.split(esc(u.url)).join(isMedia ? "" : link(u.expanded_url, u.display_url));
  }
  html = html.replace(/(^|\s)@(\w{1,15})/g, '$1<a href="https://x.com/$2" target="_blank" rel="noopener">@$2</a>');
  // \p{L}: hashtags in Hebrew too.
  html = html.replace(/(^|\s)#([\p{L}\p{N}_]+)/gu, '$1<a href="https://x.com/hashtag/$2" target="_blank" rel="noopener">#$2</a>');
  return html.trim();
}

const user = (id) => store.users[id] || { name: "Unknown", username: "i", profile_image_url: "" };
const refOf = (t, type) => t.referenced_tweets?.find((r) => r.type === type);
const shownOf = (t) => store.tweets[refOf(t, "retweeted")?.id] || t;
const isReply = (t) => !!refOf(t, "replied_to");

// A copy of a <template> from index.html, and a way to find its parts by their data-part name.
function fromTemplate(id) {
  const el = $(id).content.firstElementChild.cloneNode(true);
  return [el, (name) => el.querySelector(`[data-part="${name}"]`)];
}

// Keeps a part only when the tweet has it. Returns whether it was kept.
const keepIf = (el, yes) => { if (!yes) el.remove(); return !!yes; };

// The profile photo, or the first letter of the name when there is none.
function fillAvatar(part, u) {
  if (u.profile_image_url) { part("photo").src = u.profile_image_url; part("initial").remove(); }
  else { part("initial").textContent = [...(u.name || "?")][0]; part("photo").remove(); }
}

// Photos from the X API, or the one picture saved from the browser. Returns whether there is any.
// A quoted tweet saved without its own id (_xId) opens and plays through the tweet that quotes it.
function fillMedia(box, t) {
  const list = (t.attachments?.media_keys || []).map((k) => store.media[k]).filter(Boolean)
    .map((m) => ({ src: m.url || m.preview_image_url, alt: m.alt_text || m.type, video: m.type !== "photo" }));
  if (!list.length && t._picture) list.push({ src: t._picture, alt: t._video ? "video" : "photo", video: t._video });
  if (!list.length) { box.remove(); return false; }
  for (const m of list) {
    const [link] = fromTemplate("mediaTpl");
    link.href = `https://x.com/i/status/${t._xId || t.id}`;
    link.classList.toggle("video", !!m.video);
    if (m.video) link.onclick = (e) => { e.preventDefault(); playVideo(box, t._xId || t.id, link.href); };
    link.firstElementChild.src = m.src;
    link.firstElementChild.alt = m.alt;
    box.append(link);
  }
  return true;
}

// X does not give the video file itself, so a video plays in X's own embedded tweet, in place of
// its picture. X's script is loaded only when you first play a video.
let xWidgets = null;
function loadXWidgets() {
  xWidgets ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://platform.twitter.com/widgets.js";
    s.onload = () => window.twttr.ready(resolve);
    s.onerror = () => { xWidgets = null; reject(new Error("X's player could not be loaded")); };
    document.head.append(s);
  });
  return xWidgets;
}
// X's embedded tweet shows the name and text again, so while it is open the card hides its own
// copy (the class "playing" in style.css). A video in a quoted tweet hides only the quote's name
// and text, since the player is inside the quote. "Close video" brings the card back as it was.
async function playVideo(box, id, url) {
  const card = box.closest(".quote") || box.closest(".tweet");
  const player = document.createElement("div");
  player.className = "player";
  player.innerHTML = '<span class="player-msg">Loading the video…</span>';
  const close = document.createElement("button");
  close.className = "player-close";
  close.textContent = "✕ Close video";
  close.onclick = () => { player.replaceWith(box); card.classList.remove("playing"); };
  box.replaceWith(player);
  try {
    await loadXWidgets();
    const theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    // dnt: asks X not to use this for personalizing ads.
    const embed = await twttr.widgets.createTweet(id, player, { theme, conversation: "none", dnt: true, align: "center" });
    if (!embed) throw new Error("X did not show this tweet");
    player.querySelector(".player-msg").remove();
    card.classList.add("playing");
  } catch (e) {
    player.querySelector(".player-msg").innerHTML = `${esc(e.message)}. <a href="${esc(url)}" target="_blank" rel="noopener">Watch it on X ↗</a>`;
  }
  player.append(close);
}

// The tags come from tags.js, as HTML.
const fillTags = (part, t) => { part.outerHTML = tagsHtml(t); };

function newsCard(t) {
  const [card, part] = fromTemplate("newsTpl");
  const u = user(t.author_id);
  fillAvatar(part, u);
  part("name").textContent = u.name;
  keepIf(part("fresh"), fresh.has(t.id));
  part("time").textContent = "· " + fmtDate(t.created_at);
  part("title").textContent = t._title;
  part("summary").textContent = t._summary ? "\n" + t._summary : "";
  fillTags(part("tags"), t);
  part("link").href = t.id;
  return card;
}

// A tweet, or the whole thread it belongs to: one card per tweet, joined by a line, as on X.
// When the first one replies to another account's saved tweet, that tweet is shown above it.
function tweetCard(t) {
  if (t._news) return newsCard(t);
  const list = [...(threadOf.get(t.id) || [t])];
  const answered = store.tweets[refOf(shownOf(list[0]), "replied_to")?.id];
  if (answered && !list.includes(answered)) list.unshift(answered);
  if (list.length === 1) return oneTweetCard(t);
  const box = document.createElement("div");
  box.className = "thread";
  box.append(...list.map(oneTweetCard));
  return box;
}

function oneTweetCard(t) {
  const [card, part] = fromTemplate("tweetTpl");
  let shown = t, rtBy = null;
  const rt = refOf(t, "retweeted");
  if (rt && store.tweets[rt.id]) { shown = store.tweets[rt.id]; rtBy = user(t.author_id); }
  const u = user(shown.author_id);
  const q = refOf(shown, "quoted");
  const quoted = q && store.tweets[q.id];

  fillAvatar(part, u);
  const reposter = shown._repostedBy || rtBy?.name;
  if (keepIf(part("repost"), reposter)) part("reposter").textContent = reposter;
  part("name").textContent = u.name;
  part("handle").textContent = "@" + u.username;
  part("time").textContent = "· " + fmtDate(shown.created_at);
  keepIf(part("fresh"), fresh.has(t.id));
  keepIf(part("follows"), followerSet.has(t.author_id));
  keepIf(part("reply"), isReply(shown));
  part("text").innerHTML = richText(shown);
  // A long tweet saved before its whole text could be collected: the rest is on X.
  if (shown._cut) part("text").insertAdjacentHTML("beforeend", ` … <a class="read-rest" href="https://x.com/${esc(u.username)}/status/${esc(shown.id)}" target="_blank" rel="noopener">Read the rest on X ↗</a>`);
  const pictures = fillMedia(part("media"), shown);
  if (keepIf(part("mediaLink"), shown._hasMedia && !pictures)) part("mediaLink").firstElementChild.href = `https://x.com/i/status/${shown.id}`;

  if (keepIf(part("quote"), quoted)) {
    const qu = user(quoted.author_id);
    part("quoteName").textContent = qu.name;
    part("quoteHandle").innerHTML = link(quoted._xId ? `https://x.com/${qu.username}` : `https://x.com/${qu.username}/status/${quoted.id}`, "@" + qu.username);
    if (quoted.created_at) part("quoteHandle").insertAdjacentText("beforeend", " · " + fmtDate(quoted.created_at));
    part("quoteText").innerHTML = richText(quoted);
    fillMedia(part("quoteMedia"), quoted);
  }

  fillTags(part("tags"), shown);
  part("link").href = `https://x.com/${u.username}/status/${shown.id}`;
  return card;
}
