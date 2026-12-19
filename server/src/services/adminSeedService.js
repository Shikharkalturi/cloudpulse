import bcrypt from "bcrypt";
import { z } from "zod";
import User from "../models/User.js";

const adminSeedSchema = z.object({
  ADMIN_EMAIL: z.string().email().transform((value) => value.trim().toLowerCase()),
  ADMIN_PASSWORD: z
    .string()
    .min(12, "ADMIN_PASSWORD must have at least 12 characters")
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "ADMIN_PASSWORD must be at most 72 bytes"),
});

export function parseAdminSeedCredentials(env) {
  return adminSeedSchema.parse(env);
}

export async function getOrCreateSeedAdmin({ ADMIN_EMAIL: email, ADMIN_PASSWORD: password }) {
  const ensureAdmin = (user) => {
    if (user.role !== "admin") {
      throw new Error("The configured admin email already belongs to a non-admin account");
    }
    return user;
  };

  const existing = await User.findOne({ email });
  if (existing) {
    return ensureAdmin(existing);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    return await User.create({ email, passwordHash, role: "admin" });
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }

    const concurrent = await User.findOne({ email });
    if (!concurrent) {
      throw error;
    }
    return ensureAdmin(concurrent);
  }
}
