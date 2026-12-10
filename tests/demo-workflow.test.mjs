import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

test("QUOR: fund, publish, submit, approve, settle, and cash out without replay or overspend", { timeout: 45000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "quor-workflow-"));
  const listener = net.createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));

  const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    env: { ...process.env, QUOR_DEMO: "1", QUOR_DB_PATH: join(dir, "database.json"),
      DATABASE_PROVIDER: "json", PAYMENT_PROVIDER: "mock", KYC_PROVIDER: "mock",
      PORT: String(port), NODE_ENV: "development", VITE_API_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", bytes => { output += bytes; });
  child.stderr.on("data", bytes => { output += bytes; });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill("SIGTERM");
      await exit;
    }
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    try {
      const res = await fetch(base + "/api/health", { signal: AbortSignal.timeout(500) });
      if (res.ok) {
        assert.deepEqual(await res.json(), { status: "ok", demo: true });
        ready = true;
        break;
      }
    } catch {}
    await delay(100);
  }
  assert.ok(ready, output || "Demo server did not start");
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<div id="root">/);

  async function request(path, { token, body, status = 200 } = {}) {
    const res = await fetch(base + "/api" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
    const json = await res.json();
    assert.equal(res.status, status, `${path}: ${JSON.stringify(json)}`);
    return json;
  }
  const login = role => request("/auth/login", { body: { email: role + "@quor.demo", password: "quor-local-demo" } });
  const creator = (await login("creator")).token;
  const clipper = (await login("clipper")).token;
  const admin = (await login("admin")).token;
  const second = await request("/auth/signup", { status: 201, body: {
    name: "Demo Clipper Two", role: "clipper", email: "clipper2@example.test", password: "test-only-password",
  } });

  const launch = { title: "Synthetic campaign", sourceVideoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    cpm: 1000, budget: 1500, instructions: "Demo only", platform: "youtube", minDuration: 15,
    deadline: "2099-12-31", campaignType: "clipping" };
  await request("/campaigns", { token: creator, body: launch, status: 400 });
  await request("/demo/funds", { token: clipper, body: { amountPaise: 200000 }, status: 403 });
  await request("/payments/create-order", { token: creator, body: { amountPaise: 200000 }, status: 409 });
  const funded = await request("/demo/funds", { token: creator, body: { amountPaise: 200000 }, status: 201 });
  assert.equal(funded.profile.walletBalance, 2000);
  const { campaign } = await request("/campaigns", { token: creator, body: launch, status: 201 });
  assert.equal(campaign.escrowBalance, 1500);
  assert.equal((await request("/creator/profile", { token: creator })).profile.walletBalance, 500);

  const path = `/campaigns/${campaign.id}/submissions`;
  const firstUrl = { submittedUrl: "https://www.youtube.com/shorts/DEFabc12345" };
  const secondUrl = { submittedUrl: "https://www.youtube.com/shorts/GHIdef67890" };
  const first = (await request(path, { token: clipper, body: firstUrl, status: 201 })).submission;
  await request(path, { token: clipper, body: firstUrl, status: 400 });
  await request(path, { token: second.token, body: secondUrl, status: 403 });
  await request("/admin/kyc/" + second.id, { token: admin, body: { status: "Verified" } });
  const next = (await request(path, { token: second.token, body: secondUrl, status: 201 })).submission;
  await request(path, { token: second.token, status: 403 });
  assert.equal((await request(path, { token: creator })).length, 2);
  for (const submission of [first, next]) {
    await request(`/submissions/${submission.id}/review`, { token: creator, body: { status: "Approved" } });
  }
  await request("/cron/track-views", { body: {}, status: 401 });
  await request("/cron/track-views", { token: clipper, body: {}, status: 403 });
  const record = () => request("/cron/track-views", { token: admin, body: {} });
  const ticks = await Promise.all([record(), record()]);
  assert.deepEqual(ticks.map(result => result.updatedClipsCount).sort(), [0, 2]);
  const [finished] = await request("/campaigns");
  assert.equal(finished.escrowBalance, 0);
  assert.equal(finished.spent, 1500);
  const balance = async token => (await request("/clipper/profile", { token })).balance;
  assert.equal((await balance(clipper)).availableBalance, 800);
  assert.equal((await request("/submissions/my", { token: clipper }))[0].recordedEarnings, 800);
  assert.equal((await balance(second.token)).availableBalance, 400);
  await request(`/submissions/${first.id}/review`, { token: second.token, body: { status: "Approved" }, status: 400 });

  const withdrawal = () => fetch(base + "/api/clipper/payouts", { method: "POST",
    headers: { Authorization: `Bearer ${clipper}`, "Content-Type": "application/json" },
    body: JSON.stringify({ amount: 500 }),
  });
  const attempts = await Promise.all([withdrawal(), withdrawal()]);
  assert.deepEqual(attempts.map(res => res.status).sort(), [201, 400]);
  const { request: payout } = await attempts.find(res => res.status === 201).json();
  assert.equal((await balance(clipper)).pendingWithdrawal, 500);
  const payoutPath = "/admin/payouts/" + payout.id;
  await request(payoutPath, { token: admin, body: { status: "Completed" } });
  await request(payoutPath, { token: admin, body: { status: "Completed" }, status: 400 });
  const final = await balance(clipper);
  assert.equal(final.totalEarned, 800);
  assert.equal(final.totalWithdrawn, 500);
  assert.equal(final.availableBalance, 300);
});
