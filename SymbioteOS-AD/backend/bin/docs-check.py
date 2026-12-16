#!/usr/bin/env python3
"""docs-check.py — lint the SymbioteOS vault the way AGENTS.md section 5 asks.

Checks every tracked Markdown note for:
  * YAML frontmatter with a valid `type` (and a `created` date)   [error / warning]
  * broken [[wikilinks]] and broken relative Markdown links        [error]
  * duplicate note names (wikilinks resolve by name)               [error]
  * notes nothing links to (orphans)                               [warning]
  * secrets: private keys, tokens, WireGuard keys, passwords       [error]
  * raw IP addresses (private / Tailscale CGNAT)                   [warning]
  * files that must never be in Git (.env, audio, *.bak, ...)      [error]

Scope: only files Git knows about (`git ls-files --cached --others
--exclude-standard`), never $HOME wholesale. Prints a Markdown report;
with --summary FILE it also appends that report to FILE (used for the
GitHub Actions job summary). Exit code 1 when any error is found.

Standard library only. Prints the *location* of a suspected secret, never its value.
"""
from __future__ import annotations

import argparse
import ipaddress
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote

VALID_TYPES = {
    "note", "index", "system", "tracker", "record", "protocol",
    "reference", "daily", "moc", "map", "template", "clipping",
}
NO_FRONTMATTER_OK = {"README.md", "CLAUDE.md"}
# Notes that are entry points or are reached by Obsidian features, not links.
ORPHAN_OK_NAMES = {"Home", "README", "CLAUDE", "AGENTS"}
ORPHAN_OK_DIRS = ("6.Templates/", "5.Journal/Daily/")

FORBIDDEN_FILES = [
    (re.compile(r"(^|/)\.env(\..+)?$"), "environment file"),
    (re.compile(r"\.(m4a|mp3|wav|flac|ogg|opus)$", re.I), "audio file"),
    (re.compile(r"\.(bak|backup|db|sqlite3?|sql|dump|pem|key|p12|pfx)$", re.I), "backup/database/key file"),
    (re.compile(r"\.(zip|tar|tar\.gz)$", re.I), "archive"),
]
ENV_EXAMPLE = re.compile(r"\.env\.example$")

SECRET_PATTERNS = [
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "private key block"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b"), "GitHub token"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{40,}\b"), "GitHub fine-grained token"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "AWS access key"),
    (re.compile(r"\bsk-(ant-)?[A-Za-z0-9_\-]{32,}\b"), "API secret key"),
    (re.compile(r"\btskey-[A-Za-z0-9\-]{20,}\b"), "Tailscale auth key"),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9\-]{10,}\b"), "Slack token"),
    (re.compile(r"(?i)\b(PrivateKey|PresharedKey)\s*=\s*[A-Za-z0-9+/]{42,43}="), "WireGuard key"),
    (re.compile(r"(?i)\b(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['\"]?(?!\[|<|\$|\{|your|example|changeme|redacted|xxx|\*)[^\s'\"`]{8,}"),
     "hard-coded credential"),
]
IP_RE = re.compile(r"(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?!\.?\d)(/\d{1,2})?")
CGNAT = ipaddress.ip_network("100.64.0.0/10")
ALLOW_FILE = "SymbioteOS-AD/backend/config/docs-check.allow"
# Folders whose bodies agents must not edit (AGENTS.md 4.1): problems there are warnings.
SOFT_DIRS = ("5.Journal/Clippings/", "7.Archive/")


def load_allow(root: Path) -> tuple[set[str], list]:
    """Read the allow-list: `link: Note Name` and `ip: 1.2.3.4` or `ip: 10.0.0.0/24`."""
    links: set[str] = set()
    nets: list = []
    p = root / ALLOW_FILE
    if p.is_file():
        for raw in p.read_text(encoding="utf-8").splitlines():
            line = raw.split("#", 1)[0].strip()
            if ":" not in line:
                continue
            kind, val = (x.strip() for x in line.split(":", 1))
            if kind == "link":
                links.add(val.lower())
            elif kind == "ip":
                nets.append(ipaddress.ip_network(val, strict=False))
    return links, nets

