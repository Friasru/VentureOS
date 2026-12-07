// One-time YouTube sign-in for VentureOS (OAuth loopback flow with PKCE, for a Google "Desktop app" client).
// Reads YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET from .env.local, opens Google's consent page, and writes the
// resulting YOUTUBE_REFRESH_TOKEN into .env.local. The token is never printed.
//   npm run youtube:auth
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { exec } from "node:child_process";

const ENV_FILE = path.join(process.cwd(), ".env.local");
const SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];

function readEnv() {
  if (!fs.existsSync(ENV_FILE)) return {};
  const out = {};
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

function writeEnvValue(key, value) {
  const text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8") : "";
  const line = `${key}=${value}`;
  const re = new RegExp(`^\\s*${key}\\s*=.*$`, "m");
  // Function replacer: a "$" in the token must not be read as a replacement pattern.
  const next = re.test(text) ? text.replace(re, () => line) : `${text}${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`;
  fs.writeFileSync(ENV_FILE, next, { encoding: "utf8", mode: 0o600 });
}

const env = { ...readEnv(), ...process.env };
const clientId = env.YOUTUBE_CLIENT_ID?.trim();
const clientSecret = env.YOUTUBE_CLIENT_SECRET?.trim();
if (!clientId || !clientSecret) {
  console.error("Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env.local first (Google Cloud > APIs & Services > Credentials > OAuth client ID > Desktop app).");
  process.exit(1);
}

const verifier = crypto.randomBytes(48).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
const state = crypto.randomBytes(16).toString("hex");

const server = http.createServer();
server.listen(0, "127.0.0.1", () => {
  const { port } = server.address();
  const redirectUri = `http://127.0.0.1:${port}`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    access_type: "offline",
    prompt: "consent",
  })}`;
  console.log("Opening Google sign-in. If no browser opens, visit this address:\n" + url);
  // --no-open: print the address only (for signing in from another browser).
  if (!process.argv.includes("--no-open")) {
    const opener = process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`;
    exec(opener, () => {});
  }

  server.on("request", async (req, res) => {
    const q = new URL(req.url ?? "/", redirectUri).searchParams;
    if (q.get("state") !== state) {
      res.writeHead(400).end("State mismatch. Close this tab and run the command again.");
      return;
    }
    if (!q.get("code")) {
      res.writeHead(400).end(`Sign-in was not completed (${q.get("error") ?? "no code"}).`);
      server.close();
      process.exitCode = 1;
      return;
    }
    try {
      const r = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code: q.get("code"), code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri }),
      });
      const body = await r.json();
      if (!r.ok || typeof body.refresh_token !== "string") throw new Error(`Google did not return a refresh token (${body.error ?? `HTTP ${r.status}`}).`);
      const granted = String(body.scope ?? "").split(" ");
      const missing = SCOPES.filter((s) => !granted.includes(s));
      writeEnvValue("YOUTUBE_REFRESH_TOKEN", body.refresh_token);
      res.writeHead(200, { "Content-Type": "text/plain" }).end("VentureOS is signed in to YouTube. You can close this tab.");
      console.log(`Saved YOUTUBE_REFRESH_TOKEN to .env.local (value not shown).${missing.length ? ` Missing permissions: ${missing.join(", ")}.` : ""}`);
      console.log("Restart the VentureOS server, then use Settings > Connections > YouTube upload > Check now.");
    } catch (e) {
      res.writeHead(500).end("Sign-in failed. See the terminal.");
      console.error(e instanceof Error ? e.message : "Sign-in failed.");
      process.exitCode = 1;
    } finally {
      server.close();
    }
  });
});
