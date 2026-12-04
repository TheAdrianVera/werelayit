import { readFileSync, existsSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

loadEnv(".env.local");

const connectionString =
  process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
if (!connectionString) {
  console.error("DATABASE_URL is not set in .env.local.");
  process.exit(1);
}

const sql = neon(connectionString);
await sql.query(readFileSync("sql/drivers.sql", "utf8"));
await sql.query(readFileSync("sql/app-documents.sql", "utf8"));

const rosterPath = existsSync("data/drivers.json")
  ? "data/drivers.json"
  : "src/lib/drivers.seed.json";
const roster = JSON.parse(readFileSync(rosterPath, "utf8"));
if (!Array.isArray(roster)) {
  console.error(`${rosterPath} is not a list of drivers.`);
  process.exit(1);
}

const existing = await sql`SELECT count(*)::int AS count FROM drivers`;
const count = Number(existing[0]?.count ?? 0);
if (count > 0) {
  console.log(`drivers table ready. ${count} rows already stored. Seed skipped.`);
  process.exit(0);
}

for (const driver of roster) {
  if (!driver || typeof driver.id !== "string" || typeof driver.name !== "string") {
    console.error(`${rosterPath} has a driver row that cannot be stored.`);
    process.exit(1);
  }
  await sql`
    INSERT INTO drivers (id, name, phone, email, home_address, created_at, updated_at)
    VALUES (
      ${driver.id}::uuid,
      ${driver.name},
      ${typeof driver.phone === "string" ? driver.phone : ""},
      ${typeof driver.email === "string" ? driver.email : ""},
      ${typeof driver.homeAddress === "string" ? driver.homeAddress : ""},
      ${typeof driver.createdAt === "string" ? driver.createdAt : new Date().toISOString()},
      ${typeof driver.updatedAt === "string" ? driver.updatedAt : new Date().toISOString()}
    )
    ON CONFLICT (id) DO NOTHING
  `;
}

const after = await sql`SELECT count(*)::int AS count FROM drivers`;
console.log(
  `drivers table ready. Inserted ${Number(after[0]?.count ?? 0)} drivers from ${rosterPath}.`,
);

function loadEnv(filePath) {
  if (!existsSync(filePath)) return;
  const text = readFileSync(filePath, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq);
    let value = trimmed.slice(eq + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}
