import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";

const host = process.env.BUILD_HOST || "127.0.0.1";
const port = Number(process.env.BUILD_PORT || 8787);
const token = process.env.BUILD_TOKEN || "";
if (host !== "127.0.0.1" && token.length < 24) throw new Error("A BUILD_TOKEN of at least 24 characters is required for non-loopback binds");
const ARTIFACT_TTL_MS = 15 * 60 * 1000;
const artifacts = new Map();
async function cleanExpiredArtifacts() {
  const now = Date.now();
  for (const [id, artifact] of artifacts) {
    if (now - artifact.createdAt >= ARTIFACT_TTL_MS) {
      artifacts.delete(id);
      await rm(artifact.dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
const equalToken = (provided = "") => {
  const a = Buffer.from(String(provided)); const b = Buffer.from(token);
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
};
const send = (res, code, data, headers = {}) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", ...headers }); res.end(JSON.stringify(data)); };
const readBody = (req) => new Promise((resolve, reject) => {
  let text = ""; let bytes = 0; let oversized = false;
  req.on("data", (chunk) => {
    if (oversized) return;
    bytes += chunk.length;
    if (bytes > 512_000) { oversized = true; reject(new Error("Request exceeds 512 KB")); return; }
    text += chunk.toString("utf8");
  });
  req.on("end", () => {
    if (oversized) return;
    try { resolve(JSON.parse(text)); } catch { reject(new Error("Invalid JSON")); }
  });
  req.on("error", reject);
});
function run(command, args, cwd, timeout = 120_000) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, HOME: cwd }, shell: false });
    let log = ""; const append = (chunk) => { log += chunk.toString(); if (log.length > 100_000) log = log.slice(-100_000); };
    child.stdout.on("data", append); child.stderr.on("data", append);
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.on("error", (e) => { clearTimeout(timer); resolve({ code: 127, log: `${log}\n${e.message}` }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? 1, log }); });
  });
}
const server = http.createServer(async (req, res) => {
  await cleanExpiredArtifacts();
  res.setHeader("access-control-allow-origin", "*"); res.setHeader("access-control-allow-headers", "content-type, authorization"); res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/health" && req.method === "GET") return send(res, 200, { ok: true, compiler: process.env.PSP_GCC || "psp-gcc" });
  const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!equalToken(supplied)) return send(res, 401, { error: "Unauthorized: set the runner token" });
  if (url.pathname === "/build" && req.method === "POST") {
    let body; try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    if (typeof body.source !== "string" || !body.source.trim() || Buffer.byteLength(body.source, "utf8") > 200_000) return send(res, 400, { error: "source must be non-empty C text under 200 KB" });
    const dir = await mkdtemp(path.join(os.tmpdir(), "psp-build-"));
    try {
      await writeFile(path.join(dir, "main.c"), body.source, { mode: 0o600 });
      // Fixed build recipe; user input is never interpreted as a command or Makefile.
      await writeFile(path.join(dir, "Makefile"), "TARGET = EBOOT\nOBJS = main.o\nINCDIR =\nCFLAGS = -O2 -G0 -Wall\nCXXFLAGS = $(CFLAGS) -fno-exceptions -fno-rtti\nASFLAGS = $(CFLAGS)\nLIBS =\nBUILD_PRX = 1\nEXTRA_TARGETS = EBOOT.PBP\nPSP_EBOOT_TITLE = PSP Blocks\nPSPSDK := $(shell psp-config --pspsdk-path)\ninclude $(PSPSDK)/lib/build.mak\n");
      const result = await run("make", ["-f", "Makefile"], dir, 120_000);
      let eboot = null;
      if (result.code === 0) { try { await readFile(path.join(dir, "EBOOT.PBP")); const id = randomBytes(18).toString("hex"); artifacts.set(id, { dir, createdAt: Date.now() }); eboot = `/artifact/${id}`; } catch { result.code = 1; result.log += "\nBuild reported success but EBOOT.PBP was not produced."; } }
      if (!eboot) await rm(dir, { recursive: true, force: true });
      return send(res, result.code === 0 ? 200 : 422, { ok: result.code === 0, log: result.log || (result.code === 0 ? "Build completed." : "Build failed without compiler output."), eboot });
    } catch (e) { await rm(dir, { recursive: true, force: true }); return send(res, 500, { error: e.message }); }
  }
  const artifact = url.pathname.match(/^\/artifact\/([a-f0-9]{36})$/);
  if (artifact && req.method === "GET") {
    const stored = artifacts.get(artifact[1]); if (!stored) return send(res, 404, { error: "Artifact expired or not found" });
    try { const data = await readFile(path.join(stored.dir, "EBOOT.PBP")); res.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": "attachment; filename=EBOOT.PBP" }); return res.end(data); } catch { artifacts.delete(artifact[1]); return send(res, 404, { error: "Artifact not found" }); }
  }
  return send(res, 404, { error: "Not found" });
});
server.listen(port, host, () => console.log(`PSP build runner listening on http://${host}:${port}`));
