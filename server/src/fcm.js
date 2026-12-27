"use strict";
// Повідомлення на телефони: specs/005-android-app/contracts/push-message.md.
const { createSign } = require("node:crypto");
const { topicOf } = require("./config");

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const TIMEOUT = 10_000;

function messageOf(mode, city, { level, since, checkedAt }) {
  const topic = topicOf(mode, city);
  return {
    message: {
      topic,
      data: { v: "1", city, level, since: String(since), checkedAt: String(checkedAt) },
      android: { priority: "high", collapse_key: topic, ttl: "3600s" },
    },
  };
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function createFcm({ config, fetch, now, log }) {
  const { credentials, mode } = config;
  let token = null;

  async function accessToken() {
    if (token && now() < token.until) return token.value;
    const issued = Math.floor(now() / 1000);
    const claims = { iss: credentials.email, scope: SCOPE, aud: TOKEN_URL, iat: issued, exp: issued + 3600 };
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(credentials.privateKey, "base64url");
    const reply = await fetch(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!reply.ok) throw new Error(`вхід у Google: код ${reply.status}`);
    const { access_token: value, expires_in: seconds } = await reply.json();
    token = { value, until: now() + (seconds - 300) * 1000 };
    return value;
  }

  return {
    enabled: Boolean(credentials),
    async send(city, state) {
      const message = messageOf(mode, city, state);
      if (!credentials) {
        log(`без Firebase, лише журнал: ${JSON.stringify(message.message.data)}`);
        return;
      }
      const reply = await fetch(`https://fcm.googleapis.com/v1/projects/${credentials.projectId}/messages:send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (reply.status === 401) token = null;
      if (!reply.ok) throw new Error(`FCM: код ${reply.status}`);
    },
  };
}

module.exports = { createFcm, messageOf };
