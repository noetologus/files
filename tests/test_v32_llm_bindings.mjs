/* v32.2: per-module LLM connections. Mathesis and the Workbench must be able to
   run different models at the same time, and no key may travel in a binding, an
   export or a handoff. These checks use the real profile store and the real
   export path, not a stub. */
import { createRequire } from "module";
import path from "path";
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const memory = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    get length() { return data.size; },
    key: (i) => [...data.keys()][i]
  };
};
globalThis.window = globalThis;
globalThis.localStorage = memory();
require(path.join(ROOT, "assets/mathesis/llm-client.js"));
require(path.join(ROOT, "assets/ui/llm-connections.js"));
const U = globalThis.U3VE;
const L = U.MathesisLLM;
const B = U.LLMConnections;

let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? " :: " + detail : ""}`); };
const store = globalThis.localStorage;

// Two profiles, two models, one key each.
const alpha = { name: "alpha", provider: "openai", baseUrl: "https://api.example/v1", model: "gpt-a", keyRef: "k-alpha" };
const beta = { name: "beta", provider: "qwen", baseUrl: "https://token-plan.maas.qwencodeapi.com/compatible-mode/v1",
               model: "qwen3-max", proxy: "http://localhost:8787", keyRef: "k-beta" };
L.saveProfile(store, alpha);
L.saveProfile(store, beta);

check("bindings-empty-by-default", JSON.stringify(B.doc(store).items) === JSON.stringify({ mathesis: "", workbench: "", solver: "", nexus: "" }),
  JSON.stringify(B.doc(store).items));
check("unknown-module-refused", B.bind("database", "alpha", store).ok === false);
check("unknown-profile-refused", B.bind("mathesis", "ghost", store).code === "BIND-NO-PROFILE", B.bind("mathesis", "ghost", store).code);

check("bind-mathesis-alpha", B.bind("mathesis", "alpha", store).ok === true);
check("bind-workbench-beta", B.bind("workbench", "beta", store).ok === true);

const m = B.resolve("mathesis", store);
const w = B.resolve("workbench", store);
check("two-modules-two-models", m.ok && w.ok && m.profile.model === "gpt-a" && w.profile.model === "qwen3-max",
  `${m.profile && m.profile.model} / ${w.profile && w.profile.model}`);
check("binding-is-independent", B.doc(store).items.mathesis === "alpha" && B.doc(store).items.workbench === "beta");
check("unbound-module-falls-back", B.resolve("solver", store).source === "active", B.resolve("solver", store).source);

const rows = B.describe(store);
check("describe-covers-every-module", rows.length === 4 && rows.map((r) => r.module).join(",") === "mathesis,workbench,solver,nexus");
check("describe-names-the-model", rows.find((r) => r.module === "workbench").model === "qwen3-max");

// A binding to a deleted profile must degrade, not throw.
L.deleteProfile(store, "beta");
const gone = B.bindingFor("workbench", store);
check("deleted-profile-is-flagged", gone.missing === true, JSON.stringify(gone));
check("deleted-profile-resolves-to-active", B.resolve("workbench", store).source === "active");
L.saveProfile(store, beta);
B.bind("workbench", "beta", store);

// Export: endpoints and model ids only.
const exported = B.exportDoc(store);
const flat = JSON.stringify(exported);
check("export-has-bindings", exported.bindings.mathesis === "alpha" && exported.bindings.workbench === "beta");
check("export-has-profiles", Object.keys(exported.profiles).length >= 2, Object.keys(exported.profiles).join(","));
check("export-has-no-key-field", !/"(key|apiKey|token|secret)"\s*:\s*"[^"]+"/.test(flat), flat.slice(0, 120));
check("export-keeps-keyref-name", exported.profiles.alpha.keyRef === "k-alpha", "keyRef is a slot name, not a secret");

// Handoff metadata: identity, never the secret.
const meta = B.handoffMeta("workbench", store);
check("handoff-carries-profile-id", meta.profileId === "beta" && /^qwen/.test(meta.provider) && meta.model === "qwen3-max", JSON.stringify(meta));
check("handoff-carries-no-key", !("key" in meta) && !("keyRef" in meta) && !/k-beta/.test(JSON.stringify(meta)), JSON.stringify(meta));

// Import refuses a foreign schema and applies a matching one.
check("import-refuses-foreign-schema", B.importDoc({ schema: "other/1.0", bindings: {} }, store).code === "BIND-SCHEMA");
const imported = B.importDoc({ schema: "u3ve.llm.bindings-export/1.0", bindings: { mathesis: "beta", database: "x" } }, store);
check("import-applies-known-modules", imported.ok && B.doc(store).items.mathesis === "beta", JSON.stringify(imported.applied));
check("import-lists-unknown-modules", imported.refused.indexOf("database") >= 0, JSON.stringify(imported.refused));

// Unbinding returns the module to the active profile.
check("unbind-restores-active", B.unbind("mathesis", store).ok && B.doc(store).items.mathesis === "" && B.resolve("mathesis", store).source === "active");

// The Workbench shell must actually mount the tab, not just declare it.
const shell = require("fs").readFileSync(path.join(ROOT, "assets", "shell.js"), "utf8");
check("workbench-has-llm-tab", /id: "llm", label: "LLM Connections"/.test(shell));
check("workbench-mounts-llm-panel", /data-tab-panel", "llm"/.test(shell) && /renderLLM\(\)/.test(shell));
check("workbench-page-loads-module", /assets\/ui\/llm-connections\.js/.test(require("fs").readFileSync(path.join(ROOT, "workbench.html"), "utf8")));

console.log(failed ? `FAIL test_v32_llm_bindings · ${failed} failure(s)` : "PASS test_v32_llm_bindings · 0 failure(s)");
process.exit(failed ? 1 : 0);
