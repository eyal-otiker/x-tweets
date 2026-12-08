// The paid X API: signing in with OAuth 2.0 (PKCE) and sending requests.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { clientId, clientSecret, dataDir, siteUrl } = require("../config");

const API = "https://api.x.com/2";
const SCOPES = "tweet.read users.read follows.read offline.access";
const REDIRECT_URI = `${siteUrl}/callback`;
const TOKENS_FILE = path.join(dataDir, "tokens.json");

fs.mkdirSync(dataDir, { recursive: true });

const isSignedIn = () => fs.existsSync(TOKENS_FILE);
const signOut = () => fs.rmSync(TOKENS_FILE, { force: true });

// ---------- sign-in ----------
const pending = new Map(); // state -> code_verifier, for sign-ins that have started
const randomText = (bytes) => crypto.randomBytes(bytes).toString("base64url");

// The page on X where you approve the sign-in.
function startSignIn() {
  const state = randomText(16), verifier = randomText(32);
  pending.set(state, verifier);
  return "https://x.com/i/oauth2/authorize?" + new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
}

// X sends you back with a code, which is exchanged for tokens. Returns false if the sign-in is not valid.
async function finishSignIn(state, code) {
  const verifier = pending.get(state);
  if (!verifier || !code) return false;
  pending.delete(state);
  await requestTokens({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: verifier });
  return true;
}

// ---------- tokens ----------
async function requestTokens(params) {
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (clientSecret) headers.Authorization = "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  else params.client_id = clientId;

  const res = await fetch(`${API}/oauth2/token`, { method: "POST", headers, body: new URLSearchParams(params) });
  const body = await res.json();
  if (!res.ok) throw new Error(`Token error ${res.status}: ${JSON.stringify(body)}`);
  const tokens = { ...body, expires_at: Date.now() + (body.expires_in - 60) * 1000 };
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
  return tokens;
}

async function accessToken() {
  if (!isSignedIn()) throw Object.assign(new Error("Not signed in"), { status: 401 });
  let tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, "utf8"));
  if (Date.now() > tokens.expires_at) {
    if (!tokens.refresh_token) throw Object.assign(new Error("Session expired, sign in again"), { status: 401 });
    tokens = await requestTokens({ grant_type: "refresh_token", refresh_token: tokens.refresh_token });
  }
  return tokens.access_token;
}

// ---------- requests ----------
async function xGet(pathname, params = {}) {
  const url = new URL(API + pathname);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body;

  const rateLimited = res.status === 429;
  const reset = res.headers.get("x-rate-limit-reset");
  const message = rateLimited
    ? `X rate limit reached. Try again after ${reset ? new Date(reset * 1000).toLocaleTimeString() : "a few minutes"}.`
    : `X API ${res.status}: ${body.detail || body.title || JSON.stringify(body)}`;
  throw Object.assign(new Error(message), { status: res.status, rateLimited });
}

module.exports = { isSignedIn, startSignIn, finishSignIn, signOut, xGet };
