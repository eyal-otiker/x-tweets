// Opens the page, then checks for new tweets and news every minute.
(async () => {
  const s = await status();
  await load();
  loadNews().then(() => { known = new Set(everything.map((i) => i.t.id)); });
  if (s.signedIn && new URLSearchParams(location.search).has("synced")) {
    history.replaceState(null, "", "/"); doSync();
  }
  // Show tweets from automatic updates without reloading the page.
  setInterval(async () => {
    try {
      await status();
      await load();
      await loadNews();
      render(); // moves items that just passed 24 hours
    } catch { /* server stopped; try again next minute */ }
  }, 60 * 1000);
})();
