import { Pool } from "pg";
import { spawn } from "node:child_process";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required when starting EnigmaCast in Docker.");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
let connected = false;
for (let attempt = 1; attempt <= 30; attempt += 1) {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key text PRIMARY KEY,
        value text NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    connected = true;
    break;
  } catch (error) {
    console.log(`Waiting for PostgreSQL (${attempt}/30): ${error instanceof Error ? error.message : "connection failed"}`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
await pool.end();
if (!connected) {
  console.error("PostgreSQL did not become available in time.");
  process.exit(1);
}

console.log("Database schema is ready.");
// HOSTNAME controls Next.js's bind address here, not the NAS address used by clients.
// Always bind inside the container to all interfaces; use BRIDGE_PUBLIC_URL for the LAN URL.
const serverEnv = { ...process.env, HOSTNAME: "0.0.0.0", PORT: process.env.PORT || "3333" };
console.log(`Starting EnigmaCast on ${serverEnv.HOSTNAME}:${serverEnv.PORT}.`);
const server = spawn(process.execPath, ["server.js"], { stdio: "inherit", env: serverEnv });
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
