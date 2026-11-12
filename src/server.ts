import { createDiagnoseServer } from "./api/diagnose.js";

const rawPort = process.env.PORT ?? "3000";
const port = Number(rawPort);
const host = process.env.HOST ?? "0.0.0.0";

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const server = createDiagnoseServer();
server.on("error", (error) => {
  console.error(`DIAG API server failed: ${error.message}`);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`DIAG API listening on ${host}:${port}`);
});
