import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";

process.env.JWT_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.NODE_ENV = "test";

const { default: app } = await import("../src/app.js");
const { default: Deployment } = await import("../src/models/Deployment.js");
const { default: Incident } = await import("../src/models/Incident.js");
const { default: Service } = await import("../src/models/Service.js");
const { default: User } = await import("../src/models/User.js");

let mongo;
let member;
let otherMember;
let admin;
let memberToken;
let otherMemberToken;
let adminToken;

const from = new Date("2026-01-01T00:00:00.000Z");
const to = new Date("2026-01-03T00:00:00.000Z");

function tokenFor(user) {
  return jwt.sign({ role: user.role }, process.env.JWT_SECRET, { subject: user.id, expiresIn: "1h" });
}

async function createService(token, name) {
  const response = await request(app)
    .post("/api/v1/services")
    .set("Authorization", `Bearer ${token}`)
    .send({ name });
  expect(response.status).toBe(201);
  return response.body.data;
}

async function createDeployment(serviceId, values) {
  return Deployment.create({
    service: serviceId,
    environment: "prod",
    version: "1.0.0",
    source: "manual",
    ...values,
  });
}

async function createIncident(serviceId, values) {
  return Incident.create({
    service: serviceId,
    createdBy: member._id,
    title: "Test incident",
    status: "resolved",
    severity: "high",
    ...values,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Deployment.init(), Incident.init(), Service.init(), User.init()]);
}, 300_000);

