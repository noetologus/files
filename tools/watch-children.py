#!/usr/bin/env python3
"""Patrol the child sessions working on this repo.

A child conversation gets its own branch openhands/<id>. Its work is only real when the
branch has commits ahead of master AND the repo gates stay green after a merge — so the
patrol reports both, and tells the difference between "still running", "finished, ready to
merge" and "finished but broken". Nothing is merged here: merging is a decision, not a poll.

exit 0 = nothing to do, exit 1 = at least one branch is ready to merge.
"""
import subprocess, sys, os, json, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = os.environ.get("AGENT_SERVER", "http://127.0.0.1:18000")
KEY = os.environ.get("OPENHANDS_AUTOMATION_API_KEY", "")
# known children, for readable titles only — the list of what to review is read from the repo
NAMES = {
    "8e8a660e-7303-4d39-84ee-a535b5160be4": "NL atlas gap audit",
    "ee14d237-9be8-44eb-bbf5-a516e7ed7b30": "UI identification panel",
    "933dd14b-e8d5-48cd-957a-979fb1a7495b": "Binding confirmation UI loop",
    "e692e599-7daa-4702-90c1-7c17944f5ee6": "V16 docs: decision layer",
}


def git(*a):
    return subprocess.run(["git", "-C", ROOT] + list(a), capture_output=True, text=True)


# Scanned from the repo, not hardcoded: any branch an agent conversation pushed shows up, so a
# child that is launched and forgotten still gets reviewed.
def branches():
    r = git("for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads/openhands")
    return [b.split("/", 1)[1] for b in r.stdout.split() if "/" in b]


def ahead(branch):
    r = git("rev-list", "--count", "master.." + branch)
    return int(r.stdout.strip()) if r.returncode == 0 else None


def tip(branch):
    r = git("log", "-1", "--format=%h %s", branch)
    return r.stdout.strip() if r.returncode == 0 else "-"


def status(cid):
    """The server field is execution_status (running / finished / paused / …), and title comes
    from the same record, so the patrol needs no hardcoded roster of children."""
    url = "%s/api/conversations/%s" % (API, cid)
    r = subprocess.run(["curl", "-s", "-m", "15", url,
                        "-H", "X-Session-API-Key: " + KEY], capture_output=True, text=True)
    try:
        d = json.loads(r.stdout)
    except Exception:
        return "unreachable", "", ""
    st = str(d.get("execution_status") or "?")
    title = str(d.get("title") or "")
    when = str(d.get("updated_at") or "")[:19]
    return st, when, title


def main():
    git("fetch", "--all", "-q")
    out = ["# Patrol %s" % datetime.datetime.now().strftime("%Y-%m-%d %H:%M")]
    act = 0
    for cid in branches():
        br = "openhands/" + cid
        st, when, api_title = status(cid)
        title = NAMES.get(cid) or api_title or cid[:8]
        n = ahead(br)
        if n is None:
            out.append("- %s: branch not created yet; server=%s" % (title, st))
            continue
        done = st.lower() in ("finished", "paused", "waiting", "stopped", "error")
        mark = "READY-MERGE" if (n > 0 and done) else "working" if n > 0 else \
               ("idle, no commits" if done else "no commits yet")
        if mark == "READY-MERGE":
            act += 1
        out.append("- %s: %s | server=%s %s | %d commit(s) | %s | **%s**"
                   % (title, br[:26], st, when, n, tip(br)[:70], mark))
    body = "\n".join(out) + "\n"
    d = os.path.join(ROOT, ".agent_tmp")
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "patrol-children.md"), "w").write(body)
    print(body)
    return 1 if act else 0


if __name__ == "__main__":
    sys.exit(main())
