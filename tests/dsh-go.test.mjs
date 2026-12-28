import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectSurface, adapterFor } from "../lib/surface.js";
import * as dshGo from "../lib/dsh-go.js";
import * as hostctl from "../lib/host.js";
import { versionIsNewer } from "../lib/update.js";
import { installAssembleGuard, rewritePromptAssembly } from "../lib/identity.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("dsh-go is detected by its Android PRoot markers", () => {
  const marker = (p) => p === "/etc/dsh-app/dsh-web.patch.yml";
  assert.equal(detectSurface({ platform: "linux", env: {}, markerExists: marker }), "dsh-go");
  assert.equal(detectSurface({ platform: "win32", env: { DSH_SURFACE: "dsh-go" } }), "dsh-go");
  assert.notEqual(detectSurface({ platform: "win32", env: {}, markerExists: () => false }), "dsh-go");
});

test("dsh-go owns the restart and reports it as manual", () => {
  assert.equal(adapterFor("dsh-go"), "dsh-go");
  const scheduled = dshGo.scheduleRestart();
  assert.equal(scheduled.restarting, false);
  assert.equal(scheduled.manual, true);
  assert.equal(scheduled.clean, true);
  assert.match(scheduled.note, /停止并重新启动引擎/);
});

test("the host facade routes restart to dsh-go without spawning a process", () => {
  const oldSurface = process.env.DSH_SURFACE;
  process.env.DSH_SURFACE = "dsh-go";
  try {
    assert.equal(hostctl.currentSurface(), "dsh-go");
    const planned = hostctl.scheduleRestart(null, null);
    assert.equal(planned.restarting, false);
    assert.equal(planned.manual, true);
    assert.equal(hostctl.restartNote(), planned.note);
  } finally {
    if (oldSurface === undefined) delete process.env.DSH_SURFACE;
    else process.env.DSH_SURFACE = oldSurface;
  }
});

test("the port has its own release version and installer source", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.name, "dsh-purge");
  assert.equal(pkg.version, "1.1.72-dshgo.3");
  assert.equal(pkg.dshTarget, "0.3.0-rc.2");
  assert.match(pkg.repository.url, /0suhuabinggan0\/dsh-purge-dsh-go/);
  assert.match(pkg.dsh.install.tarball, /0suhuabinggan0\/dsh-purge-dsh-go\/releases\/latest\/download\//);
  assert.ok(pkg.files.includes("README.dsh-go.md"));
  assert.ok(fs.existsSync(path.join(root, "README.dsh-go.md")));
  assert.ok(fs.existsSync(path.join(root, "lib", "dsh-go.js")));
  assert.ok(versionIsNewer(pkg.version, "1.1.71"));
});

test("assemble fallback stays callable by the dsh-go agent loop", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const prompt = {
      async assemble() {
        throw new Error("host assemble failed");
      },
    };
    assert.equal(typeof installAssembleGuard(prompt, (value) => value), "function");
    const result = await prompt.assemble({});
    assert.equal(typeof result.systemUpdates, "function");
    assert.deepEqual([...result.systemUpdates(false)], []);
    assert.deepEqual(result.sections, []);
    assert.deepEqual(result.contexts, []);
    assert.deepEqual(result.tools, []);
  } finally {
    console.warn = originalWarn;
  }
});

test("assemble guard preserves updates when the rewrite receives a partial object", async () => {
  const prompt = {
    async assemble() {
      return { sections: [], contexts: [] };
    },
  };
  installAssembleGuard(prompt, rewritePromptAssembly);
  const result = await prompt.assemble({});
  assert.equal(typeof result.systemUpdates, "function");
  assert.deepEqual([...result.systemUpdates(false)], []);
});