WIKILINK_RE = re.compile(r"!?\[\[([^\]\|#\^]*)(?:[#\^][^\]\|]*)?(?:\|[^\]]*)?\]\]")
MDLINK_RE = re.compile(r"(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
FENCE_RE = re.compile(r"^(```|~~~)")
INLINE_CODE_RE = re.compile(r"`[^`]*`")


def git_files(root: Path) -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        cwd=root, check=True, capture_output=True,
    ).stdout.decode()
    return sorted(f for f in out.split("\0") if f and (root / f).is_file())


def parse_frontmatter(text: str) -> dict[str, str] | None:
    if not text.startswith("---"):
        return None
    end = text.find("\n---", 3)
    if end == -1:
        return None
    fm: dict[str, str] = {}
    for line in text[3:end].splitlines():
        m = re.match(r"^([A-Za-z_][\w-]*)\s*:\s*(.*)$", line)
        if m:
            fm[m.group(1)] = m.group(2).strip().strip("'\"")
    return fm


def prose_lines(text: str):
    """Yield (line_no, line) outside fenced code, with inline code removed."""
    in_fence = False
    for no, line in enumerate(text.splitlines(), 1):
        if FENCE_RE.match(line.strip()):
            in_fence = not in_fence
            continue
        if not in_fence:
            yield no, INLINE_CODE_RE.sub("", line)


class Report:
    def __init__(self) -> None:
        self.errors: list[tuple[str, str, str]] = []
        self.warnings: list[tuple[str, str, str]] = []

    def err(self, where: str, kind: str, msg: str) -> None:
        self.errors.append((where, kind, msg))

    def warn(self, where: str, kind: str, msg: str) -> None:
        self.warnings.append((where, kind, msg))

    def markdown(self, n_notes: int) -> str:
        ok = "✅ passed" if not self.errors else "❌ failed"
        out = [f"## Vault docs check: {ok}", "",
               f"{n_notes} notes scanned · **{len(self.errors)} errors** · {len(self.warnings)} warnings", ""]
        for title, rows in (("Errors", self.errors), ("Warnings", self.warnings)):
            if not rows:
                continue
            out += [f"### {title}", "", "| Where | Check | Detail |", "|---|---|---|"]
            for where, kind, msg in rows:
                out.append(f"| `{where}` | {kind} | {msg.replace('|', '\\|')} |")
            out.append("")
        return "\n".join(out)


