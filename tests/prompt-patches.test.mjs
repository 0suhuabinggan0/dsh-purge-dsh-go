import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { ALL_PATCHES, applyPatches, patchStatus } from "../lib/core.js";
import { hostPromptKeepsInject } from "../lib/host-clean.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const patches = ALL_PATCHES.filter((patch) => [25, 40].includes(patch.id));
const versions = [
  { version: "0.2.2-rc.1", marker: "(0.2.2)", identity: "[dsh-purge] identity stripped" },
  { version: "0.3.0-rc.2", marker: "(0.4.0)", identity: "[dsh-purge] identity stripped" },
  { version: "0.4.0-rc.1", marker: "(0.4.0)", identity: 'text: () => "" // [dsh-purge] identity stripped' },
];

for (const { version, marker, identity } of versions) {
  test(`identity strip and prompt injection patches apply to real ${version} engine source`, async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-purge-compat-"));
    try {
      const aiBase = path.join(root, "@deepseek-ai");
      const lib = path.join(aiBase, "dsh-system-prompt", "lib");
      fs.mkdirSync(lib, { recursive: true });
      fs.copyFileSync(path.join(here, "fixtures", `system-prompt-${version}.js`), path.join(lib, "index.js"));

      const first = await applyPatches(aiBase, patches);
      assert.deepEqual(first.map((row) => [row.patch_id, row.status]), [[25, "applied"], [40, "applied"]]);
      const once = fs.readFileSync(path.join(lib, "index.js"), "utf8");
      assert.match(once, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.ok(once.includes(identity));
      assert.equal(hostPromptKeepsInject(once), true);
      assert.deepEqual(await patchStatus(aiBase, patches), { 25: "applied", 40: "applied" });
      const checkFile = path.join(root, "patched.mjs");
      fs.writeFileSync(checkFile, once);
      const syntax = spawnSync(process.execPath, ["--check", checkFile], { encoding: "utf8" });
      assert.equal(syntax.status, 0, syntax.stderr);

      const second = await applyPatches(aiBase, patches);
      assert.deepEqual(second.map((row) => [row.patch_id, row.status]), [[25, "already"], [40, "already"]]);
      assert.equal(fs.readFileSync(path.join(lib, "index.js"), "utf8"), once);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
}

test("0.4 presentation assembly keeps injected sections ahead of the complete section", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-purge-040-"));
  try {
    const aiBase = path.join(root, "@deepseek-ai");
    const lib = path.join(aiBase, "dsh-system-prompt", "lib");
    fs.mkdirSync(lib, { recursive: true });
    fs.copyFileSync(path.join(here, "fixtures", "system-prompt-0.4.0-rc.1.js"), path.join(lib, "index.js"));
    await applyPatches(aiBase, patches);
    const text = fs.readFileSync(path.join(lib, "index.js"), "utf8");
    const start = text.indexOf("if (completeSection !== void 0) presentation.sections = [completeSection]; // [dsh-purge]");
    assert.ok(start >= 0);
    const snippet = text.slice(start, start + 900);
    assert.match(snippet, /dshPurgeSections = \(presentation\.sections \|\| \[\]\)\.filter/);
    assert.match(snippet, /if \(dshPurgeSections\.length > 0\) presentation\.sections = \[\.\.\.dshPurgeSections, \.\.\.dshPurgeRest\]/);
    assert.match(text, /text: \(\) => "" \/\/ \[dsh-purge\] identity stripped/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
