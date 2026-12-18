import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "@jest/globals";

process.env.JWT_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.NODE_ENV = "test";

const { default: app } = await import("../src/app.js");
const { default: User } = await import("../src/models/User.js");
const { default: requireRole } = await import("../src/middleware/requireRole.js");
const express = await import("express");

let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}, 300_000);

beforeEach(async () => {
  await User.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("authentication API", () => {
  it("registers a member and stores only a password hash", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "Person@Example.com", password: "correct-horse-battery" });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toEqual({
      id: expect.any(String),
      email: "person@example.com",
      role: "member",
    });
    expect(response.body.data.user.passwordHash).toBeUndefined();

    const savedUser = await User.findOne({ email: "person@example.com" }).select("+passwordHash");
    expect(savedUser.passwordHash).not.toBe("correct-horse-battery");
    expect(savedUser.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it("rejects invalid and duplicate registrations", async () => {
    const invalid = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "invalid", password: "short" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

    await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "person@example.com", password: "correct-horse-battery" })
      .expect(201);
    const duplicate = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "PERSON@example.com", password: "correct-horse-battery" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EMAIL_IN_USE");
  });

  it("logs in with a valid password and rejects invalid credentials", async () => {
    await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "person@example.com", password: "correct-horse-battery" })
      .expect(201);

    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "PERSON@example.com", password: "correct-horse-battery" });
    expect(login.status).toBe(200);
    expect(login.body.data).toMatchObject({
      accessToken: expect.any(String),
      tokenType: "Bearer",
      user: { email: "person@example.com", role: "member" },
    });
    expect(login.body.data.user.passwordHash).toBeUndefined();

    const invalid = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "person@example.com", password: "wrong-password" });
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("protects the current-user route and returns a safe user object", async () => {
    const registered = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "person@example.com", password: "correct-horse-battery" });
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "person@example.com", password: "correct-horse-battery" });

    await request(app)
      .get("/api/v1/auth/me")
      .expect(401);
    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`);

    expect(me.status).toBe(200);
    expect(me.body.data.user).toEqual(registered.body.data.user);
    expect(me.body.data.user.passwordHash).toBeUndefined();
  });

  it("returns health status and enforces role checks", async () => {
    const health = await request(app).get("/healthz");
    expect(health.status).toBe(200);
    expect(health.body.data).toEqual({ status: "ok", database: "connected" });
    expect(health.headers["x-request-id"]).toEqual(expect.any(String));

    const invalidJson = await request(app)
      .post("/api/v1/auth/register")
      .set("Content-Type", "application/json")
      .send('{"email":');
    expect(invalidJson.status).toBe(400);
    expect(invalidJson.body.error.code).toBe("INVALID_JSON");

    const roleApp = express.default();
    roleApp.get("/admin", (_req, _res, next) => {
      _req.user = { role: "member" };
      next();
    }, requireRole("admin"), (_req, res) => res.sendStatus(204));
    roleApp.use((error, _req, res, _next) => {
      res.status(error.statusCode).json({ error: { code: error.code } });
    });
    await request(roleApp).get("/admin").expect(403, { error: { code: "FORBIDDEN" } });
  });
});
