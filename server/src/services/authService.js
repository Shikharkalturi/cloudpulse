import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/env.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";

const SALT_ROUNDS = 12;

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
  };
}

function createAccessToken(user) {
  return jwt.sign({ role: user.role }, getJwtSecret(), {
    subject: user.id,
    expiresIn: "1h",
  });
}

export async function register({ email, password }) {
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  let user;

  try {
    user = await User.create({ email, passwordHash, role: "member" });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, "EMAIL_IN_USE", "An account with this email already exists");
    }
    throw error;
  }

  return { user: publicUser(user) };
}

export async function login({ email, password }) {
  const user = await User.findOne({ email }).select("+passwordHash");
  const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!passwordMatches) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  }

  return {
    accessToken: createAccessToken(user),
    tokenType: "Bearer",
    expiresIn: 3600,
    user: publicUser(user),
  };
}

export async function getCurrentUser(id) {
  const user = await User.findById(id);
  if (!user) {
    throw new AppError(401, "UNAUTHORIZED", "The account for this token no longer exists");
  }
  return publicUser(user);
}
