#!/usr/bin/env python3
"""Claude Code PreToolUse hook for Bash: refuse shell commands that name a
protected path, or that send a private folder off the machine.

Installed by apply.py to ~/.claude/hooks/. It reads two lists next to it:
  protected-paths.txt   one path per line (~/..., or /absolute). A command that
                        names one of these is refused.
  private-folders.txt   one folder per line. A command that names one of these
                        AND an upload tool (curl, scp, rsync, ...) is refused.

Exit 0 lets the command run (other rules still apply). Exit 2 refuses it and
tells Claude why. If the hook cannot read its input it refuses (fails closed).

This is a second fence, not a wall: a command can reach a file without naming
it (a script, a wildcard). The sandbox and the Read deny rules are the wall.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")

# Always protected, whatever the lists say.
CORE = ["~/.ssh", "~/.gnupg", "~/.password-store", "~/.local/share/keyrings",
        "~/.claude/.credentials.json", "~/.git-credentials", "~/.netrc"]

UPLOADERS = r"\b(curl|wget|scp|sftp|rsync|rclone|nc|ncat|socat|proton-drive|gh|git\s+push)\b"
SECRET_TOOLS = r"\b(secret-tool\s+lookup|pass\s+show|gpg\s+--export-secret)"


def load(name):
    path = os.path.join(HERE, name)
    try:
        with open(path, encoding="utf-8") as f:
            return [l.strip() for l in f if l.strip() and not l.lstrip().startswith("#")]
    except FileNotFoundError:
        return []


def forms(p):
    """Ways a command can spell one path: ~/x, $HOME/x, ${HOME}/x, /home/me/x, and bare x."""
    p = p.rstrip("/")
    if p.startswith("~/"):
        rel = p[2:]
        return [re.escape("~/" + rel), r"\$HOME/" + re.escape(rel), r"\$\{HOME\}/" + re.escape(rel),
                re.escape(os.path.join(HOME, rel)), r"(?<![\w./-])" + re.escape(rel)]
    return [re.escape(p)]


def mentions(cmd, path):
    end = r"(?=$|[/\s'\"*;|&)>])"
    return any(re.search(f + end, cmd) for f in forms(path))


def refuse(msg):
    print(msg, file=sys.stderr)
    sys.exit(2)


def main():
    try:
        data = json.load(sys.stdin)
        cmd = data.get("tool_input", {}).get("command", "")
    except Exception:
        refuse("Guard rail hook could not read the command, so it was refused.")
    if not isinstance(cmd, str) or not cmd:
        sys.exit(0)
    if re.search(SECRET_TOOLS, cmd):
        refuse("Refused: this command reads a stored password or secret key. Secrets stay with the human.")
    for p in CORE + load("protected-paths.txt"):
        if mentions(cmd, p):
            refuse(f"Refused: this command names {p}, which is off-limits to agents on this account.")
    if re.search(UPLOADERS, cmd):
        for p in load("private-folders.txt"):
            if mentions(cmd, p):
                refuse(f"Refused: this command would send files from {p} off the machine. That folder stays private.")
    sys.exit(0)


if __name__ == "__main__":
    main()
