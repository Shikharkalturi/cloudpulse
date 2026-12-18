import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";

process.env.JWT_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.NODE_ENV = "test";

const { default: app } = await import("../src/app.js");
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

async function createIncident(token, serviceId, data = {}) {
  return request(app)
    .post("/api/v1/incidents")
    .set("Authorization", `Bearer ${token}`)
    .send({
      serviceId,
      title: "Elevated error rate",
      description: "API errors increased",
      severity: "high",
      ...data,
    });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Incident.init(), Service.init(), User.init()]);
}, 300_000);

beforeEach(async () => {
  await Promise.all([Incident.deleteMany({}), Service.deleteMany({}), User.deleteMany({})]);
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

describe("incident API", () => {
  it("creates, reads, and updates incidents linked to owned services", async () => {
    const service = await createService(memberToken, "payments");
    const created = await createIncident(memberToken, service._id);

    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      service: service._id,
      title: "Elevated error rate",
      severity: "high",
      status: "open",
      createdBy: member.id,
      acknowledgedAt: null,
      resolvedAt: null,
    });
    expect(created.body.data.statusHistory).toHaveLength(1);
    expect(created.body.data.statusHistory[0]).toMatchObject({
      status: "open",
      changedBy: member.id,
    });

    const incidentId = created.body.data._id;
    const detail = await request(app)
      .get(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data._id).toBe(incidentId);

    const update = await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ title: "Payment API outage", severity: "critical" });
    expect(update.status).toBe(200);
    expect(update.body.data).toMatchObject({ title: "Payment API outage", severity: "critical", status: "open" });

    const adminView = await request(app)
      .get(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminView.status).toBe(200);
  });

  it("scopes incidents by service ownership and validates requests", async () => {
    const service = await createService(memberToken, "private-service");
    const created = await createIncident(memberToken, service._id);

    await request(app).get("/api/v1/incidents").expect(401);
    await request(app)
      .get(`/api/v1/incidents/${created.body.data._id}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .expect(404);
    await request(app)
      .patch(`/api/v1/incidents/${created.body.data._id}`)
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ title: "Unauthorized update" })
      .expect(404);
    await request(app)
      .post("/api/v1/incidents")
      .set("Authorization", `Bearer ${otherMemberToken}`)
      .send({ serviceId: service._id, title: "Unauthorized create" })
      .expect(404);

    const invalid = await createIncident(memberToken, service._id, { severity: "urgent" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("filters and paginates incidents for the authorized services", async () => {
    const payments = await createService(memberToken, "payments");
    const search = await createService(otherMemberToken, "search");
    const one = await createIncident(memberToken, payments._id, { severity: "critical" });
    const two = await createIncident(memberToken, payments._id, { title: "Slow responses", severity: "low" });
    await createIncident(otherMemberToken, search._id, { title: "Search outage", severity: "critical" });

    const filtered = await request(app)
      .get(`/api/v1/incidents?serviceId=${payments._id}&severity=critical&status=open&page=1&limit=1`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.map((incident) => incident._id)).toContain(one.body.data._id);
    expect(filtered.body.pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });

    const paginated = await request(app)
      .get(`/api/v1/incidents?serviceId=${payments._id}&page=1&limit=1`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(paginated.body.data).toHaveLength(1);
    expect(paginated.body.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    const adminList = await request(app)
      .get("/api/v1/incidents?severity=critical")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.body.pagination.total).toBe(2);
    expect(two.status).toBe(201);
  });

  it("records actors and timestamps for only open → acknowledged → resolved", async () => {
    const service = await createService(memberToken, "api");
    const created = await createIncident(memberToken, service._id);
    const incidentId = created.body.data._id;

    const acknowledged = await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "acknowledged" });
    expect(acknowledged.status).toBe(200);
    expect(acknowledged.body.data).toMatchObject({
      status: "acknowledged",
      acknowledgedBy: admin.id,
      resolvedAt: null,
    });
    expect(new Date(acknowledged.body.data.acknowledgedAt).getTime()).toBeGreaterThan(0);
    expect(acknowledged.body.data.statusHistory).toHaveLength(2);

    const resolved = await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ status: "resolved" });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data).toMatchObject({
      status: "resolved",
      acknowledgedBy: admin.id,
      resolvedBy: member.id,
    });
    expect(new Date(resolved.body.data.resolvedAt).getTime()).toBeGreaterThan(0);
    expect(resolved.body.data.statusHistory).toHaveLength(3);

    const history = await request(app)
      .get(`/api/v1/incidents?serviceId=${service._id}&status=resolved`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(history.body.pagination.total).toBe(1);
  });

  it("rejects skipped, repeated, reversed, and terminal lifecycle transitions with 409", async () => {
    const service = await createService(memberToken, "gateway");
    const created = await createIncident(memberToken, service._id);
    const incidentId = created.body.data._id;

    const skipped = await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ status: "resolved" });
    expect(skipped.status).toBe(409);
    expect(skipped.body.error.code).toBe("INVALID_INCIDENT_TRANSITION");

    const acknowledged = await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ status: "acknowledged" });
    expect(acknowledged.status).toBe(200);

    for (const status of ["acknowledged", "open"]) {
      const invalid = await request(app)
        .patch(`/api/v1/incidents/${incidentId}`)
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ status });
      expect(invalid.status).toBe(409);
      expect(invalid.body.error.code).toBe("INVALID_INCIDENT_TRANSITION");
    }

    await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ status: "resolved" })
      .expect(200);
    const terminal = await request(app)
      .patch(`/api/v1/incidents/${incidentId}`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ status: "acknowledged" });
    expect(terminal.status).toBe(409);
    expect(terminal.body.error.code).toBe("INVALID_INCIDENT_TRANSITION");

    const unchanged = await Incident.findById(incidentId);
    expect(unchanged.status).toBe("resolved");
    expect(unchanged.statusHistory).toHaveLength(3);
    expect(unchanged.acknowledgedAt).toBeTruthy();
    expect(unchanged.resolvedAt).toBeTruthy();
  });
});
