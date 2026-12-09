// What happens when you click a button or change a filter.
const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
function act(name, key) {
  if (name === "time") f.hours = Number(key);
  else if (name === "day") f.day = key;
  else if (name === "tag") f.tags = toggle(f.tags, key);
  else if (name === "moreTags") { allTags = !allTags; return render(); }
  else if (name === "delTag") { myTopics = myTopics.filter((w) => "w:" + w !== key); f.tags = f.tags.filter((x) => x !== key); localStorage.setItem("myTopics", JSON.stringify(myTopics)); }
  else if (name === "pick") f.picked = toggle(f.picked, key);
  else if (name === "favOnly") f.favOnly = !f.favOnly;
  else if (name === "fav") { favorites.has(key) ? favorites.delete(key) : favorites.add(key); hidden.delete(key); }
  else if (name === "hide") { hidden.has(key) ? hidden.delete(key) : hidden.add(key); favorites.delete(key); f.picked = f.picked.filter((k) => k !== key); }
  else if (name === "clear-q") { f.q = ""; $("q").value = ""; }
  else if (name === "clear-likes") f.minLikes = 0;
  else if (name === "clear-check") f[key] = false;
  else if (name === "clear") { f = { ...DEFAULTS, sort: f.sort, find: f.find }; $("q").value = ""; }
  limit = 50; persist(); render();
}

$("syncBtn").onclick = doSync;
$("claudeBtn").onclick = async () => {
  const b = $("claudeBtn"); b.disabled = true;
  try {
    const r = await fetch("/api/update-tweets", { method: "POST" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    toast("Claude is opening in a new window. Approve its requests there; new tweets will appear here when it finishes.", 15000);
  } catch (e) { toast(e.message, 10000); }
  b.disabled = false;
};
$("logoutBtn").onclick = async () => { await fetch("/logout", { method: "POST" }); status(); };
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) act(b.dataset.act, b.dataset.key);
});
// Favorites and hidden accounts are shared by both pages, also when both are open.
addEventListener("storage", (e) => {
  if (!["favorites", "hidden", "myTopics"].includes(e.key)) return;
  myTopics = saved("myTopics", []);
  favorites = new Set(saved("favorites", [])); hidden = new Set(saved("hidden", []));
  render();
});
$("addTopic").onsubmit = (e) => {
  e.preventDefault();
  const w = $("newTopic").value.trim().replace(/\s+/g, " ");
  if (!w) return;
  if (!myTopics.includes(w)) { myTopics.push(w); localStorage.setItem("myTopics", JSON.stringify(myTopics)); }
  $("newTopic").value = "";
  if (!f.tags.includes("w:" + w)) act("tag", "w:" + w); else render();
};
$("favOnly").onclick = () => act("favOnly");
$("q").oninput = () => { f.q = $("q").value; limit = 50; render(); };
$("findSource").oninput = () => { f.find = $("findSource").value; render(); };
for (const k in CHECKS) $(k).onchange = () => { f[k] = $(k).checked; limit = 50; persist(); render(); };
$("time").onchange = () => act(ARCHIVE ? "day" : "time", $("time").value);
$("minLikes").onchange = () => { f.minLikes = Number($("minLikes").value); limit = 50; persist(); render(); };
$("sort").onchange = () => { f.sort = $("sort").value; limit = 50; persist(); render(); };
$("feed").onclick = (e) => { if (e.target.id === "more") { limit += 50; render(); } };
