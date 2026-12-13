// How one tweet or news article looks. The markup is in the <template> elements of index.html;
// this file only fills them in.

// Turn tweet text + entities into safe HTML with links.
function richText(t) {
  let text = t.note_tweet?.text || t.text || "";
  const urls = t.entities?.urls || [];
  let html = esc(text);
  for (const u of urls) {
    const isMedia = u.media_key || /\/(photo|video)\/\d$/.test(u.expanded_url || "");
    html = html.split(esc(u.url)).join(isMedia ? "" : `<a href="${esc(u.expanded_url)}" target="_blank" rel="noopener">${esc(u.display_url)}</a>`);
  }
  html = html.replace(/(^|\s)@(\w{1,15})/g, '$1<a href="https://x.com/$2" target="_blank" rel="noopener">@$2</a>');
  html = html.replace(/(^|\s)#(\w+)/g, '$1<a href="https://x.com/hashtag/$2" target="_blank" rel="noopener">#$2</a>');
  return html.trim();
}

const user = (id) => store.users[id] || { name: "Unknown", username: "i", profile_image_url: "" };
const refOf = (t, type) => t.referenced_tweets?.find((r) => r.type === type);
const isRt = (t) => !!refOf(t, "retweeted") || !!t._repostedBy;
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
function fillMedia(box, t) {
  const list = (t.attachments?.media_keys || []).map((k) => store.media[k]).filter(Boolean)
    .map((m) => ({ src: m.url || m.preview_image_url, alt: m.alt_text || m.type, video: m.type !== "photo" }));
  if (!list.length && t._picture) list.push({ src: t._picture, alt: t._video ? "video" : "photo", video: t._video });
  if (!list.length) { box.remove(); return false; }
  for (const m of list) {
    const [link] = fromTemplate("mediaTpl");
    link.href = `https://x.com/i/status/${t.id}`;
    link.classList.toggle("video", !!m.video);
    link.firstElementChild.src = m.src;
    link.firstElementChild.alt = m.alt;
    box.append(link);
  }
  return true;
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

function tweetCard(t) {
  if (t._news) return newsCard(t);
  const [card, part] = fromTemplate("tweetTpl");
  let shown = t, rtBy = null;
  const rt = refOf(t, "retweeted");
  if (rt && store.tweets[rt.id]) { shown = store.tweets[rt.id]; rtBy = user(t.author_id); }
  const u = user(shown.author_id);
  const q = refOf(shown, "quoted");
  const quoted = q && store.tweets[q.id];
  const m = shown.public_metrics || {};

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
  const pictures = fillMedia(part("media"), shown);
  if (keepIf(part("mediaLink"), shown._hasMedia && !pictures)) part("mediaLink").firstElementChild.href = `https://x.com/i/status/${shown.id}`;

  if (keepIf(part("quote"), quoted)) {
    const qu = user(quoted.author_id);
    part("quoteName").textContent = qu.name;
    part("quoteHandle").textContent = "@" + qu.username;
    part("quoteText").innerHTML = richText(quoted);
    fillMedia(part("quoteMedia"), quoted);
  }

  fillTags(part("tags"), shown);
  part("replies").textContent = fmtNum(m.reply_count);
  part("reposts").textContent = fmtNum(m.retweet_count);
  part("likes").textContent = fmtNum(m.like_count);
  if (keepIf(part("viewsBox"), m.impression_count)) part("views").textContent = fmtNum(m.impression_count);
  part("link").href = `https://x.com/${u.username}/status/${shown.id}`;
  return card;
}
