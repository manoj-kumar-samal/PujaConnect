import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { rateLimit } from "express-rate-limit";
import supertest from "supertest";
import { rateLimitKeyGenerator } from "../src/middleware/rateLimitKeyGenerator.js";

test("rate limiting uses the single trusted proxy IP and ignores Forwarded headers", async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.get("/limited", rateLimit({
    windowMs: 60_000,
    limit: 1,
    keyGenerator: rateLimitKeyGenerator,
    handler: (_req, res) => res.status(429).json({ limited: true })
  }), (req, res) => res.json({ ip: req.ip }));

  const first = await supertest(app)
    .get("/limited")
    .set("X-Forwarded-For", "198.51.100.10")
    .set("Forwarded", "for=198.51.100.10");
  assert.equal(first.status, 200);
  assert.equal(first.body.ip, "198.51.100.10");

  const spoofedForwarded = await supertest(app)
    .get("/limited")
    .set("X-Forwarded-For", "198.51.100.10")
    .set("Forwarded", "for=198.51.100.11");
  assert.equal(spoofedForwarded.status, 429);

  const otherClient = await supertest(app)
    .get("/limited")
    .set("X-Forwarded-For", "198.51.100.11");
  assert.equal(otherClient.status, 200);
});
