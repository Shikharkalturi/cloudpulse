import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";

process.env.JWT_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.NODE_ENV = "test";
process.env.COST_ANOMALY_THRESHOLD_PERCENT = "25";

const { default: app } = await import("../src/app.js");
const { default: CostRecord } = await import("../src/models/CostRecord.js");
const { default: Service } = await import("../src/models/Service.js");
const { default: User } = await import("../src/models/User.js");

let mongo;
let member;
let otherMember;
let admin;
let memberToken;
let otherMemberToken;
let adminToken;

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

async function createCost(token, serviceId, data = {}) {
  return request(app)
    .post("/api/v1/costs")
    .set("Authorization", `Bearer ${token}`)
    .send({
      serviceId,
      year: 2026,
      month: 5,
      amount: 125.5,
      currency: "USD",
      category: "compute",
      ...data,
    });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([CostRecord.init(), Service.init(), User.init()]);
}, 300_000);

beforeEach(async () => {
  await Promise.all([CostRecord.deleteMany({}), Service.deleteMany({}), User.deleteMany({})]);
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

describe("cloud cost API", () => {
  it("creates, lists, and updates costs with owner/admin access", async () => {
    const service = await createService(memberToken, "payments");
    const created = await createCost(memberToken, service._id);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      service: service._id,
      enteredBy: member.id,
      year: 2026,
      month: 5,
      amount: 125.5,
      currency: "USD",
      category: "compute",
    });

    await createCost(memberToken, service._id, {
      year: 2026,
      month: 6,
      amount: 40,
      currency: "EUR",
      category: "storage",
    });
    const list = await request(app)
      .get("/api/v1/costs?year=2026&month=5&currency=usd&page=1&limit=1")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });

    const updated = await request(app)
      .patch(`/api/v1/costs/${created.body.data._id}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ amount: 130.25, category: "network" });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ amount: 130.25, category: "network" });

    await request(app)
      .patch(`/api/v1/costs/${created.body.data._id}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ amount: 1 })
      .expect(404);
    const adminList = await request(app)
      .get("/api/v1/costs")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.body.pagination.total).toBe(2);
    await request(app).get("/api/v1/costs").expect(401);
  });

  it("validates amount/currency and rejects costs for inaccessible services", async () => {
    const service = await createService(memberToken, "private");
    const invalid = await createCost(memberToken, service._id, { amount: 1.234, currency: "US" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
    const forbidden = await createCost(otherMemberToken, service._id);
    expect(forbidden.status).toBe(404);
  });

  it("imports valid CSV rows and reports invalid rows by their source line", async () => {
    const ownService = await createService(memberToken, "own");
    const otherService = await createService(otherMemberToken, "other");
    const csv = [
      "serviceId,year,month,amount,currency,category",
      `${ownService._id},2026,1,100.25,usd,compute`,
      `${ownService._id},2026,2,nope,USD,storage`,
      `${otherService._id},2026,3,200,USD,network`,
      "not-an-id,2026,4,50,USD,other",
    ].join("\n");

    const response = await request(app)
      .post("/api/v1/costs/import")
      .set("Authorization", `Bearer ${memberToken}`)
      .attach("file", Buffer.from(csv), { filename: "monthly-costs.csv", contentType: "text/csv" });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      createdCount: 1,
      rejectedCount: 3,
      errors: [
        { row: 3, errors: expect.arrayContaining([expect.objectContaining({ field: "amount" })]) },
        { row: 4, errors: expect.arrayContaining([expect.objectContaining({ field: "serviceId" })]) },
        { row: 5, errors: expect.arrayContaining([expect.objectContaining({ field: "serviceId" })]) },
      ],
    });
    expect(await CostRecord.countDocuments()).toBe(1);
  });

  it("rejects malformed, oversized, and missing CSV files", async () => {
    const missing = await request(app)
      .post("/api/v1/costs/import")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("FILE_REQUIRED");

    const wrongType = await request(app)
      .post("/api/v1/costs/import")
      .set("Authorization", `Bearer ${memberToken}`)
      .attach("file", Buffer.from("data"), { filename: "costs.txt" });
    expect(wrongType.status).toBe(400);
    expect(wrongType.body.error.code).toBe("INVALID_FILE_TYPE");

    const badHeaders = await request(app)
      .post("/api/v1/costs/import")
      .set("Authorization", `Bearer ${memberToken}`)
      .attach("file", Buffer.from("service,amount\nx,1"), { filename: "costs.csv" });
    expect(badHeaders.status).toBe(400);
    expect(badHeaders.body.error.code).toBe("INVALID_CSV_HEADERS");

    const tooManyRows = [
      "serviceId,year,month,amount,currency,category",
      ...Array.from({ length: 1001 }, () => "not-an-id,2026,1,1,USD,compute"),
    ].join("\n");
    const tooMany = await request(app)
      .post("/api/v1/costs/import")
      .set("Authorization", `Bearer ${memberToken}`)
      .attach("file", Buffer.from(tooManyRows), { filename: "too-many.csv" });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe("TOO_MANY_CSV_ROWS");

    const oversized = await request(app)
      .post("/api/v1/costs/import")
      .set("Authorization", `Bearer ${memberToken}`)
      .attach("file", Buffer.alloc(1024 * 1024 + 1), { filename: "large.csv" });
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe("FILE_TOO_LARGE");
  });

  it("aggregates month and category totals without merging currencies", async () => {
    const service = await createService(memberToken, "billing");
    await createCost(memberToken, service._id, { month: 1, amount: 100, currency: "USD", category: "compute" });
    await createCost(memberToken, service._id, { month: 1, amount: 20.25, currency: "USD", category: "storage" });
    await createCost(memberToken, service._id, { month: 1, amount: 50, currency: "EUR", category: "compute" });

    const response = await request(app)
      .get("/api/v1/costs/monthly?year=2026")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(
      expect.arrayContaining([
        { month: 1, currency: "EUR", category: "compute", total: 50, recordCount: 1 },
        { month: 1, currency: "USD", category: "compute", total: 100, recordCount: 1 },
        { month: 1, currency: "USD", category: "storage", total: 20.25, recordCount: 1 },
      ]),
    );
  });

  it("detects threshold changes and handles no baseline, zero baseline, and year rollover", async () => {
    const service = await createService(memberToken, "anomaly-service");
    await createCost(memberToken, service._id, { year: 2025, month: 12, amount: 100 });
    await createCost(memberToken, service._id, { year: 2026, month: 1, amount: 130 });

    const rollover = await request(app)
      .get("/api/v1/costs/anomalies?year=2026&month=1")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(rollover.status).toBe(200);
    expect(rollover.body.thresholdPercent).toBe(25);
    expect(rollover.body.data[0]).toMatchObject({
      previousTotal: 100,
      currentTotal: 130,
      percentageChange: 30,
      isAnomaly: true,
    });

    await createCost(memberToken, service._id, { year: 2026, month: 2, amount: 40 });
    await createCost(memberToken, service._id, { year: 2026, month: 3, amount: 0 });
    await createCost(memberToken, service._id, { year: 2026, month: 4, amount: 10 });
    const zeroBaseline = await request(app)
      .get("/api/v1/costs/anomalies?year=2026&month=4")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(zeroBaseline.body.data[0]).toMatchObject({
      previousTotal: 0,
      currentTotal: 10,
      percentageChange: null,
      isAnomaly: true,
      reason: "previous_month_zero",
    });

    const noBaselineService = await createService(memberToken, "new-service");
    await createCost(memberToken, noBaselineService._id, { year: 2026, month: 4, amount: 10 });
    const noBaseline = await request(app)
      .get("/api/v1/costs/anomalies?year=2026&month=4")
      .set("Authorization", `Bearer ${memberToken}`);
    const noBaselineResult = noBaseline.body.data.find(({ serviceId }) => serviceId === noBaselineService._id);
    expect(noBaselineResult).toMatchObject({
      previousTotal: null,
      percentageChange: null,
      isAnomaly: false,
      reason: "no_previous_month",
    });
  });
});
