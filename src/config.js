// All settings: config.json (see config.example.json), with defaults for what is missing.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, ".."); // the project folder
const file = path.join(root, "config.json");
const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const port = Number(process.env.PORT || config.port || 3000);

module.exports = {
  port,
  siteUrl: `http://127.0.0.1:${port}`,
  root,
  dataDir: path.join(root, "data"),

  mongoUrl: config.mongoUrl,
  mongoDatabase: config.mongoDatabase,
  retentionDays: Number(config.retentionDays ?? 7),
  newsMinutes: Math.max(5, Number(config.newsMinutes) || 15),

  // Only for the paid X API
  clientId: process.env.X_CLIENT_ID || config.clientId,
  clientSecret: process.env.X_CLIENT_SECRET || config.clientSecret || "",
  maxPagesPerSync: Number(config.maxPagesPerSync || 1), // 100 tweets per page; X bills per tweet
  autoSyncMinutes: Number(config.autoSyncMinutes ?? 60), // 0 turns automatic updates off
};
