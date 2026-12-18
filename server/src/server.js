import "dotenv/config";
import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { loadConfig } from "./config/env.js";
import logger from "./config/logger.js";

async function startServer() {
  const config = loadConfig();
  await connectDatabase(config.MONGODB_URI);

  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT }, "CloudPulse API is listening");
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, "Shutting down CloudPulse API");
    server.close(async (error) => {
      if (error) {
        logger.error({ err: error }, "HTTP server shutdown failed");
        process.exitCode = 1;
      }
      await disconnectDatabase();
      process.exit();
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

startServer().catch((error) => {
  logger.fatal(
    { errorType: error.name },
    "CloudPulse API failed to start; check required configuration and database availability",
  );
  process.exitCode = 1;
});
