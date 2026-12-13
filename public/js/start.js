// Opens the page, then checks for new tweets and news every minute.
(async () => {
  const s = await status();
  await load();
  loadNews();
  if (s.signedIn && new URLSearchParams(location.search).has("synced")) {
    history.replaceState(null, "", "/"); doSync();
  }
  // Show tweets from automatic updates without reloading the page.
  setInterval(async () => {
    try {
      await status();
      await load();
      await loadNews();
      // Items that have just become older than keepDays leave the page.
      if (store && items.some((i) => i.time < shownSince())) buildItems();
      render(); // so the time filter moves on with the clock
    } catch { /* server stopped; try again next minute */ }
  }, 60 * 1000);
})();
