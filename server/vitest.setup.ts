import { prepareVitestEnvironment } from "./src/config/test-db-guard.js";

// Validates NODE_ENV and DATABASE_URL BEFORE assigning any defaults and never
// loads server/.env so remote production databases cannot be reached in tests.
prepareVitestEnvironment(process.env);
