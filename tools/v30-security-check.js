#!/usr/bin/env node
/* v30 security gate: no dynamic code, no prototype pollution, no key leak. */
"use strict";
const fs = require("fs");
const path = require("path");
const H = require("./lib/workbench");
const U = H.load();
const checks = [];
const ROOT = path.resolve(__dirname, "..");
const NEW = ["assets/hash.js", "assets/journal.js", "assets/store.js", "assets/refine.js", "assets/gates.js", "assets/aggregate.js", "assets/xray.js", "assets/reactive.js", "assets/worker.js", "assets/lib/ast.js", "assets/lib/graph.js", "assets/migrate.js", "assets/report.js", "assets/shell.js"];

NEW.forEach((rel) => {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  checks.push(H.check(`no-eval:${rel}`, !/\beval\s*\(|new\s+Function\s*\(/.test(src)));
});

checks.push(H.check("shell-no-innerhtml", !/innerHTML|outerHTML|insertAdjacentHTML/.test(fs.readFileSync(path.join(ROOT, "assets/shell.js"), "utf8"))));
checks.push(H.check("aggregate-no-dom", !/document\.|localStorage|sessionStorage/.test(fs.readFileSync(path.join(ROOT, "assets/aggregate.js"), "utf8"))));
checks.push(H.check("xray-no-dom", !/document\.|localStorage|sessionStorage/.test(fs.readFileSync(path.join(ROOT, "assets/xray.js"), "utf8"))));
checks.push(H.check("reactive-no-dom", !/document\.|localStorage|sessionStorage/.test(fs.readFileSync(path.join(ROOT, "assets/reactive.js"), "utf8"))));
const polluted = U.ProjectStore.sanitizeImport(JSON.parse('{"a":{"__proto__":{"x":1},"constructor":{"y":2},"ok":3}}'));
checks.push(H.check("sanitize-import", polluted.a.ok === 3 && ({}).x === undefined && ({}).y === undefined));

let p = U.Journal.blank({ title: "Security", snapshot: U.NexusPresets.get("microgrid") });
p = U.Journal.append(p, { op: "layer", action: "create", layerId: "L1", layer: "L1", payload: { title: "Spec", kind: "equations", status: "active" } }).project;
p = U.Journal.append(p, { op: "add", kind: "component", layer: "L1", payload: { id: "Bus1", type: "Bus" } }).project;
const text = JSON.stringify(p);
checks.push(H.check("key-not-in-journal", !/sk-/.test(text)));

const circular = {}; circular.self = circular;
let threw = false;
try { U.Hash.canonical(circular); } catch (e) { threw = /circular/.test(e.message); }
checks.push(H.check("circular-rejected", threw));

const bad = U.Hash.canonical({ z: 1, a: { y: 2, b: 3 } });
checks.push(H.check("canonical-sorted", bad === '{"a":{"b":3,"y":2},"z":1}'));
checks.push(H.check("sha-vector", U.Hash.sha256Hex("abc") === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"));
const h = U.Migrate.makeHandoff(p, { at: "2026-12-22T00:00:00Z" });
checks.push(H.check("handoff-2.3", U.Migrate.handoff(h).ok && h.ttl === 600000));
checks.push(H.check("handoff-ttl", !U.Migrate.handoff(Object.assign({}, h, { ttl: 700000 })).ok));
const exported = JSON.stringify(U.Migrate.makeHandoff(p));
checks.push(H.check("handoff-no-key", !/sk-/.test(exported)));

H.report("v30-security", checks);
