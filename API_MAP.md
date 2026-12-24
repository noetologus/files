API_MAP WRITTEN · /workspace/project/files/API_MAP.md · 120 namespaces · 10 load error(s)
the binding contract for
v30 modules: use these names or add an adapter in a new module. The loader
ran in Node with a `window` shim; DOM-only modules may appear with load errors.

- modules scanned: 127
- load errors: 10

## Load errors

- `assets/app.js` — ReferenceError: document is not defined
- `assets/application/deep-api.js` — ReferenceError: document is not defined
- `assets/data/core.js` — TypeError: Cannot read properties of undefined (reading 'SCHEMA')
- `assets/mathesis/ui.js` — ReferenceError: document is not defined
- `assets/nexus/ui.js` — ReferenceError: document is not defined
- `assets/synth/atlas-system-ui.js` — ReferenceError: document is not defined
- `assets/synth/kernel-ui.js` — ReferenceError: document is not defined
- `assets/synth/ui.js` — ReferenceError: document is not defined
- `assets/synth/v22-ui.js` — ReferenceError: document is not defined
- `assets/theme-boot.js` — ReferenceError: document is not defined

## `U.Aggregate`

| export | signature |
|---|---|
| `MAX_CHILDREN` | number 8 |
| `MAX_DEPTH` | number 2 |
| `SCHEMA` | string "u3ve.aggregate/1.0" |
| `aliasOk` | function(1) · function aliasOk(a) { return /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(String(a \|\| "")); } |
| `checkPins` | function(2) · function checkPins(project, store) { |
| `compile` | function(2) · function compile(children, opts) { |
| `inlineIR` | function(3) · function inlineIR(childIR, alias, opts) { |
| `pinOp` | function(4) · function pinOp(alias, child, branch, commit) { |
| `problem` | function(2) · function problem(projectOrIr, opts) { |
| `renameExpression` | function(3) · function renameExpression(text, alias, opts) { |
| `signAudit` | function(1) · function signAudit(system) { |
| `stateHash` | function(3) · function stateHash(project, branch, commit) { |
| `subNode` | function(3) · function subNode(alias, child, pin) { |

## `U.Analysis`

| export | signature |
|---|---|
| `analyze` | function(1) · function analyze(model) { |
| `familyOf` | function(1) · function familyOf(model) { |
| `inferRange` | function(2) · function inferRange(sym, hint) { |

## `U.App`

| export | signature |
|---|---|
| `addModel` | function(2) · function addModel(model, opts) { |
| `applyBrand` | function(1) · function applyBrand(brand) { |
| `applyCardState` | function(0) · function applyCardState() { |
| `applyConfig` | function(1) · function applyConfig(cfg) { |
| `applyFeatures` | function(1) · function applyFeatures(features) { |
| `applyStart` | function(1) · function applyStart(start) { |
| `applyTheme` | function(1) · function applyTheme(theme) { |
| `bindDataset` | function(3) · function bindDataset(input, mapping, opts) { |
| `clone` | function(1) · function clone(o) { return JSON.parse(JSON.stringify(o)); } |
| `closeModal` | function(0) · function closeModal() { |
| `compute` | function(0) · function compute() { |
| `connectStream` | function(1) · function connectStream(config) { |
| `disconnectStream` | function(0) · function disconnectStream() { |
| `download` | function(3) · function download(name, text, mime) { |
| `esc` | function(1) · function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>... |
| `fmtNum` | function(2) · function fmtNum(v, dec) { |
| `fmtVal` | function(2) · function fmtVal(v, p) { |
| `loadDataset` | function(2) · function loadDataset(input, opts) { |
| `openAtlasNode` | function(1) · function openAtlasNode(id) { selectAtlasNode(id); } |
| `openModal` | function(3) · function openModal(title, eyebrow, body) { |
| `persistCustom` | function(0) · function persistCustom() { |
| `postToHost` | function(2) · function postToHost(type, payload) { |
| `renderAll` | function(0) · function () { renderNodes(); renderHeader(); renderControls(); renderSimPanel(); compute(); } |
| `renderBasisPanel` | function(0) · function renderBasisPanel() { |
| `renderCatalog` | function(0) · function renderCatalog() { |
| `renderSimPanel` | function(0) · function renderSimPanel() { |
| `selectAtlasNode` | function(2) · function selectAtlasNode(id, opts) { |
| `selectModel` | function(2) · function selectModel(id, opts) { |
| `selectNode` | function(2) · function selectNode(id, opts) { |
| `setAxisDomain` | function(1) · function setAxisDomain(domain) { |
| `setDataWindow` | function(1) · function setDataWindow(opts) { |
| `setLocale` | function(2) · function setLocale(locale, opts) { |
| `startSim` | function(0) · function startSim() { |
| `state` | object{36} |
| `statePayload` | function(0) · function statePayload() { |
| `stopSim` | function(0) · function stopSim() { |
| `toast` | function(1) · function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast... |
| `toggleFocus` | function(1) · function toggleFocus(force) { |
| `updateDatasetModel` | function(2) · function updateDatasetModel(ds, opts) { |
| `updateStatus` | function(0) · function updateStatus() { |

## `U.Archetypes`

| export | signature |
|---|---|
| `ROLES` | array[18] |
| `ROLE_UNITS` | object{18} |
| `expectedUnit` | function(1) · function expectedUnit(name) { return ROLE_UNITS[roleOf(name)] \|\| ""; } |
| `harmonize` | function(4) · function harmonize(value, unit, role, targetUnit) { |
| `roleOf` | function(1) · function roleOf(name) { |

## `U.AtlasSystem`

| export | signature |
|---|---|
| `analyze` | function(2) · function analyze(payload, opts) { |
| `classifyProblem` | function(1) · function classifyProblem(tex) { |
| `collect` | function(2) · function collect(payload, opts) { |
| `components` | function(2) · function components(merged, opts) { |
| `distinct` | function(1) · function distinct(relations) { |
| `failures` | function(3) · function failures(merged, comp, opts) { |
| `merge` | function(2) · function merge(found, opts) { |
| `problems` | function(1) · function problems(merged) { |
| `relKey` | function(1) · function relKey(r) { |
| `solve` | function(3) · function solve(comp, merged, opts) { |
| `typedLinks` | function(1) · function typedLinks(payload) { |
| `version` | string "u3ve.atlassystem/1.0" |

## `U.AxisBasis`

| export | signature |
|---|---|
| `bare` | function(1) · function bare(id) { return String(id).replace(/^(param\|out):/, ""); } |
| `info` | function(3) · function info(analysis, result, model) { |
| `isOutput` | function(1) · function isOutput(id) { return String(id).indexOf("out:") === 0; } |
| `isParam` | function(1) · function isParam(id) { return String(id).indexOf("param:") === 0; } |
| `label` | function(2) · function label(spec, id) { |
| `normalize` | function(2) · function normalize(basis, spec) { |
| `outputId` | function(1) · function outputId(id) { return "out:" + id; } |
| `paramId` | function(1) · function paramId(id) { return "param:" + id; } |
| `permuteScene` | function(3) · function permuteScene(scene, basis, spec) { |
| `unit` | function(2) · function unit(spec, id) { |

## `U.Bank`

| export | signature |
|---|---|
| `SCHEMA` | string "u3ve.bank/1.2" |
| `analyze` | function(1) · function analyze(input) { |
| `fromText` | function(2) · function fromText(text, opts) { |
| `isIdentifier` | function(1) · function isIdentifier(s) { return /^[A-Za-z_]\w*$/.test(String(s \|\| "").trim()); } |
| `normalize` | function(1) · function normalize(input) { |
| `projections` | function(2) · function projectionList(bank, opts) { |
| `splitEquation` | function(1) · function splitEquation(raw) { |

## `U.Binding`

| export | signature |
|---|---|
| `calibrate` | function(3) · function calibrate(model, dataset, mapping) { |
| `datasetToModel` | function(2) · function datasetToModel(ds, opts) { |
| `domain` | function(2) · function domainOf(ds, opts) { return core() ? core().datasetDomain(ds, opts \|\| {}) : { x: [0, 1], y: [0, 1]... |
| `mergeDomain` | function(2) · function mergeDomain(a, b) { |
| `overlay` | function(5) · function overlay(result, dataset, mapping, model, analysis) { |
| `stat` | function(2) · function stat(values, how) { |
| `version` | string "13.0" |

## `U.BindingLedger`

| export | signature |
|---|---|
| `MAX_KEYS` | number 200 |
| `PREFIX` | string "u3ve.bindings." |
| `SCHEMA` | string "u3ve.ledger/1.0" |
| `T` | function(2) · function T(key, vars) { |
| `claims` | function(1) · function claims(ledger) { |
| `delta` | function(2) · function delta(before, after) { |
| `dropStored` | function(1) · function dropStored(nodeId) { |
| `group` | function(1) · function groupBindings(bindings) { |
| `howText` | function(1) · function howText(how) { |
| `lang` | function(0) · function lang() { return localeCode(); } |
| `nodeKey` | function(0) · function nodeKey() { return PREFIX + "node"; } |
| `ownerOf` | function(2) · function ownerOf(ledger, rowId) { |
| `parse` | function(2) · function parseLedger(text, opts) { |
| `readStored` | function(1) · function readStored(nodeId) { |
| `readStoredNode` | function(0) · function readStoredNode() { |
| `reasonText` | function(1) · function reasonText(reason) { |
| `serialize` | function(2) · function serializeLedger(ledger, meta) { |
| `stats` | function(2) · function bankStats(bank, report) { |
| `storageKey` | function(1) · function storageKey(nodeId) { return PREFIX + String(nodeId); } |
| `validate` | function(2) · function validateLedger(input, opts) { |
| `version` | string "u3ve.binding-ui/1.0" |
| `writeStored` | function(2) · function writeStored(nodeId, ledger) { |
| `writeStoredNode` | function(1) · function writeStoredNode(nodeId) { |

## `U.Bindings`

| export | signature |
|---|---|
| `applyLedger` | function(2) · function applyLedger(cat, ledger) { |
| `baseOf` | function(1) · function baseOf(sym) { |
| `bind` | function(3) · function bind(src, cat, opts) { |
| `bindersOf` | function(1) · function bindersOf(src) { |
| `catalog` | function(1) · function catalog(series) { |
| `checkEquation` | function(4) · function checkEquation(lhs, rhs, cat, params) { |
| `confirm` | function(3) · function confirm(ledger, sym, datasetId) { |
| `decide` | function(3) · function decide(sym, cat, opts) { |
| `indexLetters` | function(2) · function indexLetters(src, binders) { |
| `indicesOf` | function(1) · function indicesOf(src) { |
| `isIndexed` | function(3) · function isIndexed(sym, binders, letters) { |
| `makeScoper` | function(2) · function makeScoper(bound, opts) { |
| `matches` | function(3) · function matches(a, b, tol) { |
| `plan` | function(3) · function plan(symbols, cat, opts) { |
| `propose` | function(3) · function propose(sym, cat, opts) { |
| `ranges` | function(3) · function ranges(src, bound, params) { |
| `resolveBounds` | function(3) · function resolveBounds(src, cat, opts) { |
| `valuesOf` | function(1) · function valuesOf(s) { |
| `version` | string "u3ve.bind/1.0" |

## `U.BrowserClock`

| export | signature |
|---|---|
| `iso` | function(0) · function () { return new Date().toISOString(); } |
| `now` | function(0) · function () { return Math.floor(Date.now() / 1000); } |

## `U.C3`

| export | signature |
|---|---|
| `extract` | function(2) · function extract(text, terms) { |
| `sentences` | function(1) · function sentences(text) { |
| `toBankConstraints` | function(1) · function toBankConstraints(bank) { |

## `U.CanonicalJSON`

| export | signature |
|---|---|
| `stringify` | function(1) · function stringify(value) { |

## `U.Canvas2D`

| export | signature |
|---|---|
| `colorAt` | function(1) · function colorAt(t) { |
| `draw` | function(2) · function draw(canvas, view) { |
| `fmt` | function(2) · function fmt(v, d) { if (!isFinite(v)) return "—"; var a = Math.abs(v); if (a !== 0 && (a < 0.01 \|\| a >= 10... |

## `U.ChartBasis`

| export | signature |
|---|---|
| `byId` | object{9} |
| `definitions` | array[9] |
| `forFamily` | function(1) · function (family) { |
| `label` | function(1) · function (type) { return byId[type] ? byId[type].label : type; } |
| `renderer` | function(1) · function (type) { return byId[type] ? byId[type].renderer : "canvas"; } |
| `supports` | function(1) · function (type) { return !!byId[type]; } |

## `U.Charts`

| export | signature |
|---|---|
| `bar` | function(1) · function bar(view) { |
| `heatmap` | function(1) · function heatmap(view) { |
| `histogram` | function(1) · function histogram(view) { |
| `line` | function(1) · function line(view) { |
| `parallel` | function(1) · function parallel(view) { |
| `radar` | function(1) · function radar(view) { |
| `render` | function(2) · function render(el, view) { |
| `stacked` | function(1) · function stacked(view) { |

## `U.Composer`

| export | signature |
|---|---|
| `architecture` | function(0) · function architecture() { |
| `open` | function(0) · function open() { |
| `support` | function(0) · function support() { |

## `U.ConsoleTelemetry`

| export | signature |
|---|---|
| `create` | function(1) · function create(opts) { |

## `U.D`

_no enumerable exports_

## `U.DM`

| export | signature |
|---|---|
| `decompose` | function(2) · function decompose(equations, variables) { |
| `hopcroftKarp` | function(3) · function hopcroftKarp(eqIds, adj, varIds) { |
| `tarjan` | function(2) · function tarjan(nodes, edges) { |

## `U.Deriver`

| export | signature |
|---|---|
| `aggMaps` | function(1) · function aggMaps(row) { |
| `certifySum` | function(4) · function certifySum(tMaps, pMaps, absTol, relTol) { |
| `deriveFromBank` | function(2) · function deriveFromBank(datasets, opts) { |
| `dimension` | function(2) · function dimension(unit, kind) { |
| `hourBuckets` | function(1) · function hourBuckets(row) { |
| `niceName` | function(1) · function niceName(s) { |
| `prefixOf` | function(1) · function prefixOf(n) { return String(n \|\| "").split(/[_\s]+/)[0].toUpperCase(); } |
| `readBank` | function(1) · function readBank(datasets) { |
| `seriesMap` | function(1) · function seriesMap(s) { |
| `texOf` | function(1) · function texOf(c) { |
| `version` | string "u3ve.deriver/1.1" |

## `U.Dim`

| export | signature |
|---|---|
| `BASES` | array[8] |
| `UNITS` | object{92} |
| `ZERO` | object{8} |
| `buckingham` | function(1) · function buckingham(quantities) { |
| `checkHomogeneity` | function(2) · function checkHomogeneity(lhs, rhs) { |
| `dim` | function(1) · function dim(vec) { |
| `normalizeUnit` | function(1) · function normalizeUnit(unit) { |
| `parse` | function(1) · function parse(unit) { |
| `rank` | function(1) · function rank(matrix) { |

## `U.ENTSOE`

| export | signature |
|---|---|
| `AREAS` | object{13} |
| `DATASETS` | object{7} |
| `configured` | function(0) · function configured() { |
| `demo` | function(1) · function demo(opts) { |
| `fetch` | function(1) · function fetchData(opts) { |
| `parseXml` | function(1) · function parseXml(xml) { |
| `summarize` | function(1) · function summarizeV10(dataset) { |
| `toDataset` | function(2) · function toDataset(data, meta) { |
| `toModel` | function(2) · function toModelV10(dataset, meta) { |

## `U.FNV1a`

| export | signature |
|---|---|
| `OFFSET` | number 2166136261 |
| `PRIME` | number 16777619 |
| `hash` | function(1) · function hash(str) { |
| `hash64` | function(1) · function hash64(str) { |
| `hex` | function(1) · function hex(str) { |
| `hex64` | function(1) · function hex64(str) { |
| `utf8Bytes` | function(1) · function utf8Bytes(str) { |

## `U.FirmNodes`

| export | signature |
|---|---|
| `KEY` | string "u3ve.firmNodes" |
| `SCHEMA` | string "u3ve.firmNodes/1.0" |
| `current` | function(0) · function current() { |
| `list` | function(0) · function list() { return read().nodes.slice(); } |
| `merge` | function(1) · function merge(projects) { |
| `onChange` | function(1) · function onChange(fn) { |
| `read` | function(0) · function read() { |
| `remove` | function(1) · function remove(id) { |
| `rename` | function(2) · function rename(id, title) { |
| `select` | function(1) · function select(id) { |
| `upsert` | function(1) · function upsert(project) { |
| `write` | function(1) · function write(state) { |

## `U.Gates`

| export | signature |
|---|---|
| `SEVERITY` | object{26} |
| `assertNoRefusals` | function(1) · function assertNoRefusals(result) { |
| `refusal` | function(5) · function refusal(code, construct, why, unlock, extra) { |
| `routeOf` | function(3) · function routeOf(system, structure, ir) { |
| `run` | function(2) · function run(project, opts) { |
| `unitsAudit` | function(1) · function unitsAudit(system) { |

## `U.Handoff`

| export | signature |
|---|---|
| `ACTIONS` | object{18} |
| `KINDS` | object{6} |
| `MAX_BYTES` | number 32768 |
| `MESSAGES` | object{15} |
| `SCHEMA` | string "u3ve.handoff/2.2" |
| `TTL` | number 86400 |
| `canonical` | function(1) · function canonical(payload) { |
| `checksum` | function(1) · function checksum(payload) { |
| `envelopeId` | function(2) · function envelopeId(payload, origin) { |
| `fail` | function(2) · function fail(code, params) { return { ok: false, code: code, message: message(code, params) }; } |
| `legacy` | function(1) · function legacy(storage) { |
| `make` | function(1) · function make(meta) { |
| `message` | function(2) · function message(code, params) { |
| `read` | function(3) · function read(raw, now, opts) { |
| `seal` | function(3) · function seal(kind, payload, meta) { |
| `sweep` | function(4) · function sweep(storage, keys, now, journal) { |
| `utf8Length` | function(1) · function utf8Length(str) { |
| `validate` | function(3) · function validate(env, now, opts) { |
| `validatePayload` | function(2) · function validatePayload(kind, payload) { |

## `U.Hash`

| export | signature |
|---|---|
| `VOLATILE` | object{9} |
| `canonical` | function(2) · function canonical(value, opts) { |
| `commitId` | function(1) · function commitId(commit) { |
| `digest` | function(2) · function digest(value, opts) { return "sha256:" + sha256Hex(canonical(value, opts)); } |
| `journalHash` | function(1) · function journalHash(ops) { return digest((ops \|\| []).map(function (op) { return op; }), { omit: { at: 1, i... |
| `opId` | function(1) · function opId(op) { |
| `resultHash` | function(1) · function resultHash(result) { return digest(result); } |
| `sha256Hex` | function(1) · function sha256Hex(text) { |
| `stateHash` | function(1) · function stateHash(ir) { return digest(ir); } |

## `U.I18N`

| export | signature |
|---|---|
| `add` | function(2) · function add(code, dict) { |
| `apply` | function(1) · function apply(root) { |
| `detect` | function(1) · function detect(preferred) { |
| `dict` | object{29} |
| `init` | function(1) · function init(opts) { |
| `lang` | function(0) · function () { return lang; } |
| `langs` | array[29] |
| `localeUrl` | function(1) · function localeUrl(url) { |
| `normalize` | function(1) · function normalize(l) { |
| `populateSelect` | function(1) · function populateSelect(sel) { |
| `setLang` | function(2) · function setLang(l, opts) { |
| `syncLinks` | function(0) · function syncLinks() { |
| `t` | function(2) · function t(key, vars) { |
| `watchStorage` | function(1) · function watchStorage(onChange) { |

## `U.Identification`

| export | signature |
|---|---|
| `completionPlan` | function(2) · function completionPlan(bank, opts) { |
| `dataJacobian` | function(4) · function dataJacobian(bank, names, scope, opts) { |
| `exactJacobian` | function(4) · function exactJacobian(exprs, names, scope, opts) { |
| `observableTexts` | function(1) · function observableTexts(bank) { |
| `observationRows` | function(3) · function observationRows(bank, scope, opts) { |
| `paramNames` | function(1) · function paramNames(bank) { |
| `phantoms` | function(3) · function phantoms(exprs, names, opts) { |
| `pivotColumns` | function(2) · function pivotColumns(M, tol) { |
| `rankOf` | function(2) · function rankOf(M, tol) { |
| `symmetryGroups` | function(3) · function symmetryGroups(bank, outputs, opts) { |
| `tokenTest` | function(1) · function tokenTest(name) { |
| `verdict` | function(3) · function verdict(bank, outputs, opts) { |
| `version` | string "u3ve.ident/1.0" |

## `U.IdentificationPanel`

| export | signature |
|---|---|
| `addI18n` | function(0) · function addI18n() { |
| `analyze` | function(3) · function analyze(bank, opts, base) { |
| `bankFromModel` | function(1) · function bankFromModel(model) { |
| `canonText` | function(0) · function canonText() { |
| `close` | function(0) · function close() { |
| `focus` | function(4) · function focus(bank, residual, params, probeName) { |
| `headlineText` | function(1) · function headlineText(s) { |
| `limits` | object{4} |
| `mount` | function(0) · function mount() { |
| `normalizeBank` | function(1) · function normalizeBank(bank) { |
| `observationScope` | function(1) · function observationScope(bank) { |
| `open` | function(1) · function open(prefer) { |
| `planCost` | function(2) · function planCost(bank, live) { |
| `probes` | function(1) · function probes(bank) { |
| `quick` | function(2) · function quick(bank, opts) { |
| `renderAll` | function(0) · function renderAll() { renderHead(); renderVerdict(); renderCanonical(); renderFocus(); } |
| `residualOf` | function(1) · function residualOf(e) { |
| `residualTexts` | function(1) · function residualTexts(bank) { |
| `resolveSource` | function(1) · function resolveSource(prefer) { |
| `runPlan` | function(0) · function runPlan() { |
| `runQuick` | function(1) · function runQuick(opts) { |
| `shown` | function(0) · function shown() { return state.analysis \|\| state.quick; } |
| `state` | object{12} |
| `statusFor` | function(5) · function statusFor(live, symmetries, rank, exact, phantom) { |
| `strings` | object{2} |
| `survey` | function(2) · function survey(bank, needle) { |
| `verdictJSON` | function(0) · function verdictJSON() { |
| `version` | string "u3ve.ident-panel/1.0" |
| `views` | object{7} |

## `U.ImportBankFromMathesis`

| export | signature |
|---|---|
| `create` | function(1) · function create(deps) { |

## `U.Ingest`

| export | signature |
|---|---|
| `analyze` | function(2) · function analyzeText(text, opts) { |
| `formats` | array[14] |
| `fromFile` | function(2) · async function fromFile(file, opts) { |
| `fromText` | function(2) · function fromText(text, opts) { return analyzeText(text, opts); } |
| `listAdapters` | function(0) · function listAdapters() { return adapters.map(function (a) { return { id: a.id, label: a.label \|\| a.id, ext... |
| `registerAdapter` | function(1) · function registerAdapter(adapter) { |
| `toModel` | function(1) · function toModel(candidate) { |
| `version` | string "7.0" |

## `U.IngestDocx`

| export | signature |
|---|---|
| `entries` | function(1) · function entries(b) { |
| `extract` | function(1) · async function extract(buffer) { |
| `extractText` | function(1) · function extractText(xml) { |

## `U.IngestInfer`

| export | signature |
|---|---|
| `VERSION` | string "7.0" |
| `infer` | function(2) · function infer(doc, opts) { |
| `parseLhs` | function(1) · function parseLhs(raw) { |
| `prepare` | function(1) · function prepare(doc) { |

## `U.IngestLatex`

| export | signature |
|---|---|
| `audit` | function(1) · function audit(items) { |
| `equations` | function(2) · function equations(tex, opts) { |
| `matrix` | function(1) · function matrix(tex) { |
| `plain` | function(1) · function plain(toks) { return texInner(toks); } |
| `sanitize` | function(1) · function sanitize(s) { |
| `toBankFragments` | function(1) · function toBankFragments(tex) { |
| `tokenize` | function(1) · function tokenize(src) { |
| `version` | string "u3ve.latex/1.0" |

## `U.IngestParse`

| export | signature |
|---|---|
| `decodeText` | function(1) · function decodeText(bytes) { |
| `detectFormat` | function(3) · function detectFormat(text, name, mime) { |
| `extractMeta` | function(1) · function extractMeta(lines) { |
| `extractParams` | function(1) · function extractParams(lines) { |
| `parseCSV` | function(2) · function parseCSV(text, opts) { |
| `parseDocument` | function(2) · function parseDocument(text, opts) { |
| `parseIPYNB` | function(2) · function parseIPYNB(text, opts) { |
| `parseJSON` | function(2) · function parseJSON(text, opts) { |
| `parseMatrixText` | function(1) · function parseMatrixText(text) { |
| `parseModelica` | function(2) · function parseModelica(text, opts) { |
| `parseTextDocument` | function(2) · function parseTextDocument(text, opts) { |
| `sniffDelimiter` | function(1) · function sniffDelimiter(text) { |

## `U.IngestSyntax`

| export | signature |
|---|---|
| `FUNCS` | array[34] |
| `asciiToText` | function(1) · function asciiToText(src) { |
| `cleanExpression` | function(2) · function cleanExpression(src, opts) { |
| `insertImplicitMultiplication` | function(1) · function insertImplicitMultiplication(src) { |
| `isFunctionName` | function(1) · function isFunctionName(name) { |
| `latexToText` | function(1) · function latexToText(src) { |
| `mathematicaToText` | function(1) · function mathematicaToText(src) { |
| `matlabToText` | function(1) · function matlabToText(src) { |
| `normalizeUnicode` | function(1) · function normalizeUnicode(src) { |
| `pythonToText` | function(1) · function pythonToText(src) { |
| `slug` | function(2) · function slug(src, fallback) { |
| `splitCases` | function(1) · function splitCases(src) { |
| `splitEquationSides` | function(1) · function splitEquationSides(src) { |
| `splitStatements` | function(1) · function splitStatements(src) { |
| `stripMathDelimiters` | function(1) · function stripMathDelimiters(src) { |

## `U.IngestXML`

| export | signature |
|---|---|
| `attr` | function(2) · function attr(node, name) { |
| `childNodes` | function(2) · function childNodes(node, name) { |
| `decode` | function(1) · function decode(s) { |
| `descendants` | function(3) · function descendants(node, name, out) { |
| `first` | function(2) · function first(node, name) { |
| `mathmlToExpr` | function(1) · function mathmlToExpr(node) { |
| `parseCellML` | function(1) · function parseCellML(text) { |
| `parseMathML` | function(1) · function parseMathML(text) { |
| `parseSBML` | function(1) · function parseSBML(text) { |
| `parseXML` | function(1) · function parseXML(src) { |
| `textOf` | function(1) · function textOf(node) { |

## `U.Journal`

| export | signature |
|---|---|
| `KINDS` | object{4} |
| `LAYER_STATUS` | object{4} |
| `OPS` | object{10} |
| `SCHEMA` | string "u3ve.project/1.0" |
| `append` | function(3) · function append(project, op, opts) { |
| `blank` | function(1) · function blank(opts) { |
| `checkout` | function(3) · function checkout(project, branch, commitId) { |
| `cherryPickLayer` | function(5) · function cherryPickLayer(project, fromBranch, layerId, newLayerId, opts) { |
| `commit` | function(3) · function commit(project, title, opts) { |
| `createBranch` | function(5) · function createBranch(project, name, fromBranch, seq, opts) { |
| `diff` | function(2) · function diff(a, b) { |
| `fork` | function(2) · function fork(prototype, opts) { |
| `layerFold` | function(2) · function layerFold(journal, lineage) { |
| `lineageOf` | function(3) · function lineageOf(project, branchId, commit) { |
| `materialize` | function(3) · function materialize(project, branchId, commitId) { |
| `parseTarget` | function(1) · function parseTarget(target) { |
| `setLayerEnabled` | function(4) · function setLayerEnabled(project, branch, layerId, enabled) { |
| `squash` | function(2) · function squash(project, opts) { |
| `stabilizeIR` | function(1) · function stabilizeIR(ir) { |
| `validateOp` | function(3) · function validateOp(project, op, mat) { |
| `verify` | function(1) · function verify(project) { |

## `U.Ladder`

| export | signature |
|---|---|
| `LABELS` | array[10] |
| `WEIGHTS` | array[10] |
| `evaluate` | function(1) · function evaluate(artifacts) { |
| `ratio` | function(2) · function ratio(a, b) { return b > 0 ? Math.max(0, Math.min(1, a / b)) : 0; } |

## `U.LargeBankImport`

| export | signature |
|---|---|
| `MAX_BANK` | number 67108864 |
| `MAX_FILE` | number 536870912 |
| `MAX_UNPACKED` | number 536870912 |
| `classify` | function(3) · function classify(value, opts, trail) { |
| `extractFromText` | function(2) · function extractFromText(text, opts) { |
| `isTopObject` | function(1) · function isTopObject(text) { |
| `read` | function(2) · async function read(file, opts) { |

## `U.LocalStoragePort`

| export | signature |
|---|---|
| `JOURNAL_KEY` | string "u3ve.handoff.journal" |
| `create` | function(1) · function create(raw) { |

## `U.MIRAdapter`

| export | signature |
|---|---|
| `create` | function(1) · function create(deps) { |
| `normalize` | function(1) · function normalize(mir) { |
| `schema` | string "u3ve.mir/1.0" |

## `U.Mathesis`

| export | signature |
|---|---|
| `analyze` | function(2) · function analyze(input, opts) { |
| `autoInferRanges` | function(1) · function autoInferRanges(bank) { |
| `fromBank` | function(2) · function fromBank(input, meta) { |
| `toBank` | function(1) · function toBank(report) { |
| `toFragments` | function(1) · function toFragments(bank) { |
| `toMarkdown` | function(1) · function toMarkdown(report) { |
| `toModelSpec` | function(1) · function toModelSpec(report) { |
| `toSynthesis` | function(1) · function toSynthesis(report) { |
| `version` | string "u3ve.mathgen/1.0" |

## `U.MathesisCausal`

| export | signature |
|---|---|
| `build` | function(3) · function build(ontology, graph, opts) { |
| `roleOf` | function(1) · function roleOf(cls) { |
| `signOf` | function(1) · function signOf(rel) { |
| `version` | string "u3ve.causal/1.0" |

## `U.MathesisEquations`

| export | signature |
|---|---|
| `build` | function(3) · function build(ontology, causal, opts) { |
| `canonicalizeConstraints` | function(2) · function canonicalizeConstraints(bank, opts) { |
| `dimensionlessGroups` | function(1) · function dimensionlessGroups(ontology) { |
| `equationSymbols` | function(1) · function equationSymbols(bank) { |
| `equationTargets` | function(1) · function equationTargets(equations) { |
| `ident` | function(2) · function ident(label, used) { |
| `mergeBanks` | function(2) · function mergeBanks(base, extra) { |
| `nullspace` | function(2) · function nullspace(matrix, cols) { |
| `recomputeGainUnits` | function(1) · function recomputeGainUnits(bank) { |
| `sameEquation` | function(2) · function sameEquation(a, b) { |
| `sanitizeBank` | function(1) · function sanitizeBank(bank) { |
| `sanitizeIdentifier` | function(1) · function sanitizeIdentifier(label) { return ident(label); } |
| `version` | string "u3ve.equations/1.0" |

## `U.MathesisGraph`

| export | signature |
|---|---|
| `build` | function(2) · function build(ontology, opts) { |
| `toDot` | function(1) · function toDot(graph) { |
| `version` | string "u3ve.structuregraph/1.0" |

## `U.MathesisLLM`

| export | signature |
|---|---|
| `CONFIG_KEY` | string "u3ve.mathesis.llm" |
| `ENTITY_CLASSES` | array[10] |
| `GATE_LABELS` | array[10] |
| `GATE_TASKS` | array[10] |
| `KEY_KEY` | string "u3ve.mathesis.llm.key" |
| `KEY_PREFIX` | string "u3ve.mathesis.llm.keys." |
| `LAW_KINDS` | array[5] |
| `PAYLOAD_SCHEMA` | string "u3ve.mathesis.llm-payload/1.2" |
| `PROFILES_KEY` | string "u3ve.mathesis.llm.profiles" |
| `PROFILES_SCHEMA` | string "u3ve.mathesis.llm-profiles/1.1" |
| `PROVIDERS` | array[10] |
| `ROLES` | array[4] |
| `SCHEMA` | string "u3ve.mathesis.llm/1.2" |
| `SORTS` | array[5] |
| `TASK_SCHEMA` | string "u3ve.mathesis.llm-task/1.1" |
| `TOKEN_PLAN_ALIASES` | array[1] |
| `TOKEN_PLAN_HOST` | string "token-plan.maas.qwencloudapi.com" |
| `applyMonotone` | function(2) · function applyMonotone(ladder, before) { |
| `artifactsFor` | function(3) · function artifactsFor(bank, payload, opts) { |
| `buildReport` | function(2) · function buildReport(payload, opts) { |
| `buildRequest` | function(2) · function buildRequest(cfg, opts) { |
| `canonicalTokenPlan` | function(1) · function canonicalTokenPlan(value) { |
| `chunkText` | function(3) · function chunkText(text, cfg, ctx) { |
| `clearConfig` | function(1) · function clearConfig(storage) { try { if (storage) storage.removeItem(CONFIG_KEY); } catch (e) {} } |
| `connectionName` | function(1) · function connectionName(cfg) { |
| `contextWindow` | function(1) · function contextWindow(cfg) { |
| `defaults` | function(0) · function defaults() { |
| `deleteProfile` | function(2) · function deleteProfile(storage, name) { |
| `estimateTokens` | function(1) · function estimateTokens(value) { return Math.ceil(str(value).length / 3.5); } |
| `exportProfiles` | function(1) · function exportProfiles(storage) { |
| `extractText` | function(2) · function extractText(cfg, raw) { |
| `forgetKey` | function(3) · function forgetKey(browserStorage, session, cfg) { |
| `gateTask` | function(1) · function gateTask(level) { |
| `holdout` | function(2) · function holdout(bank, opts) { |
| `homogeneity` | function(3) · function homogeneity(lhs, rhs, symbols) { |
| `importProfiles` | function(3) · function importProfiles(storage, input, opts) { |
| `isReasoningModel` | function(1) · function isReasoningModel(model) { |
| `isTokenPlanHost` | function(1) · function isTokenPlanHost(value) { |
| `keyRefFor` | function(1) · function keyRefFor(cfg) { |
| `keySlot` | function(1) · function keySlot(cfg) { return KEY_PREFIX + keyRefFor(cfg); } |
| `ladderDelta` | function(2) · function ladderDelta(before, after) { |
| `levelSummary` | function(1) · function levelSummary(ladder) { |
| `listModels` | function(2) · function listModels(cfg, opts) { |
| `listProfiles` | function(1) · function listProfiles(storage) { |
| `loadConfig` | function(1) · function loadConfig(storage) { |
| `loadKey` | function(3) · function loadKey(browserStorage, session, cfg) { |
| `loadProfile` | function(2) · function loadProfile(storage, name) { |
| `loadProfiles` | function(1) · function listProfiles(storage) { |
| `locateQuote` | function(2) · function locateQuote(text, quote) { |
| `maskKey` | function(1) · function maskKey(key) { |
| `mergePayloads` | function(1) · function mergePayloads(list) { |
| `messagesFor` | function(2) · function messagesFor(text, ctx) { |
| `normalizeConfig` | function(1) · function normalizeConfig(input) { |
| `normalizePayload` | function(2) · function normalizePayload(input, opts) { |
| `normalizeText` | function(1) · function normalizeText(s) { return str(s).replace(/\s+/g, " "); } |
| `outputShape` | function(0) · function outputShape() { |
| `parseJson` | function(1) · function parseJson(text) { |
| `profilesDoc` | function(1) · function profilesDoc(storage) { |
| `provider` | function(1) · function provider(id) { |
| `providers` | function(0) · function () { return PROVIDERS.slice(); } |
| `proxyRequired` | function(1) · function proxyRequired(cfg) { |
| `relayHint` | function(1) · function relayHint(cfg) { |
| `relayProbe` | function(2) · function relayProbe(cfg, opts) { |
| `routeOf` | function(1) · function routeOf(cfg) { |
| `runTask` | function(2) · function runTask(cfg, opts) { |
| `saveConfig` | function(2) · function saveConfig(storage, cfg) { |
| `saveKey` | function(3) · function saveKey(browserStorage, session, cfg) { |
| `saveProfile` | function(2) · function saveProfile(storage, cfg) { |
| `send` | function(2) · function send(cfg, opts) { |
| `systemPrompt` | function(0) · function systemPrompt() { |
| `taskEnvelope` | function(2) · function taskEnvelope(text, ctx) { |
| `testConnection` | function(2) · function testConnection(cfg, opts) { |
| `toBank` | function(2) · function toBank(payload, opts) { |
| `userPrompt` | function(2) · function userPrompt(text, ctx) { |
| `validateModel` | function(2) · function validateModel(cfg, models) { |
| `verifyModel` | function(2) · function verifyModel(cfg, opts) { |

## `U.MathesisLLMUI`

| export | signature |
|---|---|
| `askGate` | function(0) · function askGate() { |
| `config` | function(0) · function config() { |
| `diagnose` | function(0) · function diagnose() { |
| `exportConnections` | function(0) · function exportConnections() { |
| `forget` | function(0) · function forget() { |
| `importConnections` | function(1) · function importConnections(file) { |
| `init` | function(0) · function init() { |
| `ladderContext` | function(0) · function ladderContext() { |
| `load` | function(0) · function load() { |
| `persist` | function(1) · function persist(skipKey) { |
| `remove` | function(0) · function remove() { |
| `restore` | function(0) · function restore() { |
| `runDeep` | function(1) · function runDeep(focusLevel) { |
| `save` | function(0) · function save() { |
| `steps` | function(0) · function steps() { |
| `test` | function(0) · function test() { |
| `use` | function(0) · function use() { |
| `verify` | function(0) · function verify() { |

## `U.MathesisLexicon`

| export | signature |
|---|---|
| `analyze` | function(2) · function analyze(text, opts) { |
| `classify` | function(2) · function (w, next) { return kindOf(String(w \|\| "").toLowerCase(), next ? String(next).toLowerCase() : null); } |
| `headOfPhrase` | function(1) · function headOfPhrase(text) { |
| `isAdjective` | function(1) · function isAdjective(w) { |
| `isAdverb` | function(1) · function isAdverb(w) { |
| `isIntro` | function(1) · function isIntro(w) { return !!INTRO_WORDS[w]; } |
| `isMetadataTerm` | function(1) · function isMetadataTerm(w) { |
| `isNounSuffix` | function(1) · function isNounSuffix(w) { |
| `isPronoun` | function(1) · function isPronoun(w) { return !!PRONOUN[w]; } |
| `isRecurrent` | function(1) · function (text) { return RECURRENT.test(String(text \|\| "")); } |
| `lemma` | function(1) · function lemma(w) { |
| `lexTokens` | function(1) · function lexTokens(text) { |
| `mechanism` | function(1) · function mechanism(verb) { |
| `polarity` | function(1) · function polarity(verb) { |
| `preprocess` | function(1) · function preprocess(text) { |
| `rootOf` | function(1) · function rootOf(w) { |
| `sameRoot` | function(2) · function sameRoot(a, b) { |
| `sentences` | function(1) · function sentences(text) { |
| `tokens` | function(1) · function tokens(text) { |
| `version` | string "u3ve.lexicon/1.0" |

## `U.MathesisOntology`

| export | signature |
|---|---|
| `build` | function(2) · function build(lexicon, opts) { |
| `toText` | function(1) · function toText(ontology) { |
| `typeFor` | function(2) · function typeFor(label, attrs) { |
| `unitFor` | function(3) · function unitFor(label, attrs, text) { |
| `upper` | object{13} |
| `version` | string "u3ve.ontology/1.0" |

## `U.MathesisReasoning`

| export | signature |
|---|---|
| `archetypes` | function(2) · function archetypes(ontology, causal) { |
| `build` | function(4) · function build(ontology, causal, equations, opts) { |
| `contradictions` | function(2) · function contradictions(ontology, causal) { |
| `morphological` | function(2) · function morphological(ontology, causal) { |
| `scamper` | function(2) · function scamper(ontology, causal) { |
| `version` | string "u3ve.reasoning/1.0" |

## `U.MathesisUI`

| export | signature |
|---|---|
| `getReport` | function(0) · function () { return state.report; } |
| `getText` | function(0) · function () { return $("#mg-text").value; } |
| `run` | function(0) · function run() { |
| `setReport` | function(1) · function (report) { |
| `setStatus` | function(1) · function setStatus(text) { var el = $("#mg-status"); if (el) el.textContent = text; } |
| `toast` | function(1) · function toast(msg) { var t = $("#mg-toast"); if (!t) return; t.textContent = msg; t.classList.add("show");... |

## `U.Migrate`

| export | signature |
|---|---|
| `bankFragments` | function(1) · function bankFragments(bank) { |
| `fromHandoff20` | function(2) · function fromHandoff20(raw, store) { |
| `fromV297` | function(3) · function fromV297(storage, store, opts) { |
| `handoff` | function(2) · function handoff(task, opts) { |
| `makeHandoff` | function(2) · function makeHandoff(project, opts) { |

## `U.ModelGraph`

| export | signature |
|---|---|
| `affineModel` | function(3) · function affineModel(residual, n, opts) { |
| `affineSolve` | function(5) · function affineSolve(residual, jacUnused, theta, names, opts) { |
| `analyzeBank` | function(2) · function analyzeBank(bank, opts) { |
| `blocks` | function(2) · function blocks(inc, m) { |
| `columnRank` | function(2) · function columnRank(J, tol) { |
| `dm` | function(2) · function dm(inc, m) { |
| `estimate` | function(2) · function estimate(bank, opts) { |
| `identifiability` | function(3) · function identifiability(J, names, opts) { |
| `incidence` | function(2) · function incidence(equations, known) { |
| `leastSquares` | function(2) · function leastSquares(bank, opts) { |
| `lstsqQR` | function(3) · function lstsqQR(J, f, opts) { |
| `match` | function(1) · function match(inc) { |
| `numericJacobian` | function(3) · function numericJacobian(residuals, theta, opts) { |
| `residualPlan` | function(3) · function residualPlan(bank, scope, opts) { |
| `seriesEntries` | function(1) · function seriesEntries(scope) { |
| `svd` | function(1) · function svd(A) { |
| `version` | string "u3ve.graph/1.0" |

## `U.NexusAnalysis`

| export | signature |
|---|---|
| `quantile` | function(2) · function quantile(arr, q) { |
| `rank` | function(2) · function rank(matrix, tol) { |
| `sampleable` | function(1) · function sampleable(system) { |
| `sensitivity` | function(2) · function sensitivity(system, opts) { |
| `uncertainty` | function(2) · function uncertainty(system, opts) { |

## `U.NexusAssembler`

| export | signature |
|---|---|
| `assemble` | function(1) · function assemble(model) { |
| `data` | function(0) · function () { return DATA; } |
| `setData` | function(1) · function setData(datasets) { |

## `U.NexusCharts`

| export | signature |
|---|---|
| `fmt` | function(1) · function fmt(v) { |
| `render` | function(2) · function render(host, spec) { |

## `U.NexusConflicts`

| export | signature |
|---|---|
| `detect` | function(2) · function detect(system, structure) { |
| `minimal` | function(3) · function minimal(system, ids, predicate) { |
| `table` | function(1) · function table(system) { |
| `targetOf` | function(1) · function targetOf(e) { |

## `U.NexusDAE`

| export | signature |
|---|---|
| `checkConstraints` | function(3) · function checkConstraints(system, values, t) { |
| `initial` | function(2) · function initial(system, opts) { |
| `metrics` | function(3) · function metrics(system, rows, violations) { |
| `solve` | function(2) · function solve(system, opts) { |
| `solveLinear` | function(2) · function solveLinear(A, b) { |

## `U.NexusEditMap`

| export | signature |
|---|---|
| `applyPresentation` | function(2) · function applyPresentation(map, op) { |
| `nextId` | function(2) · function nextId(model, type) { |
| `toOp` | function(2) · function toOp(event, ctx) { |
| `validate` | function(2) · function validate(model, event) { |

## `U.NexusEditor`

| export | signature |
|---|---|
| `destroy` | function(0) · function destroy() { if (state.container) clear(state.container); state.container = null; state.opts = null... |
| `mount` | function(2) · function mount(container, opts) { |
| `setModel` | function(1) · function setModel(ir) { state.model = ir; if (state.mounted) render(); } |
| `setReadOnly` | function(1) · function setReadOnly(flag) { if (!state.opts) return; state.opts.readOnly = !!flag; if (state.mounted) rend... |

## `U.NexusEmbed`

| export | signature |
|---|---|
| `destroy` | function(0) · function destroy() { if (state.container) clear(state.container); state.container = null; state.opts = null... |
| `mount` | function(2) · function mount(container, opts) { |
| `setModel` | function(1) · function setModel(ir) { state.model = ir; if (state.mounted) render(); } |
| `setReadOnly` | function(1) · function setReadOnly(flag) { if (!state.opts) return; state.opts.readOnly = !!flag; if (state.mounted) rend... |

## `U.NexusExtract`

| export | signature |
|---|---|
| `apply` | function(2) · function apply(model, extraction) { |
| `components` | array[10] |
| `extract` | function(2) · function extract(text, opts) { |
| `llm` | object null |

## `U.NexusIR`

| export | signature |
|---|---|
| `SCHEMA` | string "u3ve.nexus/1.0" |
| `addComponent` | function(3) · function addComponent(model, type, opts) { |
| `addDataset` | function(2) · function addDataset(model, d) { |
| `addFragment` | function(2) · function addFragment(model, f) { |
| `clone` | function(1) · function clone(o) { return JSON.parse(JSON.stringify(o)); } |
| `connect` | function(5) · function connect(model, aComp, aPort, bComp, bPort) { |
| `connectionsFor` | function(3) · function connectionsFor(model, componentId, portId) { |
| `disconnect` | function(2) · function disconnect(model, id) { model.connections = model.connections.filter(function (e) { return e.id !=... |
| `empty` | function(1) · function empty(opts) { |
| `normalize` | function(1) · function normalize(input) { |
| `otherEnd` | function(3) · function otherEnd(e, componentId, portId) { |
| `prov` | function(4) · function prov(source, kind, ref, extra) { |
| `removeComponent` | function(2) · function removeComponent(model, id) { |
| `toJSON` | function(1) · function toJSON(model) { return JSON.stringify(model, null, 2); } |
| `uid` | function(1) · function uid(prefix) { return prefix + "-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6... |

## `U.NexusOntology`

| export | signature |
|---|---|
| `component` | function(5) · function component(type, id, x, y, overrides) { |
| `defaults` | function(1) · function defaults(type) { |
| `domains` | object{4} |
| `groups` | function(0) · function groups() { |
| `palette` | function(0) · function palette() { |
| `portOf` | function(2) · function portOf(component, portId) { |
| `portsOf` | function(1) · function portsOf(component) { |
| `schema` | string "u3ve.nexus.ontology/1.0" |
| `types` | object{13} |

## `U.NexusPresets`

| export | signature |
|---|---|
| `get` | function(1) · function get(id) { |
| `list` | function(0) · function () { return PRESETS.map(function (p) { return { id: p.id, label: p.label, description: p.descripti... |
| `presets` | array[4] |

## `U.NexusStructure`

| export | signature |
|---|---|
| `analyze` | function(1) · function analyze(system) { |
| `maximumMatching` | function(2) · function maximumMatching(adj, nVars) { |
| `unknownIds` | function(1) · function unknownIds(system) { |

## `U.NexusUnits`

| export | signature |
|---|---|
| `DIM_KEYS` | array[8] |
| `UNITS` | object{182} |
| `checkEquation` | function(3) · function checkEquation(lhs, rhs, symbols) { |
| `checkExpression` | function(2) · function checkExpression(src, symbols) { |
| `compatDim` | function(2) · function compatDim(a, b) { |
| `compatible` | function(2) · function compatible(a, b) { |
| `convert` | function(3) · function convert(value, from, to) { |
| `dim` | function(1) · function dim(o) { |
| `dimOf` | function(2) · function dimOf(node, ctx) { |
| `dimText` | function(1) · function dimText(d) { |
| `dimensionless` | function(1) · function dimensionless(d) { return sameDim(d, dim({})); } |
| `parse` | function(1) · function parse(src) { |
| `sameDim` | function(2) · function sameDim(a, b) { |
| `unitDim` | function(1) · function unitDim(unit) { var p = parse(unit); return p.ok ? p.unit.dim : null; } |

## `U.Ontology`

| export | signature |
|---|---|
| `CONTEXT` | string "https://u3ve.dev/ontology/dataset/1.0" |
| `SCHEMA` | string "u3ve.dataset/1.0" |
| `UNITS` | object{71} |
| `VERSION` | string "13.0" |
| `baseName` | function(1) · function baseName(header) { |
| `canonicalUnit` | function(1) · function canonicalUnit(raw) { |
| `convert` | function(3) · function convert(value, from, to) { |
| `dataset` | function(1) · function dataset(spec) { |
| `formatTime` | function(2) · function formatTime(ms, opts) { |
| `isTimeName` | function(1) · function isTimeName(name) { |
| `normalizeUnit` | function(1) · function normalizeUnit(raw) { |
| `observation` | function(3) · function observation(t, value, opts) { |
| `parseTime` | function(2) · function parseTime(value, opts) { |
| `quantityKind` | function(1) · function quantityKind(raw) { |
| `sameDimension` | function(2) · function sameDimension(a, b) { |
| `series` | function(1) · function series(spec) { |
| `unitFromHeader` | function(1) · function unitFromHeader(header) { |
| `unitInfo` | function(1) · function unitInfo(raw) { |

## `U.Planner`

| export | signature |
|---|---|
| `FAMILY_LABEL` | object{15} |
| `plan` | function(2) · function plan(model, analysis) { |

## `U.Presentation`

| export | signature |
|---|---|
| `axis` | function(4) · function axis(raw, fallbackLabel, fallbackUnit, fallbackField) { |
| `modelList` | function(1) · function modelList(opts) { |
| `resolve` | function(1) · function resolve(opts) { |

## `U.Problem`

| export | signature |
|---|---|
| `MAX_COLUMNS` | number 256 |
| `MAX_ROWS` | number 400 |
| `SCHEMA` | string "u3ve.problem/1.0" |
| `addTerms` | function(1) · function addTerms(text) { |
| `assumptionProbe` | function(2) · function assumptionProbe(spec, opts) { |
| `bindValues` | function(3) · function bindValues(spec, bank, opts) { |
| `binderNames` | function(1) · function binderNames(raw) { |
| `classifyRowKind` | function(4) · function classifyRowKind(lhs, op, rhs, decisions) { |
| `compileCorpus` | function(2) · function compileCorpus(payload, ctx) { |
| `compileProblem` | function(2) · function compileProblem(tex, ctx) { |
| `expandIndexSets` | function(2) · function expandIndexSets(text, sets) { |
| `explain` | function(3) · function explain(spec, solved, verdict) { |
| `familyKey` | function(2) · function familyKey(name, drop) { |
| `finalizeSpec` | function(2) · function finalizeSpec(spec, ctx) { |
| `foldParamName` | function(1) · function foldParamName(nm) { |
| `indexDrop` | function(2) · function indexDrop(spec, sets) { |
| `isProblemStatement` | function(1) · function isProblemStatement(tex) { |
| `namesOf` | function(2) · function namesOf(text, keep) { |
| `problemVerdict` | function(3) · function problemVerdict(spec, solved, opts) { |
| `relationsOf` | function(1) · function relationsOf(text) { |
| `slotNames` | function(1) · function slotNames(spec) { |
| `solveProblem` | function(2) · function solveProblem(spec, opts) { |
| `splitOn` | function(2) · function splitOn(text, sep) { |
| `splitStatement` | function(1) · function splitStatement(tex) { |
| `termParts` | function(1) · function termParts(text) { |
| `toAlgebra` | function(1) · function toAlgebra(tex) { |
| `tokenTest` | function(1) · function tokenTest(name) { |
| `version` | string "u3ve.problem/1.0" |

## `U.ProblemLift`

| export | signature |
|---|---|
| `VERSION` | string "u3ve.problemlift/1.0" |
| `_internal` | object{9} |
| `bind` | function(2) · function bind(schema, bindings) { |
| `explain` | function(1) · function explain(schema) { |
| `lift` | function(2) · function lift(problem, opts) { |
| `run` | function(2) · function run(prepared, opts) { |

## `U.ProblemUI`

| export | signature |
|---|---|
| `copy` | function(0) · function copy() { |
| `last` | object null |
| `render` | function(1) · function render(rep) { |
| `run` | function(0) · function run() { |

## `U.ProjectStore`

| export | signature |
|---|---|
| `PACK` | string "u3ve.pack/1.0" |
| `PROJECT` | string "u3ve.project/1.0" |
| `create` | function(2) · function create(adapter, opts) { |
| `idbAdapter` | function(1) · function idbAdapter(name) { |
| `memoryAdapter` | function(0) · function memoryAdapter() { |
| `sanitizeImport` | function(2) · function sanitizeImport(value, depth) { |

## `U.Propagation`

| export | signature |
|---|---|
| `PRIORITY` | object{5} |
| `PRIORITY_NAMES` | object{5} |
| `invertLinear` | function(3) · function invertLinear(eq, name, known) { |
| `run` | function(2) · function run(bank, opts) { |
| `seed` | function(2) · function seed(bank, opts) { |
| `sourceRank` | function(1) · function sourceRank(src) { |
| `stepFor` | function(2) · function stepFor(eq, known) { |
| `varsOfEquation` | function(1) · function varsOfEquation(eq) { |
| `version` | string "u3ve.propagate/1.0" |

## `U.Qualia`

| export | signature |
|---|---|
| `extract` | function(2) · function extract(text, terms) { |
| `sentences` | function(1) · function sentences(text) { |
| `toBankConstraints` | function(1) · function toBankConstraints(bank) { |

## `U.Quality`

| export | signature |
|---|---|
| `RULES` | array[10] |
| `analyze` | function(2) · function analyze(model, opts) { |

## `U.Reactive`

| export | signature |
|---|---|
| `affectedBlocks` | function(3) · function affectedBlocks(structure, symbols, equations) { |
| `affectedFromSystem` | function(4) · function affectedFromSystem(structure, system, symbols, equations) { |
| `blockHash` | function(2) · function blockHash(block, system) { |
| `plan` | function(4) · function plan(prevSystem, nextSystem, prevStructure, nextStructure) { |
| `systemDiff` | function(2) · function systemDiff(prev, next) { |

## `U.Refine`

| export | signature |
|---|---|
| `FIDELITY` | object{4} |
| `active` | function(2) · function active(mat, target) { |
| `badge` | function(1) · function badge(fidelity) { return (FIDELITY[fidelity] \|\| FIDELITY.L1).label; } |
| `chain` | function(2) · function chain(mat, target) { |
| `evidenceFor` | function(1) · function evidenceFor(op) { |
| `fidelityMap` | function(1) · function fidelityMap(mat) { |
| `fidelityOf` | function(2) · function fidelityOf(project, layerId) { |
| `layerOf` | function(2) · function layerOf(project, layerId) { |
| `requireEvidence` | function(1) · function requireEvidence(op) { |
| `resetToSnapshot` | function(1) · function resetToSnapshot(project) { |
| `stack` | function(2) · function stack(mat, target) { |
| `toggle` | function(3) · function toggle(project, layerId, enabled) { |

## `U.Report`

| export | signature |
|---|---|
| `certificate` | function(3) · function certificate(project, gates, opts) { |
| `compare` | function(3) · function compare(a, b, opts) { |
| `json` | function(3) · function json(project, gates, opts) { |
| `markdown` | function(3) · function markdown(project, gates, opts) { |
| `resultHash` | function(1) · function resultHash(result) { |
| `verify` | function(1) · function verify(cert) { |

## `U.Runtime`

| export | signature |
|---|---|
| `compute` | function(4) · function (model, analysis, params, simState) { |
| `families` | object{15} |
| `utils` | object{13} |

## `U.Scroll`

| export | signature |
|---|---|
| `BREAK` | number 1180 |
| `KEY` | string "u3ve-scroll-mode" |
| `apply` | function(1) · function apply(doc) { |
| `init` | function(1) · function init(doc) { |
| `label` | function(1) · function label(mode) { return mode === "stacked" ? "⤓ Whole page" : "⤢ Columns"; } |
| `reveal` | function(2) · function reveal(doc, selector) { |

## `U.Shell`

| export | signature |
|---|---|
| `mount` | function(1) · function mount(root) { |

## `U.Streams`

| export | signature |
|---|---|
| `RingBuffer` | function(1) · function RingBuffer(max) { |
| `Stream` | function(1) · function Stream(opts) { |
| `create` | function(1) · function (opts) { return new Stream(opts); } |
| `eventToPoints` | function(2) · function eventToPoints(payload, opts) { |
| `fromConfig` | function(1) · function fromConfig(cfg) { |
| `open` | function(1) · function open(opts) { |
| `version` | string "13.0" |

## `U.Symbolic`

| export | signature |
|---|---|
| `R0` | object{2} |
| `R1` | object{2} |
| `astText` | function(1) · function astText(ast) { |
| `atomKey` | function(1) · function atomKey(a) { |
| `atomText` | function(1) · function atomText(a) { |
| `canonical` | function(2) · function canonical(src, opts) { |
| `compileRf` | function(1) · function compileRf(f) { |
| `dependsOn` | function(2) · function dependsOn(src, name) { |
| `diff` | function(3) · function diff(src, name, opts) { |
| `diffRf` | function(3) · function diffRf(f, name, flag) { |
| `equals` | function(2) · function (a, b) { |
| `evalRf` | function(2) · function evalRf(f, scope) { |
| `fromNum` | function(1) · function fromNum(v) { |
| `jacobianAt` | function(3) · function jacobianAt(rfs, names, scope) { |
| `jacobianText` | function(2) · function jacobianText(rfs, names) { |
| `rat` | function(2) · function rat(n, d) { |
| `req` | function(2) · function req(a, b) { return asDouble(a) === asDouble(b); } |
| `rfAdd` | function(2) · function rfAdd(x, y) { |
| `rfAtom` | function(1) · function rfAtom(a) { |
| `rfC` | function(1) · function rfC(r) { return { num: constPoly(r), den: null, atoms: {} }; } |
| `rfDiv` | function(2) · function rfDiv(x, y) { |
| `rfIsConst` | function(1) · function rfIsConst(f) { return rfSymbols(f).length === 0; } |
| `rfIsZero` | function(1) · function rfIsZero(f) { return !f \|\| !f.num.length; } |
| `rfMul` | function(2) · function rfMul(x, y) { |
| `rfNeg` | function(1) · function rfNeg(x) { return { num: polyNeg(x.num), den: x.den ? polyNeg(x.den) : null, atoms: x.atoms }; } |
| `rfPowMon` | function(2) · function rfPowMon(x, q) { |
| `rfRat` | function(1) · function rfRat(f) { /* f is a pure number -> rational */ |
| `rfSub` | function(2) · function rfSub(x, y) { return rfAdd(x, rfNeg(y)); } |
| `rfSymbols` | function(1) · function rfSymbols(f) { return Object.keys(namesToSet(rfVars(f))).sort(); } |
| `rfText` | function(1) · function rfText(f) { |
| `rnum` | function(1) · function rnum(a) { return isIrr(a) ? a.irr : (a.d === 1 ? a.n : a.n / a.d); } |
| `rtext` | function(1) · function rtext(a) { |
| `subst` | function(3) · function subst(src, name, replacement) { |
| `subtract` | function(2) · function (a, b) { |
| `toRf` | function(2) · function toRf(ast, flag) { |
| `version` | string "u3ve.symbolic/1.0" |

## `U.SynthConflicts`

| export | signature |
|---|---|
| `detect` | function(2) · function detect(bank, opts) { |
| `explain` | function(1) · function explain(rep) { |
| `version` | string "u3ve.conflicts/1.0" |

## `U.SynthDiagnose`

| export | signature |
|---|---|
| `explain` | function(1) · function explain(rep) { |
| `parameterCandidates` | function(2) · function parameterCandidates(bank, fed) { |
| `report` | function(2) · function report(bank, opts) { |
| `seriesScope` | function(2) · function seriesScope(bank, series) { |
| `version` | string "u3ve.diagnose/1.0" |

## `U.SynthDiscover`

| export | signature |
|---|---|
| `applyToBank` | function(3) · function applyToBank(bank, datasetId, result) { |
| `discover` | function(1) · function discover(opts) { |
| `discoverBank` | function(3) · function discoverBank(bank, datasetId, opts) { |
| `expressionOf` | function(2) · function expressionOf(model, axis) { |
| `predict` | function(3) · function predict(x, terms, coef) { |
| `terms` | array[10] |
| `version` | string "u3ve.discover/1.0" |

## `U.SynthExact`

| export | signature |
|---|---|
| `add` | function(2) · function add(a, b) { a = parse(a); b = parse(b); return frac(a.n * b.d + b.n * a.d, a.d * b.d); } |
| `det` | function(1) · function det(A) { |
| `div` | function(2) · function div(a, b) { a = parse(a); b = parse(b); if (b.n === 0n) throw new Error("division by zero"); retur... |
| `eq` | function(2) · function eq(a, b) { a = parse(a); b = parse(b); return a.n === b.n && a.d === b.d; } |
| `frac` | function(2) · function frac(n, d) { |
| `isZero` | function(1) · function isZero(a) { return parse(a).n === 0n; } |
| `mul` | function(2) · function mul(a, b) { a = parse(a); b = parse(b); return frac(a.n * b.n, a.d * b.d); } |
| `neg` | function(1) · function neg(a) { a = parse(a); return frac(-a.n, a.d); } |
| `nullspace` | function(1) · function nullspace(A) { |
| `parse` | function(1) · function parse(v) { |
| `rank` | function(1) · function rank(A) { return rref(A).rank; } |
| `rref` | function(1) · function rref(A) { |
| `solve` | function(2) · function solve(A, b) { |
| `sub` | function(2) · function sub(a, b) { a = parse(a); b = parse(b); return frac(a.n * b.d - b.n * a.d, a.d * b.d); } |
| `toNumber` | function(1) · function toNumber(a) { a = parse(a); return Number(a.n) / Number(a.d); } |
| `toString` | function(1) · function toString(a) { a = parse(a); return a.d === 1n ? String(a.n) : a.n + "/" + a.d; } |
| `version` | string "u3ve.exact/1.0" |

## `U.SynthKernel`

| export | signature |
|---|---|
| `analyze` | function(2) · function analyze(bank, opts) { |
| `explain` | function(1) · function explain(report) { |
| `plan` | function(6) · function plan(bank, structure, units, conflicts, diagnosis, opts) { |
| `version` | string "u3ve.kernel/1.0" |

## `U.SynthLinalg`

| export | signature |
|---|---|
| `clone` | function(1) · function clone(A) { return A.map(function (r) { return r.slice(); }); } |
| `condition` | function(1) · function condition(A) { |
| `det` | function(1) · function det(A) { |
| `dot` | function(2) · function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; } |
| `identity` | function(1) · function identity(n) { var a = zeros(n, n); for (var i = 0; i < n; i++) a[i][i] = 1; return a; } |
| `inverse` | function(1) · function inverse(A) { |
| `leastSquares` | function(2) · function leastSquares(A, b) { |
| `lu` | function(1) · function lu(A) { |
| `matmul` | function(2) · function matmul(A, B) { var m = A.length, n = m ? A[0].length : 0, p = B.length ? B[0].length : 0, C = zero... |
| `matvec` | function(2) · function matvec(A, x) { return A.map(function (r) { return dot(r, x); }); } |
| `norm` | function(1) · function norm(a) { return Math.sqrt(dot(a, a)); } |
| `nullspace` | function(2) · function nullspace(A, tol) { |
| `qr` | function(1) · function qr(A) { |
| `rank` | function(2) · function rank(A, tol) { return rref(A, tol).rank; } |
| `rref` | function(2) · function rref(A, tol) { |
| `solve` | function(2) · function solve(A, b) { |
| `transpose` | function(1) · function transpose(A) { var m = A.length, n = m ? A[0].length : 0, B = zeros(n, m); for (var i = 0; i < m; ... |
| `version` | string "u3ve.linalg/1.0" |
| `zeros` | function(2) · function zeros(m, n) { var a = []; for (var i = 0; i < m; i++) { var r = new Array(n); for (var j = 0; j < ... |

## `U.SynthODE`

| export | signature |
|---|---|
| `dopri5` | function(1) · function dopri5(opts) { |
| `integrate` | function(1) · function integrate(opts) { return (opts && opts.method === "dopri5") ? dopri5(opts) : rk4(opts); } |
| `rk4` | function(1) · function rk4(opts) { |
| `version` | string "u3ve.ode/1.0" |

## `U.SynthOptimize`

| export | signature |
|---|---|
| `linprog` | function(1) · function linprog(opts) { |
| `qpBox` | function(1) · function qpBox(opts) { |
| `version` | string "u3ve.optimize/1.0" |

## `U.SynthUI`

| export | signature |
|---|---|
| `cancelImport` | function(0) · function cancelLargeImport() { |
| `fromAtlas` | function(3) · function (payload, nodeId, opts) { |
| `importFile` | function(1) · function importLargeFile(file) { |
| `loadBank` | function(1) · function loadBank(bank) { |
| `loadPreset` | function(2) · function loadPreset(id, nodeId) { |
| `run` | function(0) · function run() { |
| `state` | object{8} |

## `U.SynthUnits`

| export | signature |
|---|---|
| `checkBank` | function(1) · function checkBank(bank) { |
| `checkExpression` | function(2) · function checkExpression(src, symbols) { return U.NexusUnits ? U.NexusUnits.checkExpression(src, symbols) :... |
| `compatible` | function(2) · function compatible(a, b) { return U.NexusUnits ? U.NexusUnits.compatible(a, b) : false; } |
| `convert` | function(3) · function convert(value, from, to) { return U.NexusUnits ? U.NexusUnits.convert(value, from, to) : { ok: fal... |
| `dimText` | function(1) · function dimText(d) { return U.NexusUnits ? U.NexusUnits.dimText(d) : "?"; } |
| `symbolUnit` | function(2) · function symbolUnit(bank, name) { |
| `version` | string "u3ve.synth-units/1.0" |

## `U.Synthesis`

| export | signature |
|---|---|
| `compute` | function(4) · function compute(model, analysis, params, simState) { |
| `data` | function(0) · function () { return DATA; } |
| `indicators` | function(1) · function indicators(s) { |
| `openInStand` | function(2) · function openInStand(bank, opts) { |
| `pendingKey` | string "u3ve.synth.pending" |
| `preview` | function(2) · function preview(bank, opts) { |
| `resolve` | function(2) · function resolve(bank, opts) { |
| `sample` | function(2) · function sample(bank, opts) { |
| `scene` | function(2) · function scene(s, opts) { |
| `toModel` | function(2) · function toModel(bank, opts) { |
| `views` | function(1) · function views(s) { |

## `U.SynthesisBank`

| export | signature |
|---|---|
| `SCHEMA` | string "u3ve.bank/1.2" |
| `analyze` | function(1) · function analyze(input) { |
| `fromText` | function(2) · function fromText(text, opts) { |
| `isIdentifier` | function(1) · function isIdentifier(s) { return /^[A-Za-z_]\w*$/.test(String(s \|\| "").trim()); } |
| `normalize` | function(1) · function normalize(input) { |
| `projections` | function(2) · function projectionList(bank, opts) { |
| `splitEquation` | function(1) · function splitEquation(raw) { |

## `U.SynthesisPresets`

| export | signature |
|---|---|
| `algebraBank` | function(0) · function algebraBank() { |
| `datasetBank` | function(0) · function datasetBank() { |
| `energyBank` | function(1) · function energyBank(nodeId) { |
| `fiveBank` | function(0) · function fiveBank() { |
| `fragmentsBank` | function(0) · function fragmentsBank() { |
| `get` | function(2) · function get(id, nodeId) { |
| `installDemo` | function(0) · function installDemo() { |
| `nonlinearBank` | function(0) · function nonlinearBank() { |
| `presets` | array[6] |

## `U.SynthesisSolver`

| export | signature |
|---|---|
| `maxAbs` | function(1) · function maxAbs(v) { var m = 0; for (var i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i])); return ... |
| `residual` | function(2) · function residual(eq, scope) { |
| `solve` | function(3) · function solve(analysis, scope, opts) { |
| `solveLinear` | function(2) · function solveLinear(A, b) { |

## `U.T`

_no enumerable exports_

## `U.Tex`

| export | signature |
|---|---|
| `GREEK` | object{32} |
| `engine` | function(0) · function engine() { |
| `escape` | function(1) · function esc(s) { |
| `escapeTex` | function(1) · function texText(s) { |
| `fallback` | function(2) · function fallback(tex, cls) { |
| `formula` | function(4) · function formula(lhs, rel, rhs, opts) { |
| `fromAscii` | function(1) · function fromAscii(src) { |
| `isTex` | function(1) · function isTex(src) { |
| `mount` | function(2) · function mount(root, opts) { |
| `render` | function(2) · function render(tex, opts) { |
| `texFromExpr` | function(1) · function fromAscii(src) { |
| `version` | string "1.0.0" |

## `U.Theme`

| export | signature |
|---|---|
| `KEY` | string "u3ve.theme" |
| `THEMES` | array[10] |
| `apply` | function(2) · function apply(id, opts) { |
| `current` | function(0) · function () { return current; } |
| `hostTokens` | function(1) · function (id) { |
| `init` | function(1) · function init(opts) { |
| `initial` | function(0) · function initial() { |
| `list` | function(0) · function () { return THEMES.slice(); } |
| `onChange` | function(1) · function onChange(fn) { if (typeof fn === "function") listeners.push(fn); } |
| `set` | function(2) · function apply(id, opts) { |
| `tokens` | function(0) · function readTokens() { |
| `valid` | function(1) · function valid(id) { return !!(id && byId[id]); } |

## `U.TransferFile`

| export | signature |
|---|---|
| `download` | function(3) · function download(env, title, doc) { |
| `filename` | function(2) · function filename(env, title) { |
| `readFile` | function(4) · function readFile(file, cb, now, opts) { |

## `U.TransferLocal`

| export | signature |
|---|---|
| `create` | function(1) · function create(opts) { |

## `U.TransferUrl`

| export | signature |
|---|---|
| `b64url` | function(1) · function b64url(s) { |
| `clearHash` | function(2) · function clearHash(history, loc) { |
| `export` | function(2) · function exportEnvelope(env, loc) { |
| `readHash` | function(3) · function readHash(hash, now, opts) { |
| `unb64url` | function(1) · function unb64url(s) { |

## `U.Unify`

| export | signature |
|---|---|
| `SCHEMA` | string "u3ve.system/1.0" |
| `adaptBank` | function(1) · function adaptBank(bank) { |
| `binderTex` | function(1) · function binderTex(name) { |
| `cluster` | function(5) · function cluster(P, forms, lines, ctx, scope) { |
| `mergeBanks` | function(1) · function mergeBanks(list) { |
| `pieceRels` | function(3) · function pieceRels(P, cache, piece) { |
| `sig` | function(3) · function sig(P, name, drop) { |
| `systemOfNode` | function(3) · function systemOfNode(nodeOrId, payloadOrBank, opts) { |
| `unify` | function(2) · function unify(input, opts) { |
| `version` | string "u3ve.system/1.0" |

## `U.UnifyUI`

| export | signature |
|---|---|
| `copy` | function(0) · function copy() { |
| `last` | object null |
| `render` | function(1) · function render(rep) { |
| `run` | function(0) · function run() { |

## `U.V22`

| export | signature |
|---|---|
| `SCHEMA` | string "u3ve.v22.archetype-synthesis/1.0" |
| `build` | function(1) · function build(opts) { |
| `defaultArchetype` | string "A60" |
| `defaultNode` | string "G45G_FR_solar" |

## `U.V22Data`

| export | signature |
|---|---|
| `archetypes` | object{10} |
| `bank` | object{6} |
| `bindings` | object{4} |

## `U.V22UI`

| export | signature |
|---|---|
| `bankFromResult` | function(1) · function bankFromResult(r) { |
| `loadIntoBank` | function(0) · function loadIntoBank() { |
| `openStand` | function(0) · function openStand() { |
| `render` | function(1) · function render(r) { |
| `run` | function(0) · function run() { |
| `save` | function(0) · function save() { |
| `state` | object{1} |

## `U.VERSION`

| export | signature |
|---|---|
| `full` | string "30.4.0" |
| `text` | string "30.4" |

## `U.Validation`

| export | signature |
|---|---|
| `finiteSampling` | function(3) · function finiteSampling(model, analysis, params) { |
| `validate` | function(4) · function validate(model, analysis, params, result) { |

## `U.WorkbenchM2`

| export | signature |
|---|---|
| `aggregateObjective` | function(3) · function aggregateObjective(ir, preset, custom) { |
| `atlasNodes` | function(0) · function atlasNodes() { |
| `atlasSnapshot` | function(1) · function atlasSnapshot(node) { |
| `atlasTitle` | function(2) · function atlasTitle(node, at) { |
| `bankFromGate` | function(2) · function bankFromGate(gate, opts) { |
| `componentTemplate` | function(3) · function componentTemplate(type, ir, componentId) { |
| `datasetMeans` | function(1) · function datasetMeans(ir) { |
| `layerBadge` | function(2) · function layerBadge(id, layer) { |
| `modeForGate` | function(1) · function modeForGate(gate) { |
| `nextLayerId` | function(1) · function nextLayerId(project) { |
| `parseFragments` | function(3) · function parseFragments(text, layerId, start) { |
| `uniqueTitle` | function(2) · function uniqueTitle(existing, base) { |

## `U.WorkerPipeline`

| export | signature |
|---|---|
| `run` | function(1) · function run(task) { |

## `U.Xray`

| export | signature |
|---|---|
| `counts` | function(1) · function counts(layout) { return layout && layout.counts \|\| { equations: 0, symbols: 0, over: 0, under: 0, ... |
| `filter` | function(2) · function filter(layout, layer) { |
| `layout` | function(3) · function layout(system, structure, opts) { |
| `nodeId` | function(2) · function nodeId(kind, id) { return kind + ":" + id; } |
| `positions` | function(1) · function positions(layout) { |

## `U.bindValues`

_no enumerable exports_

## `U.copyText`

_no enumerable exports_
