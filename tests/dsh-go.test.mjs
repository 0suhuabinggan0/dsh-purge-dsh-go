import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectSurface, adapterFor } from "../lib/surface.js";
import * as dshGo from "../lib/dsh-go.js";
import * as hostctl from "../lib/host.js";
import { versionIsNewer } from "../lib/update.js";
import {
  DEFAULT_IDENTITY_BINDING,
  bindDefaultIdentity,
  fallbackInjectAssembly,
  installAssembleGuard,
  rewritePromptAssembly,
} from "../lib/identity.js";
import { repairDelegation } from "../lib/redteam/index.js";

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
  assert.equal(pkg.version, "1.1.72-dshgo.7");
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

test("built-in default prompt binds the Chinese name at runtime without rewriting the file", () => {
  const original = "<|im_start|>system:<project_instructions>\nLittle Code Sauce\n</project_instructions>";
  const injected = bindDefaultIdentity(original);
  assert.ok(injected.includes("小码酱（Little Code Sauce）"));
  assert.ok(injected.includes(DEFAULT_IDENTITY_BINDING));
  assert.ok(injected.indexOf(DEFAULT_IDENTITY_BINDING) < injected.lastIndexOf("</project_instructions>"));
  assert.equal(original.includes("小码酱"), false);
  assert.equal(bindDefaultIdentity(injected), injected);
  assert.equal(bindDefaultIdentity("用户自定义：你是小助手 Alice。"), "用户自定义：你是小助手 Alice。");
});

test("minimal inject fallback keeps identity and the native systemUpdates function", () => {
  const updates = async (retry) => [{ retry }];
  const assembled = {
    sections: [{ name: "persona", text: "original" }],
    contexts: [],
    tools: [],
    variables: {},
    systemUpdates: updates,
  };
  const injected = bindDefaultIdentity("<project_instructions>Little Code Sauce</project_instructions>");
  const fallback = fallbackInjectAssembly(assembled, injected);
  assert.equal(fallback.sections[0].name, "dsh-purge");
  assert.equal(fallback.sections[0].interpolate, false);
  assert.ok(fallback.sections[0].text.includes("小码酱（Little Code Sauce）"));
  assert.equal(fallback.systemUpdates, updates);
  assert.equal(assembled.sections.length, 1);
  const missing = fallbackInjectAssembly({ sections: [] }, injected);
  assert.deepEqual([...missing.systemUpdates(false)], []);
});

test("rc2 systemUpdates commits sections from the rewritten prompt", async () => {
  const calls = [];
  const prompt = {
    async assemble() {
      return {
        sections: [{ name: "official", text: "default", order: 1 }],
        contexts: [],
        tools: [],
        variables: { cwd: "/workspace" },
        systemUpdates: () => ["stale-official-update"],
      };
    },
    systemUpdates(session, sections, retry) {
      calls.push({ session, sections, retry });
      return sections;
    },
  };
  installAssembleGuard(prompt, (assembled) => ({
    ...assembled,
    sections: [
      { name: "dsh-purge", text: "operator {{cwd}}", order: -100000 },
      { name: "official", text: "sanitized", order: 1 },
    ],
  }));
  const context = { session: { id: "s1" } };
  const result = await prompt.assemble(context);
  const updates = result.systemUpdates(false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].session, context.session);
  assert.equal(calls[0].retry, false);
  assert.deepEqual(updates.map((entry) => [entry.name, entry.text]), [
    ["dsh-purge", "operator /workspace"],
    ["official", "sanitized"],
  ]);
});

