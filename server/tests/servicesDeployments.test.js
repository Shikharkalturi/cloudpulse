import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";

process.env.JWT_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.DEPLOYMENT_WEBHOOK_API_KEY = "test-webhook-key-that-is-at-least-32-characters";
process.env.NODE_ENV = "test";

const { default: app } = await import("../src/app.js");
const { default: Deployment } = await import("../src/models/Deployment.js");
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

async function createService(token, name = "payments") {
  return request(app)
    .post("/api/v1/services")
    .set("Authorization", `Bearer ${token}`)
    .send({ name, description: "Payment API", repositoryUrl: "https://example.com/payments" });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Service.init(), Deployment.init(), User.init()]);
}, 300_000);

beforeEach(async () => {
  await Promise.all([Deployment.deleteMany({}), Service.deleteMany({}), User.deleteMany({})]);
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

describe("services API", () => {
  it("supports authenticated CRUD and scopes members to their own services", async () => {
    const created = await createService(memberToken);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      name: "payments",
      owner: member.id,
      isActive: true,
    });

    const serviceId = created.body.data._id;
    const list = await request(app)
      .get("/api/v1/services?page=1&limit=1&search=pay")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });

    await request(app)
      .get(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .expect(404);
    await request(app)
      .patch(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ name: "takeover" })
      .expect(404);

    const updated = await request(app)
      .patch(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ name: "payments-v2" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe("payments-v2");

    const adminView = await request(app)
      .get(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminView.status).toBe(200);
    const adminList = await request(app)
      .get("/api/v1/services")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.map(({ owner }) => owner)).toContain(member.id);

    const deleted = await request(app)
      .delete(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.isActive).toBe(false);
    const inactiveList = await request(app)
      .get("/api/v1/services?active=false")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(inactiveList.status).toBe(200);
    expect(inactiveList.body.data).toHaveLength(1);
    await request(app)
      .get(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .expect(404);
  });

  it("requires authentication and validates list filters", async () => {
    await request(app).get("/api/v1/services").expect(401);
    const invalid = await request(app)
      .get("/api/v1/services?page=0")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("deployments API and webhook", () => {
  it("creates service-linked deployments and scopes manual operations", async () => {
    const service = await createService(memberToken);
    const serviceId = service.body.data._id;

    const created = await request(app)
      .post(`/api/v1/services/${serviceId}/deployments`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({
        environment: "staging",
        version: "1.2.3",
        commitSha: "abc123",
        status: "succeeded",
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      service: serviceId,
      createdBy: member.id,
      environment: "staging",
      version: "1.2.3",
      status: "succeeded",
      source: "manual",
    });

    await request(app)
      .post(`/api/v1/services/${serviceId}/deployments`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ environment: "dev", version: "1.2.4" })
      .expect(201);

    await request(app)
      .post(`/api/v1/services/${serviceId}/deployments`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ environment: "prod", version: "1.2.4" })
      .expect(404);

    const otherService = await createService(otherMemberToken, "search");
    const otherCreated = await request(app)
      .post(`/api/v1/services/${otherService.body.data._id}/deployments`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ environment: "prod", version: "2.0.0", status: "failed" });
    expect(otherCreated.status).toBe(201);

    const filtered = await request(app)
      .get(`/api/v1/deployments?serviceId=${serviceId}&environment=staging&status=succeeded&page=1&limit=1`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
    const paginated = await request(app)
      .get(`/api/v1/deployments?serviceId=${serviceId}&page=1&limit=1`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(paginated.body.data).toHaveLength(1);
    expect(paginated.body.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    await request(app)
      .get(`/api/v1/deployments/${created.body.data._id}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .expect(404);

    await request(app)
      .delete(`/api/v1/services/${serviceId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .expect(200);
    await request(app)
      .get(`/api/v1/deployments/${created.body.data._id}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .expect(200);
    const history = await request(app)
      .get(`/api/v1/deployments?serviceId=${serviceId}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(2);
  });

  it("isolates deployment list results by member and lets admins see all owners", async () => {
    const ownService = await createService(memberToken, "member-service");
    const otherService = await createService(otherMemberToken, "other-service");
    await request(app)
      .post(`/api/v1/services/${ownService.body.data._id}/deployments`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ environment: "staging", version: "member-release" })
      .expect(201);
    await request(app)
      .post(`/api/v1/services/${otherService.body.data._id}/deployments`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ environment: "prod", version: "other-release" })
      .expect(201);

    const memberList = await request(app)
      .get("/api/v1/deployments?page=1&limit=10")
      .set("Authorization", `Bearer ${memberToken}`);
    expect(memberList.status).toBe(200);
    expect(memberList.body).toMatchObject({
      data: [expect.objectContaining({ version: "member-release" })],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    const adminList = await request(app)
      .get("/api/v1/deployments?page=1&limit=10")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.map(({ version }) => version).sort()).toEqual([
      "member-release",
      "other-release",
    ]);
    expect(adminList.body.pagination).toEqual({ page: 1, limit: 10, total: 2, totalPages: 1 });

    const memberServices = await request(app)
      .get("/api/v1/services")
      .set("Authorization", `Bearer ${memberToken}`);
    const adminServices = await request(app)
      .get("/api/v1/services")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(memberServices.body.data.map(({ name }) => name)).toEqual(["member-service"]);
    expect(adminServices.body.data.map(({ name }) => name).sort()).toEqual(["member-service", "other-service"]);
  });

  it("requires the configured webhook key and creates a deployment without exposing the key", async () => {
    const service = await createService(memberToken);
    const payload = {
      serviceId: service.body.data._id,
      environment: "prod",
      version: "3.4.5",
      externalId: "ci-run-42",
      status: "succeeded",
    };

    await request(app).post("/api/v1/webhooks/deployments").send(payload).expect(401);
    await request(app)
      .post("/api/v1/webhooks/deployments")
      .set("x-api-key", "not-the-configured-key")
      .send(payload)
      .expect(401);

    const invalid = await request(app)
      .post("/api/v1/webhooks/deployments")
      .set("x-api-key", process.env.DEPLOYMENT_WEBHOOK_API_KEY)
      .send({ ...payload, version: "" });
    expect(invalid.status).toBe(400);

    const accepted = await request(app)
      .post("/api/v1/webhooks/deployments")
      .set("x-api-key", process.env.DEPLOYMENT_WEBHOOK_API_KEY)
      .send(payload);
    expect(accepted.status).toBe(201);
    expect(accepted.body.data).toMatchObject({
      service: payload.serviceId,
      externalId: "ci-run-42",
      source: "webhook",
    });
    expect(JSON.stringify(accepted.body)).not.toContain(process.env.DEPLOYMENT_WEBHOOK_API_KEY);

    const duplicate = await request(app)
      .post("/api/v1/webhooks/deployments")
      .set("x-api-key", process.env.DEPLOYMENT_WEBHOOK_API_KEY)
      .send(payload);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("DEPLOYMENT_EXISTS");
  });

  it("does not allow webhooks when the key is not configured", async () => {
    const configuredKey = process.env.DEPLOYMENT_WEBHOOK_API_KEY;
    delete process.env.DEPLOYMENT_WEBHOOK_API_KEY;
    try {
      const response = await request(app)
        .post("/api/v1/webhooks/deployments")
        .set("x-api-key", configuredKey)
        .send({ serviceId: new mongoose.Types.ObjectId().toString(), environment: "dev", version: "1" });
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("WEBHOOK_NOT_CONFIGURED");
    } finally {
      process.env.DEPLOYMENT_WEBHOOK_API_KEY = configuredKey;
    }
  });
});
