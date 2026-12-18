import mongoose from "mongoose";
import logger from "./logger.js";

export async function connectDatabase(uri) {
  await mongoose.connect(uri);
  logger.info("Connected to MongoDB");
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