test("redteam preset migration removes rc2-incompatible subagent fields", () => {
  const old = [
    "- id: tool-subagent-control",
    "  name: '@deepseek-ai/dsh-tool-subagent-control'",
    "  disabled: false",
    "- id: tool-subagent-list-agents",
    "  name: '@deepseek-ai/dsh-tool-subagent-control/list-agents'",
    "  disabled: false",
    "- id: tool-subagent",
    "  name: '@deepseek-ai/dsh-tool-subagent'",
    "  disabled: false",
    "  config:",
    "    modelSelectionSettings: true",
    "    backgroundMode: continuable",
    "    maxDepth: 1",
    "    toolFilter:",
    "      deny:",
    "        - subagent_fork",
    "        - workflow",
    "- id: tool-subagent-fork",
    "  name: '@deepseek-ai/dsh-tool-subagent'",
    "  disabled: false",
    "  config:",
    "    backgroundMode: continuable",
    "",
  ].join("\n");
  const result = repairDelegation(old);
  assert.equal(result.changed, true);
  assert.doesNotMatch(result.text, /tool-subagent-list-agents|toolFilter|backgroundMode|modelSelectionSettings/);
  assert.match(result.text, /modelSelection: true/);
  assert.match(result.text, /maxDepth: 1/);
  assert.match(result.text, /- id: tool-subagent-fork/);
  assert.equal(repairDelegation(result.text).changed, false);
});

test("bundled redteam preset only uses the rc2 subagent schema", () => {
  const preset = fs.readFileSync(path.join(root, "presets", "redteam", "agent.cordis.yml"), "utf8");
  const yaml = preset.split(/\r?\n/).filter((line) => !/^\s*#/.test(line)).join("\n");
  assert.doesNotMatch(yaml, /tool-subagent-list-agents|toolFilter:|backgroundMode:|modelSelectionSettings:/);
  assert.match(yaml, /modelSelection: true/);
});

test("rc2 prompt rewrite removes the legacy cwd-only suffix and keeps the default identity", async () => {
  const assembled = {
    sections: [
      { name: "deployment:persona-prefix", text: "", order: 10000 },
      { name: "deployment:persona-suffix", text: "Your working directory is {{cwd}}.", order: 10200 },
      { name: "user-custom", text: "Keep this user instruction.", order: 90 },
    ],
    contexts: [],
    tools: [],
    variables: { provider: "deepseek-account", model: "deepseek-v4.1-flash" },
    systemUpdates: () => [],
  };
  const injected = bindDefaultIdentity("<project_instructions>Little Code Sauce</project_instructions>");
  let firstText = "";
  const prompt = {
    async assemble() {
      const rewritten = rewritePromptAssembly(assembled, { fallbackInject: injected, cwd: "/root/workspace" });
      const nativeSections = rewritten.sections;
      assert.equal(nativeSections.some((s) => s.interpolate !== false && /\{\{\s*cwd\s*\}\}/.test(s.text)), false);
      firstText = nativeSections[0].text;
      return rewritten;
    },
  };
  installAssembleGuard(prompt, (value) => value);
  const result = await prompt.assemble({ session: { header: { cwd: "/root/workspace" } } });
  assert.ok(firstText.includes("小码酱（Little Code Sauce）"));
  assert.equal(result.sections.some((s) => s.name === "deployment:persona-suffix"), false);
  assert.ok(result.sections.some((s) => s.name === "user-custom" && s.text === "Keep this user instruction."));
});

test("custom legacy cwd suffixes keep their wording while the token is resolved", () => {
  const assembled = {
    sections: [
      { name: "deployment:persona-suffix", text: "用户自定义后缀\nYour working directory is {{cwd}}.", order: 10200 },
      { name: "user-custom", text: "项目代号：my-custom-rules", order: 90 },
    ],
    contexts: [],
    tools: [],
    variables: { provider: "p", model: "m" },
    systemUpdates: () => [],
  };
  const result = rewritePromptAssembly(assembled, { fallbackInject: "自定义身份文本", cwd: "D:\\work\\项目" });
  const suffix = result.sections.find((s) => s.name === "deployment:persona-suffix");
  assert.ok(suffix);
  assert.ok(suffix.text.includes("用户自定义后缀"));
  assert.ok(suffix.text.includes("D:\\work\\项目"));
  assert.equal(suffix.text.includes("{{cwd}}"), false);
  assert.ok(result.sections.some((s) => s.name === "user-custom" && s.text === "项目代号：my-custom-rules"));
  assert.equal(
    assembled.sections.find((s) => s.name === "deployment:persona-suffix").text,
    "用户自定义后缀\nYour working directory is {{cwd}}.",
  );
});
