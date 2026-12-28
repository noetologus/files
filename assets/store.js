/* v30 project store: IndexedDB in the browser, memory in Node.

   The store is deliberately a thin adapter. Journal semantics live in
   journal.js; this module owns persistence, the light project index, the
   write-ahead append, dataset blobs and the self-contained .u3ve.json pack.
   Keys never enter a project document, an export or a journal operation. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PACK = "u3ve.pack/1.0";
  var PROJECT = "u3ve.project/1.0";
  var MAX_PACK = 50 * 1024 * 1024;
  var MAX_INLINE = 20 * 1024 * 1024;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function bytes(text) { return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(text).length : Buffer.byteLength(text); }
  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }

  function memoryAdapter() {
    var tables = { projects: new Map(), datasets: new Map(), kv: new Map() };
    return {
      kind: "memory",
      get: function (table, key) { return Promise.resolve(tables[table] ? tables[table].get(key) : undefined); },
      put: function (table, key, value) { tables[table].set(key, clone(value)); return Promise.resolve(value); },
      delete: function (table, key) { tables[table].delete(key); return Promise.resolve(true); },
      all: function (table) { return Promise.resolve(Array.from(tables[table] ? tables[table].values() : [])); },
      clear: function () { Object.keys(tables).forEach(function (k) { tables[k].clear(); }); return Promise.resolve(); }
    };
  }

  function idbAdapter(name) {
    var dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (resolve, reject) {
        var req = global.indexedDB.open(name || "u3ve", 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" });
          if (!db.objectStoreNames.contains("datasets")) db.createObjectStore("datasets", { keyPath: "hash" });
          if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "k" });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
      return dbp;
    }
    function tx(table, mode) { return open().then(function (db) { return db.transaction(table, mode).objectStore(table); }); }
    function wrap(req) {
      return new Promise(function (resolve, reject) {
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    }
    return {
      kind: "idb",
      get: function (table, key) {
        return tx(table, "readonly").then(function (s) { return wrap(s.get(key)); }).then(function (row) {
          return table === "kv" && row ? row.v : row;
        });
      },
      put: function (table, key, value) {
        var row = table === "kv" ? { k: key, v: value } : value;
        return tx(table, "readwrite").then(function (s) { return wrap(s.put(row)); }).then(function () { return value; });
      },
      delete: function (table, key) { return tx(table, "readwrite").then(function (s) { return wrap(s.delete(key)); }); },
      all: function (table) { return tx(table, "readonly").then(function (s) { return wrap(s.getAll()); }).then(function (rows) {
        return table === "kv" ? rows.map(function (r) { return r.v; }) : rows;
      }); },
      clear: function () { return Promise.all(["projects", "datasets", "kv"].map(function (t) {
        return tx(t, "readwrite").then(function (s) { return wrap(s.clear()); });
      })); }
    };
  }

  function sanitizeImport(value, depth) {
    depth = depth || 0;
    if (depth > 64) throw new Error("IMPORT-INVALID: nesting");
    if (Array.isArray(value)) return value.map(function (x) { return sanitizeImport(x, depth + 1); });
    if (!isObj(value)) return value;
    var out = {};
    Object.keys(value).forEach(function (k) {
      if (k === "__proto__" || k === "constructor") return;
      out[k] = sanitizeImport(value[k], depth + 1);
    });
    return out;
  }

  function create(adapter, opts) {
    adapter = adapter || memoryAdapter();
    opts = opts || {};
    /* Two edits fired back to back (a component removal emits its connections
       first) must not both read the same project and overwrite each other: the
       first op would be lost. Web Locks when the platform has them, and a plain
       per-project promise chain when it does not — the chain makes the calls
       serial in every environment, tests included. */
    var chains = Object.create(null);
    function withLock(projectId, fn) {
      if (opts.locks && typeof opts.locks.request === "function") {
        return opts.locks.request("u3ve-project-" + projectId, fn);
      }
      var prev = chains[projectId] || Promise.resolve();
      var run = prev.then(function () { return fn(); }, function () { return fn(); });
      chains[projectId] = run.then(function () {}, function () {});
      return run;
    }
    function notify(project) {
      if (opts.channel && typeof opts.channel.postMessage === "function") {
        try { opts.channel.postMessage({ type: "project-updated", id: project.id, rev: project.rev }); } catch (e) {}
      }
    }
    function quota(e) {
      if (e && (e.name === "QuotaExceededError" || /quota/i.test(String(e.message || "")))) {
        return new Error("QUOTA: storage is full; move datasets to an external file and keep the hash manifest");
      }
      return e;
    }

    function listProjects() {
      return adapter.get("kv", "u3ve.projects.index").then(function (index) { return Array.isArray(index) ? index : []; });
    }
    function writeIndex(project) {
      return listProjects().then(function (index) {
        var row = { id: project.id, title: project.title, rev: project.rev, updatedAt: project.updatedAt,
          layers: (project.layers || []).length, branch: project.head && project.head.branch };
        var found = false;
        index = index.map(function (x) { if (x.id === project.id) { found = true; return row; } return x; });
        if (!found) index.push(row);
        return adapter.put("kv", "u3ve.projects.index", index);
      });
    }
    function getProject(projectId) {
      return adapter.get("projects", projectId).then(function (p) {
        return p ? recoverWal(projectId, p) : null;
      });
    }

    /* v32.3 R-7.2: write-ahead journal. An op is written to the WAL on disk
       BEFORE the project document is rewritten, and the caller is acknowledged
       only after both. A crash between the two cannot lose the op: the next
       getProject folds the WAL over the stored document. Replay is idempotent
       because Journal.append dedupes on opId (content hash, no seq/at). */
    var WAL = "u3ve.wal.";
    var BACKUP = "u3ve.backup.";
    var timers = Object.create(null);

    function readWal(projectId) {
      return adapter.get("kv", WAL + projectId).then(function (list) { return Array.isArray(list) ? list : []; });
    }
    function writeWal(projectId, op) {
      return readWal(projectId).then(function (list) {
        list.push({ op: op, at: new Date().toISOString() });
        return adapter.put("kv", WAL + projectId, list);
      });
    }
    function clearWal(projectId) { return adapter.delete("kv", WAL + projectId); }
    function recoverWal(projectId, project) {
      return readWal(projectId).then(function (list) {
        if (!list.length) return project;
        var p = project;
        list.forEach(function (entry) {
          var r = U.Journal.append(p, entry.op, { at: entry.op && entry.op.at });
          if (r.op) p = r.project;
        });
        return putProject(p).then(function () { return clearWal(projectId); }).then(function () { return p; });
      });
    }

    /* v32.3 R-7.2: backup of the last commit. Restoring it is one call and it
       writes the same document shape, so the restore path is the ordinary
       project path, not a second contract. */
    function writeBackup(projectId, project, commitRow) {
      var row = { schema: "u3ve.backup/1.0", at: (commitRow && commitRow.at) || new Date().toISOString(),
        commitId: (commitRow && commitRow.id) || null, stateHash: (commitRow && commitRow.stateHash) || null,
        project: project };
      return adapter.put("kv", BACKUP + projectId, row);
    }
    function getBackup(projectId) { return adapter.get("kv", BACKUP + projectId); }
    function restoreBackup(projectId) {
      return getBackup(projectId).then(function (row) {
        if (!row || !row.project) throw new Error("TARGET-NOT-FOUND: no backup for " + projectId);
        return putProject(clone(row.project)).then(function () { return row; });
      });
    }

    function autoCommitConfig(o) {
      var src = (o && o.autoCommitMs != null) ? o : opts;
      return Number(src && src.autoCommitMs || 0);
    }
    function autoCommitNow(projectId) {
      return getProject(projectId).then(function (p) {
        if (!p) return null;
        var last = (p.commits || []).slice(-1)[0];
        if (last && last.seq === p.journal.length) return null;
        return commit(projectId, "auto-commit", {}).then(function (r) { return r.commit; });
      });
    }
    /* v32.3 R-7.2: debounced auto-commit — a burst of edits becomes one commit.
       Off by default (autoCommitMs = 0): the shell turns it on; a headless store
       stays deterministic. */
    function scheduleAutoCommit(projectId, opts) {
      var ms = autoCommitConfig(opts);
      if (!ms || (opts && opts.autoCommit === false)) return;
      if (timers[projectId]) clearTimeout(timers[projectId]);
      timers[projectId] = setTimeout(function () {
        timers[projectId] = null;
        autoCommitNow(projectId).catch(function () {});
      }, ms);
      if (timers[projectId] && timers[projectId].unref) timers[projectId].unref();
    }
    function putProject(project) {
      if (!project || project.schema !== PROJECT) return Promise.reject(new Error("SCHEMA-VERSION: project"));
      return adapter.put("projects", project.id, project).catch(function (e) { throw quota(e); }).then(function () { return writeIndex(project); }).then(function () { notify(project); return project; });
    }
    function deleteProject(projectId) {
      return adapter.delete("projects", projectId).then(function () {
        return listProjects().then(function (index) {
          return adapter.put("kv", "u3ve.projects.index", index.filter(function (x) { return x.id !== projectId; }));
        });
      });
    }
    function createProject(opts) {
      var project = U.Journal.blank(opts || {});
      return putProject(project).then(function () { return project; });
    }
    function forkFromAtlas(atlasNode, opts) {
      opts = opts || {};
      var project = U.Journal.fork(atlasNode, opts);
      return putProject(project).then(function () { return project; });
    }
    function cloneProject(projectId, opts) {
      return getProject(projectId).then(function (p) {
        if (!p) throw new Error("TARGET-NOT-FOUND: project " + projectId);
        var next = clone(p);
        next.id = (opts && opts.id) || ("prj-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36));
        next.title = (opts && opts.title) || (p.title + " (copy)");
        next.rev = 0;
        next.head = { branch: "main", mode: "work", commit: null };
        next.branches = { main: { base: null, tip: null, enabled: clone((p.branches[p.head.branch] || {}).enabled || { L0: true }) } };
        next.commits = [];
        next.journal = [];
        next.createdAt = next.updatedAt = new Date().toISOString();
        return putProject(next).then(function () { return next; });
      });
    }
    function appendOp(projectId, op, opts) {
      var callOpts = opts || {};
      return withLock(projectId, function () {
        return getProject(projectId).then(function (p) {
          if (!p) throw new Error("TARGET-NOT-FOUND: project " + projectId);
          var r = U.Journal.append(p, op, opts);
          if (!r.op) return r;
          /* v32.3 R-7.2 write-ahead: the op hits the WAL BEFORE the project is
             rewritten, and the promise resolves only after both. A crash in
             between leaves the WAL entry, which getProject folds back in. */
          return writeWal(projectId, r.op)
            .then(function () { return putProject(r.project); })
            .then(function () { return clearWal(projectId); })
            .then(function () {
              scheduleAutoCommit(projectId, callOpts);
              return r;
            });
        });
      });
    }
    function commit(projectId, title, opts) {
      return getProject(projectId).then(function (p) {
        if (!p) throw new Error("TARGET-NOT-FOUND: project " + projectId);
        var r = U.Journal.commit(p, title, opts);
        return putProject(r.project)
          .then(function () { return writeBackup(projectId, r.project, r.commit); })
          .then(function () { return r; });
      });
    }
    function setLayerEnabled(projectId, layerId, enabled) {
      return getProject(projectId).then(function (p) {
        var r = U.Journal.setLayerEnabled(p, p.head.branch, layerId, enabled);
        return putProject(r.project).then(function () { return r; });
      });
    }
    function createBranch(projectId, name, fromBranch, seq) {
      return getProject(projectId).then(function (p) {
        if (!p) throw new Error("TARGET-NOT-FOUND: project " + projectId);
        var r = U.Journal.createBranch(p, name, fromBranch || p.head.branch, seq);
        return putProject(r.project).then(function () { return r; });
      });
    }
    function checkout(projectId, branch, commitId) {
      return getProject(projectId).then(function (p) {
        var r = U.Journal.checkout(p, branch, commitId);
        return putProject(r.project).then(function () { return r; });
      });
    }
    function saveDataset(hash, data) { return adapter.put("datasets", hash, Object.assign({ hash: hash }, data)); }
    function getDataset(hash) { return adapter.get("datasets", hash); }

    function truncateChild(child, pin) {
      var c = clone(child);
      var commit = (c.commits || []).filter(function (x) { return x.id === pin.commit; })[0];
      var seq = commit ? commit.seq : (c.journal || []).length;
      c.journal = (c.journal || []).filter(function (op) { return op.seq <= seq; });
      c.commits = (c.commits || []).filter(function (x) { return x.seq <= seq; });
      var branches = {};
      Object.keys(c.branches || {}).forEach(function (name) {
        var b = c.branches[name];
        if (!b || (b.base && b.base.seq > seq)) return;
        branches[name] = { base: b.base || null, tip: (c.commits.filter(function (x) { return x.branch === name; }).slice(-1)[0] || {}).id || null, enabled: clone(b.enabled || { L0: true }) };
      });
      c.branches = branches;
      c.layers = (c.layers || []).filter(function (l) { return l.id === "L0" || !l.branch || branches[l.branch]; });
      c.head = { branch: pin.branch || "main", mode: "history", commit: pin.commit || null };
      return c;
    }

    function exportPack(project, opts) {
      opts = opts || {};
      var pack = { schema: PACK, exportedAt: new Date().toISOString(), project: clone(project),
        datasets: {}, children: {}, manifest: {}, external: [] };
      var jobs = [];
      Object.keys(project.datasets || {}).forEach(function (key) {
        var ref = project.datasets[key];
        var hash = typeof ref === "string" ? ref : (ref && ref.hash) || key;
        jobs.push(getDataset(hash).then(function (d) {
          if (!d) return;
          var rowBytes = bytes(JSON.stringify(d.rows || []));
          if (rowBytes > MAX_INLINE) {
            pack.external.push({ hash: hash, name: (d.meta && d.meta.name) || hash, bytes: rowBytes });
            pack.datasets[hash] = { meta: d.meta || {}, external: true };
          } else {
            pack.datasets[hash] = { meta: d.meta || {}, rows: d.rows || [] };
          }
        }));
      });
      Object.keys(project.pins || {}).forEach(function (alias) {
        var pin = project.pins[alias];
        jobs.push(getProject(pin.projectId).then(function (child) {
          if (!child) { pack.external.push({ alias: alias, projectId: pin.projectId, missing: true }); return; }
          pack.children[alias] = { project: truncateChild(child, pin), datasets: {} };
        }));
      });
      return Promise.all(jobs).then(function () {
        var mat = U.Journal.materialize(project);
        pack.manifest = {
          stateHash: U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins }),
          journalHash: U.Hash.journalHash(project.journal),
          sizes: { project: bytes(JSON.stringify(project)), datasets: Object.keys(pack.datasets).length, children: Object.keys(pack.children).length }
        };
        if (bytes(JSON.stringify(pack)) > (opts.maxBytes || MAX_PACK)) throw new Error("CAP-PACK: export exceeds " + ((opts.maxBytes || MAX_PACK) / 1048576) + " MiB");
        return pack;
      });
    }

    function importPack(raw, opts) {
      opts = opts || {};
      var pack;
      try { pack = sanitizeImport(typeof raw === "string" ? JSON.parse(raw) : clone(raw)); }
      catch (e) { return Promise.reject(new Error("IMPORT-INVALID: " + e.message)); }
      if (!pack || pack.schema !== PACK) return Promise.reject(new Error("SCHEMA-VERSION: expected " + PACK));
      if (!pack.project || pack.project.schema !== PROJECT) return Promise.reject(new Error("SCHEMA-VERSION: project"));
      if (bytes(JSON.stringify(pack)) > (opts.maxBytes || MAX_PACK)) return Promise.reject(new Error("CAP-PACK: import too large"));
      var incoming = pack.project;
      if (pack.manifest && pack.manifest.stateHash) {
        var mat = U.Journal.materialize(incoming);
        var actual = U.Hash.stateHash({ ir: mat.ir, interface: mat.interface, pins: mat.pins });
        if (actual !== pack.manifest.stateHash) return Promise.reject(new Error("IMPORT-INVALID: manifest stateHash " + pack.manifest.stateHash + " but project hashes to " + actual));
      }
      return getProject(incoming.id).then(function (existing) {
        var project = clone(incoming);
        if (existing) {
          project.id = "prj-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
          project.title = incoming.title + " (импорт)";
        }
        var jobs = Object.keys(pack.datasets || {}).map(function (hash) { return saveDataset(hash, pack.datasets[hash]); });
        Object.keys(pack.children || {}).forEach(function (alias) {
          var child = pack.children[alias] && pack.children[alias].project;
          if (!child || child.schema !== PROJECT) return;
          jobs.push(getProject(child.id).then(function (has) {
            var c = clone(child);
            if (has) { c.id = "prj-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36); c.title += " (импорт)"; }
            return putProject(c);
          }));
        });
        return Promise.all(jobs).then(function () { return putProject(project); }).then(function () {
          return { project: project, children: Object.keys(pack.children || {}), diagnostics: [] };
        });
      });
    }

    function scratch(source, opts) {
      opts = opts || {};
      var title = opts.title || ("Черновик " + new Date().toISOString().slice(0, 10));
      var project = U.Journal.blank({ title: title });
      var layer = { id: "L1", title: source && source.module ? "Импорт " + source.module : "Черновик",
        kind: source && source.kind || "text", status: "draft", fidelity: "L1", source: source || { module: "workbench", actor: "human" } };
      var r = U.Journal.append(project, { op: "layer", action: "create", layerId: layer.id, layer: layer.id,
        payload: layer, source: layer.source });
      return putProject(r.project).then(function () { return r.project; });
    }

    return {
      adapter: adapter, listProjects: listProjects, getProject: getProject, putProject: putProject,
      deleteProject: deleteProject, createProject: createProject, forkFromAtlas: forkFromAtlas,
      cloneProject: cloneProject, appendOp: appendOp, commit: commit, setLayerEnabled: setLayerEnabled,
      createBranch: createBranch, checkout: checkout,
      saveDataset: saveDataset, getDataset: getDataset, exportPack: exportPack, importPack: importPack,
      scratch: scratch, truncateChild: truncateChild, PACK: PACK, PROJECT: PROJECT, MAX_INLINE: MAX_INLINE,
      /* v32.3 R-7.2: write-ahead journal, backup, debounced auto-commit */
      readWal: readWal, clearWal: clearWal, getBackup: getBackup, restoreBackup: restoreBackup,
      autoCommitNow: autoCommitNow, scheduleAutoCommit: scheduleAutoCommit
    };
  }

  U.ProjectStore = { create: create, memoryAdapter: memoryAdapter, idbAdapter: idbAdapter,
    sanitizeImport: sanitizeImport, PACK: PACK, PROJECT: PROJECT };
})(typeof window !== "undefined" ? window : globalThis);