beforeEach(async () => {
  await Promise.all([
    Deployment.deleteMany({}),
    Incident.deleteMany({}),
    Service.deleteMany({}),
    User.deleteMany({}),
  ]);
  [member, otherMember, admin] = await User.create([
    { email: "member@example.com", passwordHash: "test-hash", role: "member" },
    { email: "other@example.com", passwordHash: "test-hash", role: "member" },
    { email: "admin@example.com", passwordHash: "test-hash", role: "admin" },
  ]);
  memberToken = tokenFor(member);
  otherMemberToken = tokenFor(otherMember);
  adminToken = tokenFor(admin);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("DORA metrics API", () => {
  it("calculates hand-checked metrics using existing deployment and incident timestamps", async () => {
    const service = await createService(memberToken, "payments");

    await createDeployment(service._id, {
      status: "succeeded",
      startedAt: new Date("2026-01-01T01:00:00.000Z"),
      finishedAt: new Date("2026-01-01T01:30:00.000Z"),
    });
    await createDeployment(service._id, {
      status: "failed",
      startedAt: new Date("2026-01-01T02:00:00.000Z"),
      finishedAt: new Date("2026-01-01T03:00:00.000Z"),
    });
    await createDeployment(service._id, {
      status: "succeeded",
      startedAt: new Date("2026-01-02T10:00:00.000Z"),
      finishedAt: new Date("2026-01-02T11:30:00.000Z"),
    });
    await createDeployment(service._id, {
      status: "started",
      startedAt: new Date("2026-01-02T12:00:00.000Z"),
      finishedAt: null,
    });
    await createIncident(service._id, {
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      resolvedAt: new Date("2026-01-01T02:00:00.000Z"),
    });
    await createIncident(service._id, {
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      resolvedAt: new Date("2026-01-02T06:00:00.000Z"),
    });

    const response = await request(app)
      .get(`/api/v1/metrics/dora?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.period).toEqual({
      from: from.toISOString(),
      to: to.toISOString(),
      durationDays: 2,
    });
    expect(response.body.data.deploymentFrequency).toEqual({
      value: 1,
      unit: "successful_deployments_per_day",
      successfulDeployments: 2,
    });
    expect(response.body.data.leadTimeForChanges).toEqual({
      valueSeconds: 3600,
      valueMinutes: 60,
      unit: "deployment_duration_proxy",
      description: "Average startedAt-to-finishedAt duration; commit timestamp is not stored.",
      includedDeployments: 3,
      skippedDeployments: 0,
      completedDeployments: 3,
    });
    expect(response.body.data.changeFailureRate).toEqual({
      valuePercent: 33.33,
      failedDeployments: 1,
      completedDeployments: 3,
    });
    expect(response.body.data.meanTimeToRestore).toEqual({
      valueSeconds: 14400,
      valueMinutes: 240,
      unit: "incident_resolution_duration",
      includedIncidents: 2,
      skippedIncidents: 0,
      resolvedIncidents: 2,
    });
  });

  it("handles empty data and missing or invalid timestamps safely", async () => {
    const service = await createService(memberToken, "empty");
    const empty = await request(app)
      .get(`/api/v1/metrics/dora?from=${from.toISOString()}&to=${to.toISOString()}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(empty.status).toBe(200);
    expect(empty.body.data.deploymentFrequency).toMatchObject({ value: 0, successfulDeployments: 0 });
    expect(empty.body.data.leadTimeForChanges).toMatchObject({
      valueSeconds: 0,
      includedDeployments: 0,
      skippedDeployments: 0,
    });
    expect(empty.body.data.changeFailureRate).toMatchObject({
      valuePercent: 0,
      failedDeployments: 0,
      completedDeployments: 0,
    });
    expect(empty.body.data.meanTimeToRestore).toMatchObject({
      valueSeconds: 0,
      includedIncidents: 0,
      skippedIncidents: 0,
      resolvedIncidents: 0,
    });

    await Deployment.collection.insertOne({
      service: new mongoose.Types.ObjectId(service._id),
      environment: "prod",
      version: "legacy",
      status: "failed",
      finishedAt: new Date("2026-01-01T10:00:00.000Z"),
      source: "manual",
      createdAt: new Date("2026-01-01T09:00:00.000Z"),
      updatedAt: new Date("2026-01-01T09:00:00.000Z"),
    });
    await createIncident(service._id, {
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      resolvedAt: null,
    });
    expect(await Deployment.countDocuments({
      service: service._id,
      finishedAt: { $gte: from, $lte: to },
      status: { $in: ["succeeded", "failed"] },
    })).toBe(1);

    const response = await request(app)
      .get(`/api/v1/metrics/dora?from=${from.toISOString()}&to=${to.toISOString()}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data.leadTimeForChanges).toMatchObject({
      valueSeconds: 0,
      includedDeployments: 0,
      skippedDeployments: 1,
      completedDeployments: 1,
    });
    expect(response.body.data.changeFailureRate).toMatchObject({
      valuePercent: 100,
      failedDeployments: 1,
      completedDeployments: 1,
    });
    expect(response.body.data.meanTimeToRestore).toMatchObject({
      valueSeconds: 0,
      includedIncidents: 0,
      skippedIncidents: 1,
      resolvedIncidents: 1,
    });
  });

  it("requires authentication, validates ranges, and scopes metrics by service ownership", async () => {
    const service = await createService(memberToken, "private");
    await createService(otherMemberToken, "other");

    await request(app)
      .get(`/api/v1/metrics/dora?from=${from.toISOString()}&to=${to.toISOString()}`)
      .expect(401);

    const reversed = await request(app)
      .get(`/api/v1/metrics/dora?from=${to.toISOString()}&to=${from.toISOString()}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(reversed.status).toBe(400);

    await request(app)
      .get(`/api/v1/metrics/dora?from=${from.toISOString()}&to=${to.toISOString()}&serviceId=${service._id}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .expect(404);

    const adminMetrics = await request(app)
      .get(`/api/v1/metrics/dora?from=${from.toISOString()}&to=${to.toISOString()}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminMetrics.status).toBe(200);
  });

  it("includes event timestamps on both requested date boundaries", async () => {
    const service = await createService(memberToken, "boundary");
    await createDeployment(service._id, {
      status: "succeeded",
      startedAt: from,
      finishedAt: from,
    });
    await createDeployment(service._id, {
      status: "failed",
      startedAt: to,
      finishedAt: to,
    });

    const response = await request(app)
      .get(`/api/v1/metrics/dora?from=${from.toISOString()}&to=${to.toISOString()}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data.deploymentFrequency.successfulDeployments).toBe(1);
    expect(response.body.data.changeFailureRate).toEqual({
      valuePercent: 50,
      failedDeployments: 1,
      completedDeployments: 2,
    });
  });
});
