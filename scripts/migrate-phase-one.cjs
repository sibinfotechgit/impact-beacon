const fs = require("node:fs");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");

async function main() {
  loadEnvConfig(process.cwd());
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Database URL is required.");
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(fs.readFileSync(require.resolve("./phase-one.sql"), "utf8"));
    await client.query(fs.readFileSync(require.resolve("./phase-one-masters.sql"), "utf8"));
    await client.query("COMMIT");
    console.log("Phase 1 migration applied.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Phase 1 migration failed:", error.code || error.message);
  process.exitCode = 1;
});
