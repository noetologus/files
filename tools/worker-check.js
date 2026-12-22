#!/usr/bin/env node
/* v30 worker gate: the pure pipeline returns the same hashes as the main thread. */
"use strict";
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const AT = "2026-12-22T00:00:00.000Z";

let p = U.Journal.blank({ title: "Worker", snapshot: U.NexusPresets.get("microgrid"), at: AT });
p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" }, at: AT }).project;
const main = U.Gates.run(p);
const run = U.WorkerPipeline.run({ project: p, task: "compile" });
checks.push(H.check("worker-ok", run.ok === main.ok && run.stateHash === main.stateHash));
checks.push(H.check("worker-route", run.route.id === main.route.id));
checks.push(H.check("worker-xray", run.counts && run.counts.equations === main.structure.equations));
const cert = U.WorkerPipeline.run({ project: p, task: "certificate", at: AT });
checks.push(H.check("worker-certificate", cert.certificate && cert.certificate.schema === "u3ve.certificate/1.0"));
const report = U.WorkerPipeline.run({ project: p, task: "report", at: AT });
checks.push(H.check("worker-report", /# Worker/.test(report.report || "")));
const missing = U.WorkerPipeline.run({});
checks.push(H.check("worker-no-project", !missing.ok && missing.error.code === "TARGET-NOT-FOUND"));

H.report("worker", checks);
