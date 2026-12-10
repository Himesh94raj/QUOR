import { spawn } from "node:child_process";

const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
  stdio: "inherit",
  env: {
    ...process.env,
    QUOR_DEMO: "1",
    DATABASE_PROVIDER: "json",
    PAYMENT_PROVIDER: "mock",
    KYC_PROVIDER: "mock",
    VITE_API_URL: "",
    NODE_ENV: "development",
  },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", error => { console.error(error.message); process.exitCode = 1; });
child.on("exit", code => { process.exitCode = code ?? 1; });
