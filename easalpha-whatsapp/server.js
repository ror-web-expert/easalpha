// EasAlpha WhatsApp gateway, started from the environment. The sessions and routes are in gateway.js.
//   PORT (3010), SESSIONS_DIR (./sessions), LOG_LEVEL (info)
//   WHATSAPP_GATEWAY_TOKEN  shared with the API; without it the gateway answers nobody
//   EASALPHA_API_URL        where delivered, read and STOP are reported (http://api:3001); unset: not reported
import path from "node:path";
import pino from "pino";
import { createGateway } from "./gateway.js";

const PORT = Number(process.env.PORT || 3010);
const log = pino({ level: process.env.LOG_LEVEL || "info" });
const token = process.env.WHATSAPP_GATEWAY_TOKEN || "";

// One session's failure must not stop the gateway: under Node 20 an unhandled rejection ends the process, and every
// linked phone with it.
process.on("unhandledRejection", (err) => log.error({ err: err?.message || String(err) }, "unhandled rejection"));
if (!token) log.error("WHATSAPP_GATEWAY_TOKEN is not set: every request is refused until it is");

export const gateway = createGateway({ root: path.resolve(process.env.SESSIONS_DIR || "./sessions"), token, apiUrl: process.env.EASALPHA_API_URL || "", log });
gateway.resume();

export const server = gateway.app.listen(PORT, () => log.info({ port: PORT }, "easalpha-whatsapp gateway listening"));

// A deploy stops the container with SIGTERM: write what is still in memory, then go.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    gateway.flush();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
