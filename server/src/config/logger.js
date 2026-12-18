import pino from "pino";

const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : process.env.LOG_LEVEL || "info",
  redact: {
    paths: ["req.headers.authorization", "password", "passwordHash", "token"],
    censor: "[REDACTED]",
  },
});

export default logger;
