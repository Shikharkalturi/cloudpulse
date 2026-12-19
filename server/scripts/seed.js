import "dotenv/config";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { z } from "zod";
import { loadConfig } from "../src/config/env.js";
import CostRecord from "../src/models/CostRecord.js";
import Deployment from "../src/models/Deployment.js";
import Incident from "../src/models/Incident.js";
import Service from "../src/models/Service.js";
import User from "../src/models/User.js";

const seedInput = z.object({
  SEED_ADMIN_EMAIL: z.string().email().transform((value) => value.trim().toLowerCase()),
  SEED_ADMIN_PASSWORD: z.string().min(12, "SEED_ADMIN_PASSWORD must have at least 12 characters"),
});

async function getSeedAdmin(email, password) {
  const found = await User.findOne({ email });
  if (found) {
    if (found.role !== "admin") {
      throw new Error("The requested seed account already exists and is not an admin");
    }
    return found;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  return User.create({ email, passwordHash, role: "admin" });
}

async function seed() {
  const config = loadConfig();
  const input = seedInput.parse(process.env);
  await mongoose.connect(config.MONGODB_URI);

  try {
    const admin = await getSeedAdmin(input.SEED_ADMIN_EMAIL, input.SEED_ADMIN_PASSWORD);
    const owner = admin._id;
    const services = {};

    for (const [name, description] of [
      ["CloudPulse Demo API", "Sample payments and service API for the CloudPulse demo."],
      ["CloudPulse Demo Web", "Sample customer web application for the CloudPulse demo."],
    ]) {
      services[name] = await Service.findOneAndUpdate(
        { owner, name },
        { $set: { description, isActive: true }, $setOnInsert: { owner, name } },
        { upsert: true, new: true, runValidators: true },
      );
    }

    const now = new Date();
    const finishedAt = new Date(now.getTime() - 60 * 60 * 1000);
    const startedAt = new Date(finishedAt.getTime() - 12 * 60 * 1000);
    const deploymentSeeds = [
      { service: services["CloudPulse Demo API"]._id, environment: "staging", version: "demo-1.0.0", status: "succeeded", externalId: "cloudpulse-demo-api-1", startedAt, finishedAt },
      { service: services["CloudPulse Demo Web"]._id, environment: "prod", version: "demo-1.0.0", status: "succeeded", externalId: "cloudpulse-demo-web-1", startedAt, finishedAt },
      { service: services["CloudPulse Demo API"]._id, environment: "prod", version: "demo-0.9.0", status: "failed", externalId: "cloudpulse-demo-api-0", startedAt: new Date(startedAt.getTime() - 86400000), finishedAt: new Date(finishedAt.getTime() - 86400000) },
    ];

    for (const deployment of deploymentSeeds) {
      await Deployment.updateOne(
        { service: deployment.service, externalId: deployment.externalId },
        { $set: { ...deployment, createdBy: owner, source: "manual" } },
        { upsert: true, runValidators: true },
      );
    }

    const currentMonth = now.getMonth() + 1;
    const previousDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const costSeeds = [
      { service: services["CloudPulse Demo API"]._id, year: previousDate.getUTCFullYear(), month: previousDate.getUTCMonth() + 1, amount: 420, currency: "USD", category: "compute" },
      { service: services["CloudPulse Demo API"]._id, year: now.getFullYear(), month: currentMonth, amount: 510, currency: "USD", category: "compute" },
      { service: services["CloudPulse Demo Web"]._id, year: now.getFullYear(), month: currentMonth, amount: 95, currency: "USD", category: "network" },
    ];

    for (const cost of costSeeds) {
      await CostRecord.updateOne(
        { enteredBy: owner, service: cost.service, year: cost.year, month: cost.month, currency: cost.currency, category: cost.category },
        { $set: cost, $setOnInsert: { enteredBy: owner } },
        { upsert: true, runValidators: true },
      );
    }

    const incidentSeeds = [
      { service: services["CloudPulse Demo API"]._id, title: "Demo: elevated API latency", severity: "medium", status: "resolved" },
      { service: services["CloudPulse Demo Web"]._id, title: "Demo: checkout error spike", severity: "high", status: "acknowledged" },
    ];

    for (const [index, incident] of incidentSeeds.entries()) {
      const createdAt = new Date(now.getTime() - (index + 2) * 86400000);
      const acknowledgedAt = new Date(createdAt.getTime() + 5 * 60000);
      const resolvedAt = incident.status === "resolved" ? new Date(acknowledgedAt.getTime() + 45 * 60000) : null;
      const statusHistory = [
        { status: "open", changedAt: createdAt, changedBy: owner },
        { status: "acknowledged", changedAt: acknowledgedAt, changedBy: owner },
      ];
      if (resolvedAt) statusHistory.push({ status: "resolved", changedAt: resolvedAt, changedBy: owner });

      await Incident.findOneAndUpdate(
        { service: incident.service, title: incident.title, createdBy: owner },
        {
          $set: {
            ...incident,
            createdBy: owner,
            acknowledgedBy: owner,
            acknowledgedAt,
            resolvedBy: resolvedAt ? owner : null,
            resolvedAt,
            statusHistory,
            createdAt,
          },
        },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
      );
    }

    console.info("CloudPulse demo data seeded. No credentials were printed.");
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch((error) => {
  console.error(`CloudPulse seed failed: ${error.message}`);
  process.exitCode = 1;
});
