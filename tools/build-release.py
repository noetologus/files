#!/usr/bin/env python3
"""Build the full-tree release zip with portable, readable permissions.

The v29.7 full archive was zipped from a sandbox extraction where every file
was mode 0600, so a recipient could not read the tree without chmod -R. The
delivery archive from tools/package.py already writes 0644; this builder does
the same for the "full" archive, from the git index, with a fixed timestamp.

Usage:
    python3 tools/build-release.py --out releases/u3ve-v30.0-full.zip
    python3 tools/build-release.py --check releases/u3ve-v30.0-full.zip
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAMP = (1980, 1, 1, 0, 0, 0)
def release_version() -> str:
    data = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))
    parts = str(data.get("version", "0.0.0")).split(".")
    return f"{parts[0]}.{parts[1] if len(parts) > 1 else '0'}"

PREFIX = f"u3ve-v{release_version()}"
MODE = 0o644
# The base deploy tree intentionally omits the Solver Plus artifact and two
# generated adapters. The full release is the complete tree, so include them
# when they exist instead of silently shipping a smaller archive than v29.7.
EXTRA_RELEASE_FILES = (
    "dist/u3ve-solver-plus-standalone.html",
    "dist/assets/version.js",
    "dist/assets/adapters/clipboard.js",
)
# Each release ships its own deploy zip and checksum manifests inside the full
# archive. v30.3 committed them; v30.4 lost that, so a stale dist-v29.7.zip and
# v29 sums travelled instead. They are generated here, never committed.
DELIVERY_RE = re.compile(r"^(dist-v[\d.]+\.zip|SHA256SUMS-v[\d.]+(-files)?\.txt)$")
SUM_LINE = re.compile(r"^([0-9a-f]{64})\s+(\d+)\s{2}(.+)$")


def delivery_names() -> tuple[str, str, str]:
    short = release_version()
    return (f"dist-v{short}.zip", f"SHA256SUMS-v{short}.txt", f"SHA256SUMS-v{short}-files.txt")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def write_sums(files: list[str]) -> tuple[str, str]:
    """Write the per-file and per-artifact manifests; return their names."""
    _, artifact_sums, file_sums = delivery_names()
    lines = [f"{sha256_file(ROOT / rel)}  {(ROOT / rel).stat().st_size:>10}  {rel}" for rel in files]
    (ROOT / file_sums).write_text("\n".join(lines) + "\n", encoding="utf-8")
    dist_zip = delivery_names()[0]
    # The archive being built must never list itself: its own bytes change the
    # hash. Both the release name and the --dev name are the same archive.
    self_names = {f"{PREFIX}-full.zip", f"{PREFIX}-full-dev.zip"}
    artifacts = [p for p in sorted(ROOT.glob("u3ve-*.zip")) if p.name not in self_names]
    if (ROOT / dist_zip).is_file():
        artifacts.append(ROOT / dist_zip)
    body = [f"# U3VE v{json.loads((ROOT / 'version.json').read_text(encoding='utf-8'))['version']} — published artifacts",
            "# sha256  size_bytes  name"]
    body += [f"{sha256_file(p)}  {p.stat().st_size:>10}  {p.name}" for p in artifacts]
    (ROOT / artifact_sums).write_text("\n".join(body) + "\n", encoding="utf-8")
    return artifact_sums, file_sums


def tracked() -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    # Per-release delivery artifacts are generated; anything tracked with that
    # name is a leftover from an older release and must not ship.
    files = {p for p in out.decode("utf-8").split("\0") if p and not DELIVERY_RE.match(p)}
    files.update(rel for rel in EXTRA_RELEASE_FILES if (ROOT / rel).is_file())
    # The deploy tree is generated, so git does not track it — but it is the
    # deliverable: an archive without dist/ is a pile of source, not a stand.
    if (ROOT / "dist").is_dir():
        files.update(p.relative_to(ROOT).as_posix() for p in (ROOT / "dist").rglob("*") if p.is_file())
    return sorted(files)


def require_release_proof() -> int:
    """RELEASE-NO-PROOF · an archive without a green proof is the v32.2 defect.

    v32.2 shipped with `pre-release` red because the builder never asked. The
    proof binds the gate verdicts to this commit and this dist tree, so a tree
    that fails a gate, or a dist that was not rebuilt, cannot produce a release.
    `--dev` exists for local packaging experiments and refuses the release name.
    """
    proof_file = ROOT / "artifacts" / "release-proof.json"
    if not proof_file.is_file():
        print("[RELEASE-NO-PROOF] artifacts/release-proof.json is missing · run node tools/release-gate.js")
        return 2
    try:
        proof = json.loads(proof_file.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"[RELEASE-NO-PROOF] unreadable proof: {exc}")
        return 2
    if proof.get("allGreen") is not True:
        failed = ", ".join(proof.get("failed") or ["unknown"])
        print(f"[RELEASE-RED-GATE] proof is red: {failed}")
        return 2
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    if proof.get("commit") != head:
        print(f"[RELEASE-NO-PROOF] proof is for {str(proof.get('commit'))[:12]}, HEAD is {head[:12]} · rerun the gate")
        return 2
    manifest = ROOT / "dist" / "deploy-manifest.json"
    if not manifest.is_file():
        print("[DIST-STALE] dist/deploy-manifest.json is missing · run python3 tools/deploy-site.py --dest dist --force")
        return 2
    dist_hash = hashlib.sha256(manifest.read_bytes()).hexdigest()
    if proof.get("distHash") != dist_hash:
        print("[DIST-STALE] dist changed after the proof was written · rerun the gate")
        return 2
    print(f"[PROOF] green · {proof.get('token', '')[:12]} · {head[:12]} · dist {dist_hash[:12]}")
    return 0

def build(out: Path) -> int:
    files = tracked()
    artifact_sums, file_sums = write_sums(files)
    delivery = [name for name in (delivery_names()[0], artifact_sums, file_sums) if (ROOT / name).is_file()]
    files = sorted(set(files) | set(delivery))
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in files:
            src = ROOT / rel
            if not src.is_file():
                print(f"[FAIL] tracked file is missing: {rel}")
                return 1
            info = zipfile.ZipInfo(f"{PREFIX}/{rel}", STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (MODE & 0xFFFF) << 16
            zf.writestr(info, src.read_bytes())
    print(f"RELEASE BUILT · {out} · {len(files)} files · {out.stat().st_size / 1024 / 1024:.2f} MiB · mode {MODE:04o}"
          f" · {', '.join(delivery) or 'no delivery files'}")
    return 0


def check(path: Path) -> int:
    if not path.is_file():
        print(f"[SKIP] release archive not present: {path}")
        return 0
    problems = []
    with zipfile.ZipFile(path) as zf:
        infos = zf.infolist()
        for info in infos:
            mode = (info.external_attr >> 16) & 0o777
            if info.is_dir():
                continue
            if mode & 0o444 != 0o444:
                problems.append(f"{info.filename}: mode {mode:04o} is not readable")
        _, artifact_sums, file_sums = delivery_names()
        name_set = {i.filename for i in infos}
        if f"{PREFIX}/{file_sums}" in name_set:
            for line in zf.read(f"{PREFIX}/{file_sums}").decode("utf-8").splitlines():
                match = SUM_LINE.match(line)
                if not match:
                    problems.append(f"{file_sums}: malformed line {line!r}")
                    continue
                digest, size, rel = match.group(1), match.group(2), match.group(3)
                member = f"{PREFIX}/{rel}"
                if member not in name_set:
                    problems.append(f"{rel}: listed in {file_sums} but absent from the archive")
                    continue
                data = zf.read(member)
                if hashlib.sha256(data).hexdigest() != digest or len(data) != int(size):
                    problems.append(f"{rel}: does not match {file_sums}")
        if f"{PREFIX}/{artifact_sums}" in name_set:
            rows = [l for l in zf.read(f"{PREFIX}/{artifact_sums}").decode("utf-8").splitlines() if not l.startswith("#")]
            for line in rows:
                match = SUM_LINE.match(line)
                if not match:
                    problems.append(f"{artifact_sums}: malformed line {line!r}")
                    continue
                digest, name = match.group(1), match.group(3)
                member = f"{PREFIX}/{name}"
                if member not in name_set:
                    continue
                if hashlib.sha256(zf.read(member)).hexdigest() != digest:
                    problems.append(f"{name}: does not match {artifact_sums}")
    if problems:
        for line in problems[:20]:
            print(f"[FAIL] {line}")
        print(f"RELEASE CHECK FAILED · {len(problems)} problem(s) in {path}")
        return 1
    print(f"RELEASE CHECK PASSED · {len(infos)} entries in {path} are world-readable and match their manifests")
    return 0


def main(argv: list[str]) -> int:
    global PREFIX
    ap = argparse.ArgumentParser(description=__doc__)
    # A milestone archive (v31-m1) is cut from the same tree as the numbered
    # release, so the prefix has to be overridable; version.json still carries
    # the product version and stays untouched.
    ap.add_argument("--label", default=PREFIX, help="archive prefix and inner folder name")
    ap.add_argument("--out", default=None)
    ap.add_argument("--check", nargs="?", const="")
    ap.add_argument("--dev", action="store_true",
                    help="package without a proof into a -dev name (never a release)")
    args = ap.parse_args(argv)
    PREFIX = args.label
    if args.out is None:
        args.out = str(ROOT / f"{PREFIX}-full.zip")
    if args.check == "":
        args.check = str(ROOT / f"{PREFIX}-full.zip")
    if args.check:
        return check(Path(args.check))
    if args.dev:
        print("[RELEASE-NO-PROOF] --dev build: this archive is not a release")
        return build(Path(args.out).with_name(Path(args.out).stem + "-dev.zip"))
    verdict = require_release_proof()
    if verdict:
        return verdict
    return build(Path(args.out))


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
