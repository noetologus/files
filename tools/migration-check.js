#!/usr/bin/env node
/* M1 migration gate: v29.7 keys become operations, nothing ephemeral remains. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];

(async () => {
  const storage = H.memoryStorage({
    "u3ve.bindings.wind": JSON.stringify({ "series:wind": { datasetHash: "sha256:wind", column: "cf" } }),
    "u3ve.couplings.c1": JSON.stringify({ id: "c1", domain: "electrical", role: "flow", unit: "MW", mapsTo: "comp:Bus1.bus" }),
    "u3ve.couplings.bad": JSON.stringify({ id: "bad", domain: "signal", role: "flow" }),
    "synth-bank-demo": JSON.stringify({ equations: [{ id: "e1", text: "p = 2" }] }),
    "u3ve.mathgen.pending": JSON.stringify({ bank: { equations: [{ id: "e2", lhs: "q", rhs: "3" }] } }),
    "unrelated": "keep"
  });
  const store = U.ProjectStore.create();
  const r = await U.Migrate.fromV297(storage, store);
  checks.push(H.check("project-created", r.project && r.project.schema === "u3ve.project/1.0"));
  checks.push(H.check("ops-imported", r.imported >= 4, r.imported));
  checks.push(H.check("keys-removed", storage.getItem("u3ve.bindings.wind") === null && storage.getItem("synth-bank-demo") === null));
  checks.push(H.check("unrelated-kept", storage.getItem("unrelated") === "keep"));
  checks.push(H.check("free-equality-refused", r.refusals.some((x) => x.code === "MAPS-TO-NOT-FOUND" && x.unlock)));
  const m = U.Journal.materialize(r.project);
  checks.push(H.check("binding-materialized", !!m.bindings["series:wind"]));
  checks.push(H.check("iface-materialized", m.interface.some((x) => x.id === "c1" && x.unit === "MW")));
  checks.push(H.check("bank-materialized", m.ir.fragments.some((f) => f.id === "e1") && m.ir.fragments.some((f) => f.id === "e2")));
  checks.push(H.check("stored", !!(await store.getProject(r.project.id))));

  const scratch = await store.scratch({ module: "mathesis", kind: "text" });
  checks.push(H.check("bug04-scratch", scratch.title.indexOf("Черновик") === 0 && scratch.layers.some((l) => l.status === "draft")));

  const h23 = U.Migrate.handoff({ schema: "u3ve.handoff/2.3", projectId: r.project.id, branch: "main", commit: "c-1" });
  checks.push(H.check("handoff-2.3", h23.ok && h23.ref.projectId === r.project.id));
  checks.push(H.check("handoff-bad", !U.Migrate.handoff({ schema: "u3ve.handoff/2.0" }).ok));

  const h20 = await U.Migrate.fromHandoff20(JSON.stringify({ title: "old", payload: { text: "x = 1" } }), store);
  checks.push(H.check("handoff-2.0", h20.ok && h20.project.journal.length >= 2));

  H.report("migration", checks);
})().catch((err) => { console.error(err); process.exitCode = 1; });
