const fs = require("fs");

const envPath = ".env";
const original = fs.readFileSync(envPath, "utf8");
const lines = original.split(/\r?\n/);

function parseValue(line) {
  const separator = line.indexOf("=");
  if (separator < 1) return null;

  const key = line.slice(0, separator).trim();
  let value = line.slice(separator + 1).trim();
  const quote =
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
      ? value[0]
      : "";

  if (quote) value = value.slice(1, -1);
  return { key, value, quote };
}

const entries = new Map(
  lines
    .map(parseValue)
    .filter(Boolean)
    .map((entry) => [entry.key, entry])
);

const password = entries.get("PASSWORD")?.value;
if (!password) {
  console.error("PASSWORD is missing or empty; no changes were made.");
  process.exit(1);
}

const connectionNames = new Set(["DATABASE_URL", "DIRECT_URL"]);
let updatedCount = 0;

const updatedLines = lines.map((line) => {
  const entry = parseValue(line);
  if (!entry || !connectionNames.has(entry.key)) return line;

  let connectionUrl;
  try {
    connectionUrl = new URL(entry.value);
  } catch {
    console.error(`${entry.key} is not a valid URL; no changes were made.`);
    process.exit(1);
  }

  connectionUrl.password = password;
  updatedCount += 1;

  const quote = entry.quote || '"';
  return `${entry.key}=${quote}${connectionUrl.toString()}${quote}`;
});

if (updatedCount !== 2) {
  console.error("Both DATABASE_URL and DIRECT_URL are required; no changes were made.");
  process.exit(1);
}

const newline = original.includes("\r\n") ? "\r\n" : "\n";
fs.writeFileSync(envPath, updatedLines.join(newline), "utf8");
console.log("Updated DATABASE_URL and DIRECT_URL with the encoded password.");
