# My X Feed

A local website that downloads the tweets in your X home feed (from the accounts you follow), saves them on your computer, and lets you search and filter them. You can also show only tweets from people who follow you back.

Tweets are stored in MongoDB on this computer (`mongodb://127.0.0.1:27017`, database `x_tweets`). MongoDB deletes each tweet 7 days after it was saved. To change the 7 days, set `retentionDays` in `config.json` and restart the website.

First time on a new computer: install MongoDB Community Server, then run `npm install`.

## Free: update with Claude

1. Run `node start-website.js` and open http://127.0.0.1:3000.
2. With Chrome open and signed in to X, click **Update tweets** on the website. It opens Claude Code in a new window and starts the update; approve its requests there. Or open Claude Code in this folder yourself and type **update my tweets**.

Each update adds up to 100 recent tweets from your Following tab, at most 2 per account. Accounts that have not posted recently will not appear. No X API key is needed, so skip the steps below.

## Starts with Windows

The shortcut **My X Feed** in the Windows Startup folder runs the website in the background when you sign in. To turn it off, open Task Manager → Startup apps → My X Feed → Disable, or delete the shortcut (Win+R, `shell:startup`). Messages are in `data/server.log` and `data/server-error.log`.

## Choosing a time

The page (http://127.0.0.1:3000) shows the last 24 hours at first and updates by itself. Use **Time** to see the last 1, 3 or 12 hours, one day, or **All saved** until items are deleted. The old address http://127.0.0.1:3000/archive opens the page with **All saved**.

## Tags

Every tweet and article has 1 to 3 tags that say what it is about. Claude tags tweets by reading them during each update; news is tagged by keywords. All tags are stored in MongoDB, in the `tags` collection; changes there appear on the website within a minute, without a restart. `src/default-tags.json` has only the starting list for a new computer. When at least 3 new tweets share a subject that has no tag, Claude adds one (up to 3 per update). The starting tags stay; an added tag is deleted after 7 days without new tweets (`retentionDays`). Names and words that many people are using now are added as tags automatically. Click a tag to filter by it. The most used tags are shown first; click **More tags** to see the rest.

## Filters

Search, time, order, and tags are always visible. Open **More filters** for reposts and photos/videos, or **Accounts and news sites** to filter by account. In the account list, click a name to show only that account (you can pick several), ☆ to make it a favorite, and Hide to remove it from the list. "Balanced mix" shows one news article after every three tweets. Choices are remembered in the browser. The site does not show or sort by likes, replies or views: an update reads them only for the tweets it collects, so older tweets would show old numbers.

Tweets and articles about the same story are shown as one card; click **+N more posts on this story** under it to see the rest (`public/js/stories.js`). Items saved since you last looked at the page are marked **new**: the page title shows how many, **N new since your last visit** shows only them, and **Mark all as seen** clears them. Photos and video pictures are shown in the cards for tweets collected from now on.

## Free: automatic news

While the website is open in a browser, it adds new articles from N12 / mako, The Seventh Eye, Ynet, Walla, Globes, Haaretz, Maariv and Zman Israel every 15 minutes (`newsMinutes` in `config.json`, minimum 5). Feeds are listed at the top of `src/news.js`. Articles are deleted after 7 days, like tweets.

# Paid: automatic updates with the X API

## 1. Get an X API key (one time)

1. Go to https://developer.x.com and sign in with your X account.
2. Create a Project and an App. Reading the home timeline needs a **paid** API plan (Basic or higher, or pay-per-use credits). The free plan can't read timelines.
3. In the App, open **User authentication settings** → **Set up**:
   - App permissions: **Read**
   - Type of App: **Native App** (public client, no secret needed) *or* Web App (then also copy the Client Secret)
   - Callback URI: `http://127.0.0.1:3000/callback`
   - Website URL: any URL, for example `https://example.com`
4. Copy the **OAuth 2.0 Client ID** (and the Client Secret if you chose Web App).

## 2. Configure

Copy `config.example.json` to `config.json` and paste your Client ID (and secret, if you have one).

## 3. Run

```
node start-website.js
```

Open http://127.0.0.1:3000, click **Sign in with X**, approve, and the site downloads your feed.
New tweets are added automatically every hour while `node start-website.js` is running and the computer is awake. Click **Get new tweets** to update sooner. Everything is saved in MongoDB.

## Notes

- **Cost:** X bills for each tweet returned. Set a spending limit in the X Developer Console before signing in.
- `autoSyncMinutes` in `config.json` sets how often it updates (`0` = off). `maxPagesPerSync` caps each update at that many pages of 100 tweets; if more were posted since the last update, the older ones are skipped.
- The followers list refreshes at most once a day.

- X only returns about the latest 800 tweets of a home timeline, so run it regularly to avoid gaps.
- If you hit the rate limit, the tweets fetched so far are kept. Wait about 15 minutes and click again.
- `data/tokens.json` holds your sign-in token. Don't share it.
