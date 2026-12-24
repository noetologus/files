#!/usr/bin/env python3
"""Browser E2E for the Synthesis Studio: bank parse, LaTeX channel, diagnosis, Atlas wiring
   and the handoff into the main stand."""
from __future__ import annotations

import contextlib
import json
import http.server
import os
import socket
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class QuietServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        pass


@contextlib.contextmanager
def server():
    port = free_port()
    handler = lambda *a, **k: QuietHandler(*a, directory=str(ROOT), **k)  # noqa: E731
    httpd = QuietServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield port
    finally:
        httpd.shutdown()
        httpd.server_close()


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:  # pragma: no cover - optional dependency
        print(f"SKIP synthesis-e2e: Playwright is not installed ({exc.__class__.__name__}).")
        return 0

    with server() as port:
        base = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch()
            except Exception:
                try:
                    browser = pw.chromium.launch(executable_path=os.environ.get("U3VE_CHROMIUM"), args=["--no-sandbox"])
                except Exception as exc:
                    print(f"SKIP synthesis-e2e: Chromium is not available ({exc.__class__.__name__}).")
                    return 0
            page = browser.new_page(viewport={"width": 1500, "height": 1000})
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.route("https://fonts.gstatic.com/**", lambda r: r.abort())
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))

            page.goto(f"{base}/synthesis.html?tabs=all", wait_until="networkidle")
            page.wait_for_selector("#synth-status", timeout=15000)
            page.wait_for_timeout(700)
            assert "bank ready" in page.text_content("#synth-status"), "synthesis page did not initialise"
            assert page.evaluate("() => document.querySelector('#synth-scene').width") > 100, "3D canvas has no size"
            assert page.evaluate("() => U3VE.Synthesis && U3VE.SynthesisPresets"), "synthesis modules did not load"
            assert page.evaluate("() => !!U3VE.Catalog.byId['synth-energy-demo']"), "synthesis demo model is missing"

            # --- TZ v21 §1: the projection controls must stay in the main flow,
            # before the preview, and the V22 panel must live below the kernel.
            def check_layout(width: int, height: int) -> None:
                page.set_viewport_size({"width": width, "height": height})
                page.evaluate("() => window.scrollTo(0, 0)")
                page.wait_for_timeout(120)
                layout = page.evaluate("""() => {
                    const rect = (id) => { const e = document.getElementById(id); if (!e) return null;
                        const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; };
                    const rectSel = (sel) => { const e = document.querySelector(sel); if (!e) return null;
                        const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; };
                    const solve = rect('synth-solve'), preview = rect('synth-scene');
                    const system = rectSel('.synth-system'), projection = rectSel('.synth-projection');
                    const v22 = rect('v22-panel'), kernel = rect('kernel-report');
                    const center = document.querySelector('.synth-center');
                    const diag = document.getElementById('synth-diagnostics');
                    const dcs = diag ? getComputedStyle(diag) : null;
                    const drect = diag ? rect('synth-diagnostics') : null;
                    const order = ['01 · FRAGMENT BANK','02 · SYSTEM','03 · PROJECTION','04 · PREVIEW','05 · KERNEL','ARCHETYPE SYNTHESIS','06 · ATLAS AS ONE SYSTEM']
                        .map(t => document.body.innerText.indexOf(t));
                    const sys = document.querySelector('.synth-system');
                    const sysTable = document.querySelector('.synth-system .synth-table-wrap');
                    return { solve, preview, system, projection, v22, kernel, drect, dpos: dcs && dcs.position, order,
                             centerOverflow: center ? getComputedStyle(center).overflowY : null,
                             centerScroll: center ? { sh: center.scrollHeight, ch: center.clientHeight } : null,
                             systemCardOverflow: sys ? getComputedStyle(sys).overflowY : null,
                             systemTableScroll: sysTable ? { sh: sysTable.scrollHeight, ch: sysTable.clientHeight } : null };
                }""")
                assert layout["solve"] and layout["preview"], f"projection/preview missing at {width}x{height}"
                assert layout["preview"]["y"] >= 0 and layout["preview"]["y"] + layout["preview"]["h"] <= height, \
                    f"preview is not visible at {width}x{height}: {layout['preview']}"
                assert abs(layout["projection"]["x"] - layout["system"]["x"]) < 2 and layout["projection"]["y"] > layout["system"]["y"], \
                    f"03 is not centred below 02 at {width}x{height}: {layout['system']} -> {layout['projection']}"
                assert layout["systemCardOverflow"] == "visible", \
                    f"02 has a second card-level scrollbar at {width}x{height}: {layout['systemCardOverflow']}"
                assert layout["systemTableScroll"] and layout["systemTableScroll"]["sh"] > layout["systemTableScroll"]["ch"], \
                    f"02 table has no autonomous scroll at {width}x{height}: {layout['systemTableScroll']}"
                assert layout["centerOverflow"] in ("scroll", "auto") and layout["centerScroll"] and layout["centerScroll"]["sh"] > layout["centerScroll"]["ch"], \
                    f"02+03 have no shared scroll at {width}x{height}: {layout['centerScroll']}"
                before = page.evaluate("() => ({s: document.querySelector('.synth-system').getBoundingClientRect().y, p: document.querySelector('.synth-projection').getBoundingClientRect().y})")
                page.evaluate("() => { document.querySelector('.synth-center').scrollTop = 100; }")
                page.wait_for_timeout(80)
                after = page.evaluate("() => ({s: document.querySelector('.synth-system').getBoundingClientRect().y, p: document.querySelector('.synth-projection').getBoundingClientRect().y})")
                page.evaluate("() => { document.querySelector('.synth-center').scrollTop = 0; }")
                page.wait_for_timeout(80)
                assert before["s"] - after["s"] > 50 and before["p"] - after["p"] > 50 and abs((before["s"] - after["s"]) - (before["p"] - after["p"])) < 2, \
                    f"02 and 03 did not move together at {width}x{height}: {before} -> {after}"
                page.evaluate("() => { const c = document.querySelector('.synth-center'); c.scrollTop = c.scrollHeight; }")
                page.wait_for_timeout(80)
                solve_after = page.evaluate("() => { const r = document.getElementById('synth-solve').getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; }")
                assert solve_after["y"] >= 0 and solve_after["y"] + solve_after["h"] <= height, \
                    f"projection controls are unreachable through the shared scroll at {width}x{height}: {solve_after}"
                hit = page.evaluate("() => { const r = document.getElementById('synth-solve').getBoundingClientRect(); const e = document.elementFromPoint(r.x+r.width/2, r.y+r.height/2); return {id:e && e.id, tag:e && e.tagName}; }")
                assert hit["id"] == "synth-solve", f"projection button is covered at {width}x{height}: {hit['tag']}#{hit['id']}"
                page.evaluate("() => { document.querySelector('.synth-center').scrollTop = 0; }")
                page.wait_for_timeout(80)
                assert layout["v22"] and layout["kernel"] and layout["v22"]["y"] > layout["kernel"]["y"], \
                    f"V22 is not below the kernel at {width}x{height}"
                assert layout["order"] == sorted(layout["order"]) and all(v >= 0 for v in layout["order"]), \
                    f"main flow order is broken at {width}x{height}: {layout['order']}"
                assert layout["dpos"] in ("static", "relative"), f"diagnostics became an overlay: {layout['dpos']}"
                if layout["drect"] and layout["drect"]["w"] and layout["drect"]["h"]:
                    a, b = layout["drect"], layout["solve"]
                    overlap = not (a["x"] + a["w"] <= b["x"] or b["x"] + b["w"] <= a["x"] or a["y"] + a["h"] <= b["y"] or b["y"] + b["h"] <= a["y"])
                    assert not overlap, f"diagnostics overlap projection at {width}x{height}"
            check_layout(1920, 1080)
            check_layout(1366, 768)
            page.set_viewport_size({"width": 1500, "height": 1000})
            page.evaluate("() => window.scrollTo(0, 0)")

            # --- v22: the main product path, not a side CLI. The user selects an
            # archetype + member node, clicks Synthesize, and reads unit provenance
            # and the Deriver identity in the page.
            assert page.evaluate("() => !!U3VE.V22 && !!U3VE.V22UI && !!U3VE.V22Data"), \
                "v22 archetype synthesis is not wired into synthesis.html"
            page.select_option("#v22-archetype", "A60")
            page.select_option("#v22-node", "G45G_FR_solar")
            page.click("#v22-run")
            page.wait_for_timeout(300)
            v22_status = page.text_content("#v22-status") or ""
            assert "ok" in v22_status and "13 series" in v22_status, f"v22 status did not report the synthesis: {v22_status!r}"
            v22_report = page.inner_text("#v22-report")
            assert "Unit provenance" in v22_report and "МВт" in v22_report, \
                f"unit provenance missing from the page: {v22_report[:200]}"
            assert "Deriver identity" in v22_report and "certified" in v22_report, \
                f"Deriver identity missing from the page: {v22_report[:200]}"
            assert page.evaluate("() => U3VE.V22UI.state.last && U3VE.V22UI.state.last.series.length") == 13, \
                "v22 page result lost its series"
            assert page.locator("#v22-series tbody tr").count() == 13, "v22 series table did not render"

            page.click("#v22-load")
            page.wait_for_timeout(700)
            assert page.evaluate("() => U3VE.SynthUI.state.bank && /^v22-/.test(U3VE.SynthUI.state.bank.id)"), \
                "Load into Fragment Bank did not replace the working bank"
            assert page.evaluate("() => U3VE.SynthUI.state.bank.equations.length") == 13, \
                "the V22 bank must carry one CV equation per series"
            assert "cv_" in page.input_value("#synth-text"), "the fragment bank textarea did not receive the V22 equations"
            assert page.evaluate("() => !!document.getElementById('v22-stand') && !document.getElementById('v22-stand').disabled"), \
                "Open in main stand must be available after synthesis"

            page.select_option("#synth-preset", "algebra")
            page.wait_for_timeout(700)
            assert "solved" in page.text_content("#synth-quality"), "linear system was not solved"
            assert page.evaluate("() => U3VE.SynthesisPresets.algebraBank().equations.length") == 3, "algebra preset changed"

            page.select_option("#synth-preset", "five")
            page.wait_for_timeout(700)
            assert "10 pairs" in page.text_content("#synth-projection-count"), "five-variable projection matrix is incomplete"
            page.select_option("#synth-view", "parallel")
            page.wait_for_timeout(250)
            assert "<polyline" in page.inner_html("#synth-chart"), "parallel chart did not render"

            page.fill("#synth-text", "u in [-2, 2]\nv in [-2, 2]\nw = u*v\nz = w + 1")
            page.click("#synth-parse")
            page.wait_for_timeout(700)
            assert "2 equations" in page.text_content("#synth-status"), "fragment parse did not produce equations"
            assert page.text_content("#synth-quality") == "solved", "parsed bank was not solved"

            # --- v14: LaTeX is an input channel, and the diagnosis must be actionable
            page.fill("#synth-text",
                      "x = \\frac{3}{2} + 1\ny = 2\nz = x + y\n"
                      "M=\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}")
            page.click("#synth-parse")
            page.wait_for_timeout(800)
            # y = 2 is a given value, so the bank holds two equations over x and z
            assert page.evaluate("() => U3VE.SynthUI.state.bank.equations.length") == 2, \
                "LaTeX fragments did not reach the bank"
            assert page.evaluate("() => U3VE.SynthUI.state.bank.equations.some(e => /tex/.test(e.source) || e.tex)"), \
                "bank rows must keep their LaTeX provenance"
            assert page.evaluate("() => U3VE.SynthUI.state.bank.meta.ingest.tex_items") == 2, \
                "LaTeX audit did not survive normalize"
            assert page.evaluate("() => U3VE.SynthUI.state.bank.meta.ingest.coverage") == 50.0, \
                "LaTeX coverage was not measured on the pasted block"
            report = page.inner_text("#synth-system-report")
            assert "determined" in report.lower(), f"structural verdict missing from the report: {report[:160]}"
            diag = page.inner_text("#synth-diagnostics")
            assert "matrix" in diag.lower(), f"display-only LaTeX must be announced, not hidden: {diag[:120]}"
            assert page.evaluate("() => U3VE.SynthUI.state.diagnosis.actions.every(a => !!a.fix)"), \
                "every diagnosis action must carry a fix"
            assert page.text_content("#synth-quality") == "solved", "LaTeX bank was not solved"

            # --- v14: Atlas payload -> bank -> number, through the page, with no network call
            fixture = json.loads((ROOT / "data" / "fixtures" / "fr-payload-subset.json").read_text(encoding="utf-8"))
            assert page.evaluate("() => !!U3VE.AtlasSynth && !!U3VE.SynthUI.fromAtlas && !!U3VE.Bindings"), \
                "atlas/binding modules are not wired into synthesis.html"
            atlas = page.evaluate("""(payload) => {
                const prev = U3VE.SynthUI.state.bank;   // restore the parsed bank afterwards
                const bank = U3VE.SynthUI.fromAtlas(payload, null, {});
                const rep = U3VE.SynthDiagnose.report(bank);
                // a node bank must carry its series and evaluate an indexed formula
                const nodeId = bank.meta.atlas.node || (payload.nodes[0] && payload.nodes[0].i);
                const nb = U3VE.AtlasSynth.bankForNode(payload, nodeId, {});
                const cat = U3VE.Bindings.catalog(nb.datasets);
                const eqn = nb.equations.filter(e => /sum\\(/.test(e.rhs))[0];
                let sample = null;
                if (eqn) {
                    const r = U3VE.Bindings.resolveBounds(eqn.rhs, cat);
                    const bound = U3VE.Bindings.bind(r.expr, cat);
                    sample = { expr: r.expr, bound: bound.bindings.length };
                }
                const out = { eq: bank.equations.length, ds: bank.datasets.length,
                         verdict: rep.layers.structure.verdict,
                         ident: rep.layers.identifiability.verdict || null,
                         actions: rep.actions.length, nbDs: nb.datasets.length, sample: sample };
                U3VE.SynthUI.loadBank(prev);
                return out;
            }""", fixture)
            assert atlas["eq"] > 0, f"atlas bank has no equations: {atlas}"
            assert atlas["ds"] > 0, "atlas bank must ship its series with it"
            assert atlas["verdict"] in ("determined", "underdetermined", "overdetermined"), atlas
            assert atlas["nbDs"] > 0, "node bank lost its data on the way through the page"
            if atlas["sample"] is not None:
                assert atlas["sample"]["bound"] > 0, f"indexed formula did not bind on the page: {atlas['sample']}"

            assert not errors, f"LaTeX/Atlas stages raised page errors: {errors}"

            # the TeX line defines x, the text parser also offered x as a sweep axis:
            # the conflict must be announced rather than silently re-roled
            conflict = page.evaluate("""() => {
                const b = U3VE.SynthUI.state.bank;
                return (b.diagnostics || []).filter(d => d.code === "symbol.axis-defined")
                    .map(d => ({ s: d.message, fix: !!d.fix }));
            }""")
            assert conflict, "axis/defined conflict must be reported for a LaTeX-defined axis"
            assert conflict[0]["fix"], "a conflict must carry the action that resolves it"

            # --- v16: the kernel panel and the atlas-as-one-system panel must work in the browser
            assert page.evaluate("() => !!U3VE.SynthKernel && !!U3VE.SynthKernelUI && !!U3VE.AtlasSystem && !!U3VE.AtlasSystemUI"), \
                "kernel/atlas-system modules are not wired into synthesis.html"
            assert page.evaluate("() => !!U3VE.AtlasPayload && U3VE.AtlasPayload.size() >= 60"), \
                "the FR payload module is missing from the page, so the atlas panel can only show an empty state"
            page.evaluate("() => U3VE.SynthUI.loadBank(U3VE.SynthUI.state.bank)")
            page.click("#kernel-run")
            page.wait_for_timeout(600)
            kstatus = page.text_content("#kernel-status") or ""
            assert kstatus.strip() not in ("", "—"), f"kernel panel produced no status: {kstatus!r}"
            krep = page.evaluate("() => U3VE.SynthKernelUI.last && U3VE.SynthKernelUI.last.layers")
            assert krep and krep.get("structure"), f"kernel layers missing: {krep and list(krep)}"
            assert page.inner_text("#kernel-report"), "kernel report is empty"

            page.click("#asys-run")
            page.wait_for_timeout(2500)
            ast = page.text_content("#asys-status") or ""
            assert "system" in ast.lower(), f"atlas-system status not filled: {ast!r}"
            arep = page.evaluate("() => U3VE.AtlasSystemUI.last")
            assert arep and not arep.get("error"), f"atlas-system failed on the page: {arep and arep.get('error')}"
            counts = arep["components"]["counts"]
            assert counts["components"] >= 1, arep["components"]["headline"]
            # the point of the panel: merging names creates coupling the atlas never declared,
               # and the page must show the un-merged count next to the merged one
            assert arep["sensitivity"]["scope_node_components"] > counts["components"], arep["sensitivity"]
            assert arep["collect"]["nodes_with_relations"] >= 40, arep["collect"]
            # the decision layer must be visible: an optimisation statement is not an equation, and the
            # panel has to show it as its own object rather than as a row of the component table
            pr = arep["problems"]["counts"]
            assert pr["problems"] >= 1 and pr["records"] >= pr["problems"], arep["problems"]
            assert pr["records"] + pr["equation_records"] == counts["relations"], \
                f"every record is either an equation candidate or part of a problem: {pr}"
            assert counts["relations_problems"] == pr["records"], (counts, pr)
            body = page.inner_text("#asys-report")
            for needle in ("relations", "symbols", "systems", "unparsable", "decision problem"):
                assert needle in body.lower(), f"atlas-system report lacks {needle}: {body[:160]}"

            # the binding gap must be on screen, not only in the log: a stated problem whose
            # coefficients have no source is not yet a model, and the panel has to admit it
            dat = arep["data"]["counts"]
            assert dat["problem_parameters"] >= 1, arep["data"]
            assert dat["parameters_reachable"] <= dat["problem_parameters"], arep["data"]
            assert arep["data"]["verdict"] in ("open-loop", "partial", "twin", "n/a"), arep["data"]["verdict"]
            for needle in ("binding gap", "parameters to bind", "to solve it"):
                assert needle in body.lower(), f"panel lacks the binding-gap view {needle}: {body[:200]}"
            if arep["data"]["verdict"] != "twin":
                assert "series" in body.lower() or "parameter" in body.lower(), \
                    "an unbound atlas must say what is missing"

            # the lift column: the distance from each stated problem to a number must be on screen.
            # Every verdict is either "solved" or a NAMED gap — the panel's whole contract is that it
            # never renders a silent failure, and never renders an invented answer either.
            assert "reach a number" in body.lower(), f"lift chip missing from panel: {body[:200]}"
            assert "what stands in the way" in body.lower(), "lift table header missing"
            lifted = page.evaluate("""() => {
                const U = window.U3VE, rep = U.AtlasSystemUI.last;
                if (!U.ProblemLift) return { error: 'ProblemLift not loaded on the page' };
                return (rep.problems.top || []).map((p) => {
                    const s = U.ProblemLift.lift(p, { records: p.records_of || [] });
                    const r = U.ProblemLift.run(U.ProblemLift.bind(s, {}), {});
                    return { id: p.id, source: s.provenance.source, ok: !!r.ok,
                             gap: r.gap ? r.gap.gap : null };
                });
            }""")
            assert not isinstance(lifted, dict), f"lift on the page threw: {lifted}"
            assert len(lifted) >= 1, "no problem reached the lift stage in the browser"
            for row in lifted:
                assert row["source"] == "statement", f"{row['id']} read the lossy bank channel in the browser"
                assert row["ok"] or row["gap"], f"{row['id']} failed without naming a gap"
            # an unbound corpus must solve NOTHING here — a green 'solved' in the browser without data
            # would mean the layer fabricated values that the node gate proved it refuses
            assert not any(r["ok"] for r in lifted), f"browser solved with no bindings: {lifted}"

            # the confirmation loop must be real in the browser: a candidate is offered, a click records
            # a judgement, and the NEXT analysis treats it as declared evidence. Without this the panel
            # would render an honest open-loop verdict with no way out, which is a dead end, not a tool.
            assert "parameter" in body.lower() and "candidates" in body.lower(), \
                "panel does not show the candidate table: " + body[:200]
            btn = page.query_selector(".asys-confirm")
            assert btn, "no confirm control rendered — a candidate nobody can accept is decoration"
            before = arep["data"]["counts"]["parameters_reachable"]
            btn.click()
            page.wait_for_timeout(2500)
            after = page.evaluate("() => window.U3VE.AtlasSystemUI.last.data.counts.parameters_reachable")
            assert after == before + 1, f"confirming changed nothing: {before} -> {after}"
            persisted = page.evaluate(
                "() => Object.keys(localStorage).filter((k) => k.indexOf('u3ve.bindings.') === 0)"
                ".map((k) => [k, JSON.parse(localStorage.getItem(k))])")
            # Payload-scoped judgements are stored as {schema, payload, ledger}: the envelope is what
            # stops panel 05 (per node) and the Atlas panel (per payload) from reading each other's
            # records as a symbol map. Unwrap before counting, or the shape is asserted, not the fact.
            assert persisted, "the judgement was not persisted"
            entry = [v for _k, v in persisted if isinstance(v, dict) and "ledger" in v]
            assert entry, f"persisted record lost its envelope: {persisted}"
            ledger = entry[0]["ledger"]
            assert isinstance(ledger, dict) and len(ledger) == 1, \
                f"exactly one confirmed judgement expected: {entry[0]}"
            assert entry[0].get("payload"), "the payload key must name the payload it was made against"
            body2 = page.inner_text("#asys-report")
            assert "declared by you" in body2.lower(), "panel does not show the ledger"
            assert page.query_selector("#asys-clear-ledger"), "ledger cannot be cleared"
            # clearing must restore the honest state — proof that the ledger is an input, not a patch
            page.click("#asys-clear-ledger")
            page.wait_for_timeout(2500)
            back = page.evaluate("() => window.U3VE.AtlasSystemUI.last.data.counts.parameters_reachable")
            assert back == before, f"clearing the ledger did not restore the gap: {before} -> {back}"

            # subtree scope uses the node selector, not the whole corpus
            sub = page.evaluate("""() => {
                const pl = U3VE.AtlasPayload.get();
                const kids = (id) => pl.nodes.filter(x => x.p === id);
                const mid = pl.nodes.filter(n => n.d >= 2 && kids(n.i).length).map(n => n.i)[0];
                return U3VE.AtlasSystemUI.run({ subtree: true, root: mid });
            }""")
            assert sub and not sub.get("error"), "subtree scope failed"
            assert 1 < sub["collect"]["nodes_total"] < arep["collect"]["nodes_total"], \
                f"subtree ignored the selection: {sub['collect']}"
            assert sub["collect"]["nodes_total"] <= 1 + sub["collect"]["nodes_with_relations"] + sub["collect"]["nodes_skipped"], \
                "subtree count must account for every node it took"

            assert not errors, f"kernel/atlas-system stages raised page errors: {errors}"

            # --- S6: the binding confirmation loop, driven the way a user drives it.
            # What only a browser can prove: the panel renders the kernel's verdicts as controls, a
            # real click moves the ledger AND the studio's own diagnosis, the decision survives a
            # reload, and removing it removes the binding. Runs on the embedded offline payload.
            assert page.evaluate("() => !!U3VE.BindingUI && !!U3VE.BindingLedger"), \
                "the binding module is not wired into synthesis.html"
            assert page.evaluate("() => !!document.getElementById('binding-panel')"), \
                "the binding panel is missing from the page"
            assert page.evaluate("() => !!U3VE.AtlasPayloadFR"), \
                "the offline FR payload is not embedded in the page"

            # pick the showcase node through the real control. This must also move the node into the
            # studio: a binding loop on a bank nobody looks at is theatre.
            page.select_option("#binding-node", "N2G03")
            page.wait_for_timeout(1600)
            rendered = page.evaluate("""() => {
                const bank = U3VE.SynthUI.state.bank;
                const atlas = bank.meta.atlas;
                const st = U3VE.BindingLedger.stats(bank, U3VE.SynthUI.state.diagnosis);
                return {
                    node: atlas.node, asks: atlas.bindings.length, bound: atlas.bound.slice(),
                    asked: atlas.bindings.map(function (b) { return b.symbol; }),
                    open: atlas.needs_confirmation.length, ledger: atlas.ledger_size,
                    unknowns: st.unknowns, rank: st.rank, params: st.parameters, rows: st.rows,
                    cards: document.querySelectorAll('#binding-body .bind-card').length,
                    groups: [...document.querySelectorAll('#binding-body [data-bind-group]')]
                        .map(g => g.getAttribute('data-bind-group') + ':' + g.querySelectorAll('.bind-card').length),
                    accept: document.querySelectorAll('#binding-body [data-confirm]').length,
                    reasons: [...document.querySelectorAll('#binding-body .bind-reason')].map(s => s.textContent).slice(0, 3)
                };
            }""")
            assert rendered["node"] == "N2G03", f"the studio did not follow the node picker: {rendered}"
            # The invariant is not the number, it is the DIRECTION: loading the problem compiler must
            # never shrink the loop that asks data for a symbol. Measured before the bridge, France N2G03
            # went 14 askable symbols -> 2, because nodeRecords moves a decision statement out of
            # bank.equations and bindingDecisions read only bank.equations — an LP that compiles and then
            # cannot be fed. LEGACY_ASKS is what the pre-compiler scan offered; the bridge makes the
            # askable set a superset of it (plus names the spec names, e.g. SOC_i, p_it).
            LEGACY_ASKS = {"C_i", "P_g", "V_i", "c_g", "d_t", "g_t", "imb_t",
                           "p_i", "p_t", "q_t", "u_t", "x_t", "xi_t", "y_t"}
            lost = sorted(LEGACY_ASKS - set(rendered["asked"]))
            assert not lost, f"the compiler must not remove a name from the binding loop: {lost} {rendered}"
            assert rendered["bound"] == [] and rendered["ledger"] == 0, \
                f"an empty ledger must bind nothing: {rendered}"
            assert rendered["cards"] == rendered["asks"], \
                f"panel cards do not mirror the kernel verdicts: {rendered}"
            assert rendered["groups"] == [f"confirm:{rendered['asks']}"], \
                f"unexpected grouping: {rendered['groups']}"
            assert rendered["accept"] >= 1, "no confirmation control was rendered"
            # Baseline of the pre-compiler scan: France N2G03 offered 30 unknowns, rank 5, 28 params.
            # The compiler may only ADD structure — a row it took becomes an LP constraint, a row it
            # refused is still projected as a legacy mention (two-projection model, 2026-12-15) — so the
            # invariant is a floor, not a pinned number: measured on the bridge, the node reached
            # 36 unknowns / rank 14 because the abs split produced genuinely independent rows.
            # Directed, and only where direction is meaningful:
            #   unknowns — names the system speaks of. Losing one means Identification went blind, which is
            #              precisely the defect this bridge exists to remove (measured: 30 -> 10).
            #   rank     — independent rows. A taken LP row is a genuine constraint, so this may only grow.
            # params is NOT asserted: it counts distinct parameters, and the compiler legitimately folds two
            # author spellings of one quantity (`p_i`, `p_it`) into one canonical name. Measured 28 -> 27
            # with unknowns held at 30 — fewer labels, same quantities. Demanding a floor there would forbid
            # normalization, which is the compiler's job.
            assert rendered["unknowns"] >= 30, \
                f"the compiler made Identification blind: {rendered['unknowns']} < legacy 30: {rendered}"
            assert rendered["rank"] >= 5, \
                f"a taken LP row is a constraint of the system, rank may not shrink: {rendered}"
            assert rendered["reasons"], f"candidate evidence is not worded for a human: {rendered['reasons']}"

            # the click
            page.click("#binding-body [data-confirm]")
            page.wait_for_timeout(1600)
            after = page.evaluate("""() => {
                const bank = U3VE.SynthUI.state.bank;
                const atlas = bank.meta.atlas;
                const st = U3VE.BindingLedger.stats(bank, U3VE.SynthUI.state.diagnosis);
                const raw = localStorage.getItem('u3ve.bindings.N2G03');
                return {
                    bound: atlas.bound.slice(), ledger: atlas.ledger_size,
                    asks: atlas.bindings.length, open: atlas.needs_confirmation.length,
                    unknowns: st.unknowns, rank: st.rank, params: st.parameters, rows: st.rows,
                    /* SynthesisBank.normalize rebuilds rows and keeps symbol/base/index/unit but not
                       the panel-only .confirmed flag, so the studio side is asserted through the
                       declared symbol — that is what the solver and the binder actually read. */
                    stamped: bank.datasets.filter(d => d.symbol).map(d => d.symbol + '=' + d.id),
                    stored: raw ? JSON.parse(raw).ledger : null,
                    delta: (document.getElementById('binding-delta') || {}).innerText || null,
                    boundCards: document.querySelectorAll('#binding-body [data-bind-group="bound"] .bind-card').length,
                    unlink: document.querySelectorAll('#binding-body [data-unbind]').length
                };
            }""")
            assert after["ledger"] == 1 and after["bound"] == ["C_i"], \
                f"the first Accept was expected to bind C_i: {after}"
            assert after["asks"] == rendered["asks"] and after["open"] == rendered["asks"] - 1, \
                f"confirming must close one question, not change the question set: {after}"
            # relative, not absolute: the pinned baseline is asserted once above; re-pinning the same
            # number here doubles the maintenance without adding information, and this assertion was
            # written to prove that a confirmation REMOVES an unknown, which no baseline value states.
            assert after["unknowns"] == rendered["unknowns"] - 1, \
                f"unknowns must fall by one: {rendered['unknowns']} -> {after['unknowns']}"
            assert after["stamped"] == ["C_i=rte-fr-consolidated-power-consumption"], \
                f"the studio bank did not receive the declared series: {after}"
            assert after["stored"] == {"C_i": "rte-fr-consolidated-power-consumption"}, \
                f"the decision was not stored per node: {after['stored']}"
            assert after["boundCards"] == 1 and after["unlink"] == 1, \
                f"the linked group did not appear with an un-link control: {after}"
            assert f"{rendered['unknowns']} → {after['unknowns']}" in (after["delta"] or ""), \
                f"the value of the action is not shown: {after['delta']!r}"

            # reload: the loop resumes where it was left — node and ledger both restored
            page.reload(wait_until="networkidle")
            page.wait_for_selector("#binding-body", timeout=15000)
            page.wait_for_timeout(1800)
            restored = page.evaluate("""() => {
                const bank = U3VE.SynthUI.state.bank;
                const atlas = (bank.meta && bank.meta.atlas) || {};
                return {node: U3VE.BindingUI.state.node, ledger: U3VE.BindingUI.state.ledger,
                        bound: (atlas.bound || []).slice(), studio: atlas.node || null};
            }""")
            assert restored["node"] == "N2G03", f"the panel lost its node across a reload: {restored}"
            assert restored["ledger"] == {"C_i": "rte-fr-consolidated-power-consumption"}, \
                f"the ledger did not survive the reload: {restored}"
            assert restored["bound"] == ["C_i"] and restored["studio"] == "N2G03", \
                f"the studio did not reopen on the remembered node with the remembered ledger: {restored}"

            # un-confirm: the question reopens, and storage follows the decision out
            page.click("#binding-body [data-bind-group='bound'] [data-unbind]")
            page.wait_for_timeout(1500)
            undone = page.evaluate("""() => ({
                bound: U3VE.SynthUI.state.bank.meta.atlas.bound.slice(),
                open: U3VE.SynthUI.state.bank.meta.atlas.needs_confirmation.length,
                unknowns: U3VE.BindingLedger.stats(U3VE.SynthUI.state.bank, U3VE.SynthUI.state.diagnosis).unknowns,
                stored: JSON.parse(localStorage.getItem('u3ve.bindings.N2G03') || '{"ledger":{}}').ledger
            })""")
            assert undone["bound"] == [] and undone["open"] == rendered["asks"], \
                f"un-confirm left the binding in place: {undone}"
            # back to the baseline, whatever the engine currently measures — the claim under test is
            # reversibility of a confirmation, and a hardcoded baseline would break on every solver gain
            assert undone["unknowns"] == rendered["unknowns"], f"un-confirm must return the unknown: {undone}"
            assert undone["stored"] == {}, f"un-confirm left a stale ledger in storage: {undone}"

            # import refuses junk, with a stated reason, inside the page
            refusals = page.evaluate("""() => {
                const cases = {
                    junk: U3VE.BindingLedger.parse('nope{'),
                    tooMany: U3VE.BindingLedger.parse(JSON.stringify(Object.fromEntries(
                        Array.from({length: 201}, (_, i) => ['s' + i, 'rte-fr-physical-flows'])))),
                    nonString: U3VE.BindingLedger.parse('{"d_t": 17}'),
                    array: U3VE.BindingLedger.parse('[1,2]'),
                    good: U3VE.BindingLedger.parse('{"C_i": "rte-fr-consolidated-power-consumption"}')
                };
                const out = {};
                Object.keys(cases).forEach(k => { out[k] = [cases[k].ok, (cases[k].errors || [])[0] || null]; });
                return out;
            }""")
            assert refusals["junk"] == [False, "json"], refusals
            assert refusals["tooMany"][0] is False and refusals["tooMany"][1].startswith("limit:"), refusals
            assert refusals["nonString"][0] is False and refusals["nonString"][1].startswith("keys:"), refusals
            assert refusals["array"][0] is False, refusals
            assert refusals["good"][0] is True, refusals

            # export → import round-trip through the shipped serializer
            roundtrip = page.evaluate("""() => {
                const ledger = {C_i: 'rte-fr-consolidated-power-consumption', p_t: 'rte-fr-physical-flows'};
                const back = U3VE.BindingLedger.parse(
                    U3VE.BindingLedger.serialize(ledger, {node: 'N2G03', payload: 'atlas-fr'}));
                const nb = U3VE.AtlasSynth.bankForNode(U3VE.AtlasPayloadFR, 'N2G03', {ledger: back.ledger});
                return {same: JSON.stringify(back.ledger) === JSON.stringify(ledger),
                        bound: nb.meta.atlas.bound.slice()};
            }""")
            assert roundtrip["same"], "export/import changed the ledger"
            assert sorted(roundtrip["bound"]) == ["C_i", "p_t"], roundtrip

            # locale: ?locale is the switch synthesis.html has (the page ships no dictionary)
            page.goto(f"{base}/synthesis.html?locale=ru&tabs=all", wait_until="networkidle")
            page.wait_for_selector("#binding-body", timeout=15000)
            page.wait_for_timeout(1600)
            assert "ПРИВЯЗКА" in page.inner_text("#binding-eyebrow"), \
                f"the panel did not render in ru: {page.inner_text('#binding-eyebrow')!r}"
            assert "ряд" in page.inner_text("#binding-body").lower(), \
                "candidate evidence stayed untranslated after a locale switch"

            # back to a clean page for the hand-off stages below
            page.goto(f"{base}/synthesis.html?tabs=all", wait_until="networkidle")
            page.wait_for_selector("#synth-status", timeout=15000)
            page.wait_for_timeout(900)


            # hand-off to the main stand runs on an axis-bearing bank (a surface needs axes)
            page.fill("#synth-text", "u in [-2, 2]\nv in [-2, 2]\nw = u*v\nz = w + 1")
            page.click("#synth-parse")
            page.wait_for_timeout(700)
            page.click("#synth-open")
            page.wait_for_timeout(1800)
            assert "/index.html" in page.url, "Open in main stand did not navigate"
            page.wait_for_selector("#model-title", timeout=15000)
            assert page.evaluate("() => U3VE.App.state.analysis.family") == "synthesis", "main stand did not load synthesis family"
            assert page.evaluate("() => U3VE.App.state.result.scene.meshes.length") >= 1, "main stand did not render the synthesized scene"
            # TZ v21 §2.2: every output of the model reaches the BASIS 3D Z selector,
            # not only the output that was selected in 03 · PROJECTION at export time.
            z_options = page.eval_on_selector_all("#basis-panel select[data-basis=z] option", "els => els.map(e => e.value)")
            assert "out:w" in z_options and "out:z" in z_options, f"BASIS 3D lost outputs: {z_options}"
            x_options = page.eval_on_selector_all("#basis-panel select[data-basis=x] option", "els => els.map(e => e.value)")
            assert "param:u" in x_options and "param:v" in x_options, f"BASIS 3D lost input axes: {x_options}"
            page.select_option("#basis-panel select[data-basis=z]", "out:w")
            page.wait_for_timeout(300)
            assert page.evaluate("() => U3VE.App.state.result.scene.axes.z") == "w", "BASIS 3D did not switch to the second output"
            assert not errors, f"page errors: {errors}"
            browser.close()
    print("SYNTHESIS E2E PASSED: studio, projection matrix, fragment parse, LaTeX channel, diagnosis, Atlas wiring, kernel + atlas-system panels and main-stand handoff")
    return 0


if __name__ == "__main__":
    sys.exit(run())