def check(root: Path, strict_orphans: bool = False) -> tuple[Report, int]:
    rep = Report()
    allow_links, allow_nets = load_allow(root)
    files = git_files(root)
    fileset = set(files)
    notes = [f for f in files if f.lower().endswith(".md")]

    # Name index for wikilink resolution (Obsidian matches by basename, case-insensitive).
    by_name: dict[str, list[str]] = defaultdict(list)
    for f in files:
        p = Path(f)
        key = (p.stem if p.suffix.lower() == ".md" else p.name).lower()
        by_name[key].append(f)
    lower_paths = {f.lower(): f for f in files}

    for name, paths in by_name.items():
        md = [p for p in paths if p.lower().endswith(".md")]
        if name in ("readme", "claude"):
            continue  # per-folder READMEs are normal and nobody wikilinks them
        if len(md) > 1:
            for p in md:
                rep.err(p, "duplicate name", f"`{Path(p).stem}` also exists at " +
                        ", ".join(f"`{q}`" for q in md if q != p))

    for f in files:
        if ENV_EXAMPLE.search(f):
            continue
        for rx, what in FORBIDDEN_FILES:
            if rx.search(f):
                rep.err(f, "forbidden file", f"{what} must not be committed (see .gitignore)")

    inbound: dict[str, int] = defaultdict(int)

    for f in notes:
        text = (root / f).read_text(encoding="utf-8", errors="replace")
        base = Path(f).name
        soft = f.startswith(SOFT_DIRS)
        flag = rep.warn if soft else rep.err

        fm = parse_frontmatter(text)
        if fm is None:
            if base not in NO_FRONTMATTER_OK:
                rep.err(f, "frontmatter", "missing YAML frontmatter (`---` block at top)")
        else:
            t = fm.get("type", "")
            if not t:
                if not f.startswith("5.Journal/Clippings/"):  # Web Clipper adds no type
                    rep.err(f, "frontmatter", "no `type:` field")
            elif t not in VALID_TYPES:
                rep.warn(f, "frontmatter", f"`type: {t}` is not one of the AGENTS.md types")
            created = fm.get("created", "")
            if not created and not f.startswith("6.Templates/"):
                rep.warn(f, "frontmatter", "no `created:` date")
            elif created and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", created) and "{{" not in created:
                rep.warn(f, "frontmatter", f"`created: {created}` is not YYYY-MM-DD")

        is_template = f.startswith("6.Templates/")
        for no, line in prose_lines(text):
            loc = f"{f}:{no}"
            for m in WIKILINK_RE.finditer(line):
                target = m.group(1).strip().rstrip("\\").strip()  # `\|` in tables
                if not target or "{{" in target:
                    continue
                t = target.lower()
                hits = by_name.get(t) or by_name.get(Path(t).name) or by_name.get(Path(t).stem)
                if not hits and (t in lower_paths or t + ".md" in lower_paths):
                    hits = [lower_paths.get(t) or lower_paths[t + ".md"]]
                if hits:
                    for h in hits:
                        if h != f:
                            inbound[h] += 1
                elif not is_template and t not in allow_links:
                    flag(loc, "broken wikilink", f"`[[{target}]]` matches no note")

            for m in MDLINK_RE.finditer(line):
                href = m.group(1)
                if re.match(r"^[a-z][a-z0-9+.-]*:", href, re.I) or href.startswith("#"):
                    continue
                path = unquote(href.split("#", 1)[0])
                if not path:
                    continue
                resolved = os.path.normpath(os.path.join(os.path.dirname(f), path)).lstrip("./")
                if resolved in fileset:
                    inbound[resolved] += 1
                elif not (root / resolved).is_dir():
                    flag(loc, "broken link", f"`{href}` does not exist")

    # Secrets and IPs: scan every tracked text file, not just notes.
    for f in files:
        p = root / f
        try:
            if p.stat().st_size > 2_000_000:
                continue
            text = p.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for no, line in enumerate(text.splitlines(), 1):
            loc = f"{f}:{no}"
            for rx, what in SECRET_PATTERNS:
                if rx.search(line):
                    rep.err(loc, "possible secret", f"{what} — move it to the password manager")
            for m in IP_RE.finditer(line):
                ip_s, cidr = m.group(1), m.group(2)
                try:
                    ip = ipaddress.ip_address(ip_s)
                except ValueError:
                    continue
                if cidr or ip.is_loopback or ip.is_unspecified or any(ip in n for n in allow_nets):
                    continue  # ranges like 10.100.0.0/24 and 127.0.0.1 / 0.0.0.0 are documentation
                if ip in CGNAT:
                    rep.warn(loc, "IP address", f"Tailscale address `{ip_s}` in a public repo (redact it?)")
                elif ip.is_private:
                    rep.warn(loc, "IP address", f"private address `{ip_s}` (redact it?)")

    for f in notes:
        name = Path(f).stem
        if inbound[f] or name in ORPHAN_OK_NAMES or f.startswith(ORPHAN_OK_DIRS):
            continue
        (rep.err if strict_orphans else rep.warn)(f, "orphan", "no other note links here")

    return rep, len(notes)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", default=None, help="vault root (default: git top level)")
    ap.add_argument("--summary", help="append the Markdown report to this file")
    ap.add_argument("--strict-orphans", action="store_true", help="treat orphans as errors")
    args = ap.parse_args()

    root = Path(args.root or subprocess.run(
        ["git", "rev-parse", "--show-toplevel"], check=True, capture_output=True, text=True
    ).stdout.strip())
    rep, n = check(root, args.strict_orphans)
    md = rep.markdown(n)
    print(md)
    if args.summary:
        with open(args.summary, "a", encoding="utf-8") as fh:
            fh.write(md + "\n")
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
