import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { test } from "node:test";

const day = (offset) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("calendar edits update both counter types and their current streaks", async () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), "ascent-calendar-"));
  writeFileSync(path.join(dataDir, "counters.json"), JSON.stringify({ counters: [{
    id: "migrated", name: "Old counter", kind: "streak", createdAt: `${day(-3)}T00:00:00Z`,
    startedAt: day(-3), streak: 3, lastCheckIn: day(-1), position: 0,
    history: [{ type: "created", date: day(-3) }, { type: "check-in", date: day(-1), migrated: true }],
  }] }));
  const port = await freePort();
  const server = spawn(process.execPath, ["viewer/server.js"], {
    cwd: path.resolve("."), env: { ...process.env, DATA_DIR: dataDir, PORT: String(port) }, stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;
  const request = async (url, method = "GET", body) => {
    const response = await fetch(`${base}${url}`, {
      method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json() };
  };
  try {
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      if (server.exitCode !== null) break;
      try { await fetch(`${base}/health`); ready = true; break; } catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
    }
    assert.ok(ready, "server starts");

    const streak = (await request("/api/counters", "POST", { name: "Training", kind: "streak" })).data.counter;
    const editStreak = async (offset, active) => (await request(`/api/counters/${streak.id}/days/${day(offset)}`, "PUT", { active })).data.counter;
    await editStreak(-2, true);
    assert.equal((await editStreak(0, true)).value, 1);
    let updated = await editStreak(-1, true);
    assert.equal(updated.value, 3);
    assert.equal(updated.periods.at(-1).days, 3);
    updated = await editStreak(-1, false);
    assert.equal(updated.value, 1);
    assert.equal((await editStreak(0, false)).value, 0);
    assert.equal((await request(`/api/counters/${streak.id}/record`, "POST")).data.counter.value, 1);

    const migrated = (await request(`/api/counters/migrated/days/${day(-2)}`, "PUT", { active: false })).data.counter;
    assert.equal(migrated.streak, 1);
    updated = (await request("/api/counters/migrated/record", "POST")).data.counter;
    assert.equal(updated.value, 2);
    assert.ok(!updated.history.some((event) => event.type === "check-in" && event.date === day(-2)));

    const since = (await request("/api/counters", "POST", { name: "No sweets", kind: "since", startedAt: day(-10) })).data.counter;
    const editSince = async (offset, active) => (await request(`/api/counters/${since.id}/days/${day(offset)}`, "PUT", { active })).data.counter;
    assert.equal((await editSince(-1, false)).value, 1);
    updated = await editSince(-5, false);
    assert.equal(updated.startedAt, day(-1));
    assert.equal(updated.periods.at(-1).days, 1);
    updated = await editSince(-1, true);
    assert.equal(updated.startedAt, day(-5));
    assert.equal(updated.value, 5);
    assert.equal((await editSince(-5, true)).value, 10);
    assert.equal((await editSince(0, false)).value, 0);
    assert.equal((await editSince(0, true)).value, 10);
    assert.equal((await request(`/api/counters/${since.id}/days/${day(-11)}`, "PUT", { active: false })).status, 400);
    assert.equal((await request(`/api/counters/${streak.id}/days/${day(1)}`, "PUT", { active: true })).status, 400);
    assert.equal((await request("/api/counters")).data.counters.find((counter) => counter.id === since.id).value, 10);
  } finally {
    server.kill();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
