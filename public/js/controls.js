// What happens when you click a button or change a filter.
const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
// Every action a button can name in data-act. A handler that returns true only redraws the page,
// without saving the filters or going back to the first 50 items.
const actions = {
  // "Choose days…" starts with the newest saved day turned on.
  time: (key) => { f.time = key === PICK[0] ? "days:" + (items.map((i) => i.day).sort().pop() || dayOf(Date.now())) : key; },
  // Turning off the last chosen day goes back to the usual time.
  day: (key) => { const days = toggle(pickedDays(f.time), key).sort(); f.time = days.length ? "days:" + days.join(",") : DEFAULTS.time; },
  tag: (key) => { f.tags = toggle(f.tags, key); },
  moreTags: () => { allTags = !allTags; return true; },
  pick: (key) => { f.picked = toggle(f.picked, key); },
  favOnly: () => { f.favOnly = !f.favOnly; },
  newOnly: () => { f.newOnly = !f.newOnly; },
  seen: () => { markSeen(); f.newOnly = false; },
  story: (key) => { openStories.has(key) ? openStories.delete(key) : openStories.add(key); return true; },
  fav: (key) => { favorites.has(key) ? favorites.delete(key) : favorites.add(key); hidden.delete(key); },
  hide: (key) => { hidden.has(key) ? hidden.delete(key) : hidden.add(key); favorites.delete(key); f.picked = f.picked.filter((k) => k !== key); },
  "clear-q": () => { f.q = ""; $("q").value = ""; },
  clear: () => { f = { ...DEFAULTS, sort: f.sort, find: f.find }; $("q").value = ""; },
};
function act(name, key) {
  const run = actions[name];
  if (!run) return console.warn("Unknown action:", name);
  if (run(key)) return render();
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
  if (!["favorites", "hidden"].includes(e.key)) return;
  favorites = new Set(saved("favorites", [])); hidden = new Set(saved("hidden", []));
  render();
});
$("favOnly").onclick = () => act("favOnly");
$("q").oninput = () => { f.q = $("q").value; limit = 50; render(); };
$("findSource").oninput = () => { f.find = $("findSource").value; render(); };
$("time").onchange = () => act("time", $("time").value);
$("sort").onchange = () => { f.sort = $("sort").value; limit = 50; persist(); render(); };
$("feed").onclick = (e) => { if (e.target.id === "more") { limit += 50; render(); } };
