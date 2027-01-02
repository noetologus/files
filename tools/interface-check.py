#!/usr/bin/env python3
"""Cross-page HTML interface consistency.

The existing audit checks syntax, CSP, local refs and duplicate ids. This gate
adds the contracts that only matter when a human clicks: every in-page anchor,
aria reference, label target and datalist target must resolve, and the tag stack
must be balanced. It is deliberately dependency-free so it runs in the packaged
tree.
"""
from __future__ import annotations

import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORE_PAGES = ("index.html", "atlas.html", "synthesis.html", "nexus.html",
              "mathesis.html", "solver.html", "problem.html", "irmi.html", "universal-demo.html",
              "integration-demo.html", "data-demo.html")
OPTIONAL_PAGES = ("u3ve-standalone.html", "u3ve-synthesis-standalone.html",
                  "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
                  "u3ve-solver-standalone.html", "u3ve-solver-plus-standalone.html")
PAGES = CORE_PAGES + OPTIONAL_PAGES
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
        "meta", "param", "source", "track", "wbr"}
OPTIONAL_CLOSE = {"li", "p", "tr", "td", "th", "option", "thead", "tbody",
                  "tfoot", "dt", "dd"}
LABELABLE = {"input", "select", "textarea", "button", "meter", "output", "progress"}
STUDIO_PAGES = ("synthesis.html", "nexus.html", "mathesis.html", "solver.html")
BASE_STANDALONE = ("u3ve-standalone.html", "u3ve-synthesis-standalone.html",
                   "u3ve-mathesis-standalone.html", "u3ve-nexus-standalone.html",
                   "u3ve-solver-standalone.html")
PLUS_STANDALONE = "u3ve-solver-plus-standalone.html"
STANDALONE_PAGES = BASE_STANDALONE + (PLUS_STANDALONE,)


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, tuple[int, int]]] = []
        self.errors: list[str] = []
        self.ids: set[str] = set()
        self.id_tags: dict[str, str] = {}
        self.names: set[str] = set()
        self.refs: list[tuple[str, str, tuple[int, int]]] = []
        self.labels: list[tuple[str, tuple[int, int]]] = []
        self.lists: list[tuple[str, tuple[int, int]]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: (v or "") for k, v in attrs}
        pos = self.getpos()
        if tag in VOID:
            pass
        else:
            if self.stack and tag in OPTIONAL_CLOSE and self.stack[-1][0] == tag:
                self.stack.pop()
            self.stack.append((tag, pos))
        if a.get("id"):
            if a["id"] in self.ids:
                self.errors.append(f"duplicate id '{a['id']}' at {pos[0]}:{pos[1]}")
            self.ids.add(a["id"])
            self.id_tags[a["id"]] = tag
        if a.get("name"):
            self.names.add(a["name"])
        for key in ("href", "aria-controls", "aria-labelledby", "aria-describedby", "for", "list"):
            if a.get(key):
                self.refs.append((key, a[key], pos))
                if key == "for":
                    self.labels.append((a[key], pos))
                elif key == "list":
                    self.lists.append((a[key], pos))

    def handle_endtag(self, tag: str) -> None:
        if tag in VOID:
            return
        if not self.stack:
            self.errors.append(f"closing </{tag}> has no open element at {self.getpos()[0]}:{self.getpos()[1]}")
            return
        if self.stack[-1][0] == tag:
            self.stack.pop()
            return
        # Tolerate omitted optional closers, reject a genuinely crossed pair.
        if tag in OPTIONAL_CLOSE:
            for i in range(len(self.stack) - 1, -1, -1):
                if self.stack[i][0] == tag:
                    self.stack = self.stack[:i]
                    return
        self.errors.append(f"closing </{tag}> does not match <{self.stack[-1][0]}> at {self.getpos()[0]}:{self.getpos()[1]}")

    def close(self) -> None:
        super().close()
        for tag, pos in self.stack:
            self.errors.append(f"unclosed <{tag}> opened at {pos[0]}:{pos[1]}")


def split_local(url: str) -> tuple[str, str] | None:
    if re.match(r"^(?:https?:|mailto:|tel:|data:|javascript:|//)", url):
        return None
    if url.startswith("#"):
        return "", url[1:]
    path, _, frag = url.partition("#")
    return path, frag


def main() -> int:
    pages: dict[str, Page] = {}
    failures: list[str] = []
    for name in PAGES:
        path = ROOT / name
        if not path.is_file():
            if name in CORE_PAGES:
                failures.append(f"{name}: missing page")
            continue
        parser = Page()
        parser.feed(path.read_text(encoding="utf-8"))
        parser.close()
        pages[name] = parser
        failures.extend(f"{name}: {e}" for e in parser.errors)

    for name, page in pages.items():
        for key, value, (line, col) in page.refs:
            for part in value.split():
                if not part:
                    continue
                local = split_local(part)
                if local is None:
                    continue
                target_page, frag = local
                if not frag:
                    continue
                owner = pages.get(target_page) if target_page else page
                if owner is None:
                    failures.append(f"{name}:{line}:{col} {key} points to missing page '{target_page}'")
                elif frag not in owner.ids and frag not in owner.names:
                    failures.append(f"{name}:{line}:{col} {key} target '#{frag}' does not exist"
                                    + (f" in {target_page}" if target_page else ""))
        # Every control should have an accessible name from id/aria-label/title
        # or a label. This is a review warning, not a hard failure, because a
        # canvas/button may be named by surrounding text.
        for target, (line, col) in page.labels:
            if target not in page.ids:
                failures.append(f"{name}:{line}:{col} label for='{target}' has no target")
            elif page.id_tags.get(target) not in LABELABLE:
                failures.append(f"{name}:{line}:{col} label for='{target}' points to <{page.id_tags.get(target)}>, not a labelable control")
        for target, (line, col) in page.lists:
            if target not in page.ids:
                failures.append(f"{name}:{line}:{col} list='{target}' has no datalist target")

    # The four studios are one product surface: each must link to the other
    # three (and to the main stand). A missing cross-link strands the user on a
    # page with no path to the companion tool.
    for name in STUDIO_PAGES:
        page = pages.get(name)
        if page is None:
            continue
        links = set()
        for key, value, _pos in page.refs:
            if key != "href":
                continue
            path = value.split("#", 1)[0].split("?", 1)[0]
            if path:
                links.add(path.rsplit("/", 1)[-1])
        missing = [p for p in ("index.html",) + STUDIO_PAGES if p != name and p not in links]
        if missing:
            failures.append(f"{name}: missing cross-studio link(s): {', '.join(missing)}")

    for name in STANDALONE_PAGES:
        page = pages.get(name)
        if page is None:
            continue
        links = set()
        for key, value, _pos in page.refs:
            if key != "href":
                continue
            path = value.split("#", 1)[0].split("?", 1)[0]
            if path:
                links.add(path.rsplit("/", 1)[-1])
        companions = BASE_STANDALONE
        missing = [p for p in companions if p != name and p not in links]
        if missing:
            failures.append(f"{name}: missing standalone companion link(s): {', '.join(missing)}")

    if failures:
        for f in failures:
            print(f"[FAIL] {f}")
        print(f"INTERFACE CHECK FAILED · {len(failures)} problem(s)")
        return 1
    total_refs = sum(len(p.refs) for p in pages.values())
    print(f"INTERFACE CHECK PASSED · {len(pages)} pages, {total_refs} anchors/aria/label refs, tag stacks balanced")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
