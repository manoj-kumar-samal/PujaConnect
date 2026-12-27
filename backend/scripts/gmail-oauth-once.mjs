import crypto from "node:crypto";
import { spawn } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { OAuth2Client } from "google-auth-library";

const REDIRECT_URI = "http://127.0.0.1:3000/oauth2callback";
const PORT = 3000;
const SCOPE = "https://www.googleapis.com/auth/gmail.send";
const CALLBACK_TIMEOUT_MS = 5 * 60 * 1000;

config({ path: fileURLToPath(new URL("../.env.local", import.meta.url)) });

const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();

if (!clientId || !clientSecret) {
  console.error("Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env.local.");
  process.exit(1);
}

const oauth = new OAuth2Client(clientId, clientSecret, REDIRECT_URI);
const state = crypto.randomBytes(32).toString("base64url");
const authorizationUrl = oauth.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: [SCOPE],
  state
});

function openBrowser(url) {
  const command = process.platform === "win32"
    ? "rundll32.exe"
    : process.platform === "darwin"
      ? "open"
      : "xdg-open";
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url];
  const browser = spawn(command, args, { detached: true, stdio: "ignore" });
  browser.once("error", () => {
    console.error("Could not launch a browser automatically. Open this authorization URL manually:");
    console.error(url);
  });
  browser.unref();
}

function callbackPage(message) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>PujaConnect Gmail authorization</title></head><body><p>${message}</p></body></html>`;
}

async function authorize() {
  const server = http.createServer();
  let settleCallback;
  const callbackResult = new Promise((resolve, reject) => {
    settleCallback = { resolve, reject };
  });
  let completed = false;

  server.on("request", async (request, response) => {
    const requestUrl = new URL(request.url || "/", REDIRECT_URI);
    if (requestUrl.pathname !== "/oauth2callback") {
      response.writeHead(404).end("Not found");
      return;
    }
    if (completed) {
      response.writeHead(409).end("Authorization callback already handled");
      return;
    }

    const receivedState = Buffer.from(requestUrl.searchParams.get("state") || "");
    const expectedState = Buffer.from(state);
    if (receivedState.length !== expectedState.length || !crypto.timingSafeEqual(receivedState, expectedState)) {
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
        .end(callbackPage("Authorization could not be validated. Return to the local terminal."));
      completed = true;
      settleCallback.reject(new Error("OAuth state validation failed"));
      return;
    }

    const oauthError = requestUrl.searchParams.get("error");
    const code = requestUrl.searchParams.get("code");
    if (oauthError || !code) {
      response.writeHead(400, { "Content-Type": "text/html; charset=utf-8" })
        .end(callbackPage("Authorization was not completed. Return to the local terminal."));
      completed = true;
      settleCallback.reject(new Error("Google authorization was not completed"));
      return;
    }

    completed = true;
    try {
      const { tokens } = await oauth.getToken(code);
      if (!tokens.refresh_token) {
        throw new Error("No refresh token was returned");
      }
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(callbackPage("Authorization succeeded. You may close this page and return to the local terminal."));
      settleCallback.resolve(tokens.refresh_token);
    } catch {
      response.writeHead(500, { "Content-Type": "text/html; charset=utf-8" })
        .end(callbackPage("Authorization failed. No token was printed. Return to the local terminal."));
      settleCallback.reject(new Error("Google token exchange failed"));
    }
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", (error) => {
        const message = error.code === "EADDRINUSE"
          ? "Port 3000 on 127.0.0.1 is occupied. Stop the process using it and retry."
          : "Could not start the callback server on 127.0.0.1:3000.";
        reject(new Error(message));
      });
      server.listen(PORT, "127.0.0.1", () => {
        const address = server.address();
        if (!server.listening || !address || typeof address === "string" ||
            address.address !== "127.0.0.1" || address.port !== PORT) {
          server.close();
          reject(new Error("Callback server did not start on 127.0.0.1:3000."));
          return;
        }
        resolve();
      });
    });

    let timeoutHandle;
    try {
      const timeout = new Promise((resolve, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error("Authorization timed out after five minutes")), CALLBACK_TIMEOUT_MS);
      });
      openBrowser(authorizationUrl);
      return await Promise.race([callbackResult, timeout]);
    } finally {
      clearTimeout(timeoutHandle);
    }
  } finally {
    if (server.listening) server.close();
  }
}

try {
  const refreshToken = await authorize();
  console.log(refreshToken);
} catch (error) {
  console.error(error.message || "OAuth authorization failed. No credential values were logged.");
  process.exitCode = 1;
}
