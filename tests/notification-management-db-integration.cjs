const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL ||
      "postgres://postgres:postgres@127.0.0.1:5432/notification_test",
    connectionTimeoutMillis: 10000,
  });

  await client.connect();
  try {
    await client.query(read("tests/notification-management-db-fixture.sql"));
    await client.query(read("supabase/migrations/20261220130000_smart_notification_management_foundation.sql"));
    await client.query(read("supabase/migrations/20261221115015_system_admin_notification_health.sql"));
    await client.query(read("supabase/migrations/20261221130000_system_admin_notification_inbox.sql"));
    await client.query(read("supabase/migrations/20261221143000_fix_personal_notification_installation_access.sql"));
    const result = await client.query(read("tests/notification-management-db-assertions.sql"));
    console.log(result.at(-1)?.rows?.[0]?.result || "Notification database integration tests completed.");
  } finally {
    await client.end();
  }
}

main().catch(error => {
  console.error("Notification database integration tests failed:", error);
  process.exitCode = 1;
});
