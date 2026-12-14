const fs = require("fs");
const { Client } = require("pg");

function loadEnvironment(path) {
  const variables = {};

  for (const rawLine of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator < 1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    variables[key] = value;
  }

  return variables;
}

function classifyError(error) {
  const categories = {
    "28P01": "authentication_failed",
    "3D000": "database_not_found",
    ENOTFOUND: "dns_failed",
    ECONNREFUSED: "connection_refused",
    ETIMEDOUT: "timeout",
    CONNECT_TIMEOUT: "timeout",
    SELF_SIGNED_CERT_IN_CHAIN: "ssl_certificate_error"
  };

  return {
    code: error.code || "UNKNOWN",
    category: categories[error.code] || "connection_error"
  };
}

async function testConnection(name, connectionString) {
  if (!connectionString) {
    return { name, ok: false, category: "missing" };
  }

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 12_000,
    query_timeout: 12_000,
    application_name: "impact_beacon_connection_test"
  });

  try {
    await client.connect();
    const result = await client.query(
      "SELECT 1 AS connection_test, current_database() IS NOT NULL AS database_selected"
    );

    return {
      name,
      ok:
        result.rows[0].connection_test === 1 &&
        result.rows[0].database_selected === true,
      query: "SELECT 1"
    };
  } catch (error) {
    return { name, ok: false, ...classifyError(error) };
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  const environment = loadEnvironment(".env");

  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    const result = await testConnection(name, environment[name]);
    console.log(JSON.stringify(result));
  }
}

main().catch(() => {
  console.error(JSON.stringify({ ok: false, category: "test_runner_error" }));
  process.exitCode = 1;
});
