#!/usr/bin/env python3
"""Apply the SymbioteOS agent guard rails to the Linux account you run it in.

Dry run by default: it prints what it would change and writes nothing.
Add --apply to write. Every file it changes is copied to <file>.bak-YYYY-MM-DD first.

  python3 apply.py symbioteos [--other-home /home/OTHER] [--apply]
  python3 apply.py creative --private DIR --brand DIR --brand DIR [--brand DIR ...] \
                   [--other-home /home/OTHER] [--apply]

What it writes:
  ~/.claude/settings.json                  deny/ask rules, sandbox, hook (merged; your own entries kept)
  ~/.claude/hooks/block-secret-paths.py    the Bash hook
  ~/.claude/hooks/protected-paths.txt      paths the hook refuses
  ~/.claude/hooks/private-folders.txt      folders the hook won't let leave the machine
  creative only:
  <each folder>/.claude/settings.json      keeps each brand apart from the others and from the private folder
It never touches plugins, skills, sudo, /etc or another account.
"""
import argparse
import datetime
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
CLAUDE = os.path.join(HOME, ".claude")
TODAY = datetime.date.today().isoformat()


def absdir(p):
    p = os.path.abspath(os.path.expanduser(p)).rstrip("/")
    if p == HOME or not p.startswith("/"):
        sys.exit(f"Refusing folder {p!r}: give a folder inside your home, not the home folder itself.")
    return p


def rule_path(p):
    """Absolute folder -> Claude Code rule path (//abs)."""
    return "/" + p


def merge(base, add):
    """Lists: union keeping order. Dicts: recurse. Scalars: ours wins."""
    if isinstance(base, dict) and isinstance(add, dict):
        out = dict(base)
        for k, v in add.items():
            out[k] = merge(base[k], v) if k in base else v
        return out
    if isinstance(base, list) and isinstance(add, list):
        out = list(base)
        for v in add:
            if v not in out:
                out.append(v)
        return out
    return add


def merge_hooks(settings, ours):
    hook_cmd = ours["hooks"]["PreToolUse"][0]["hooks"][0]["command"]
    pre = settings.setdefault("hooks", {}).setdefault("PreToolUse", [])
    if not any(h.get("command") == hook_cmd for e in pre for h in e.get("hooks", [])):
        pre.append(ours["hooks"]["PreToolUse"][0])
    return settings


def protected_from(settings):
    """Plain paths from Read deny rules (no wildcards inside), for the Bash hook."""
    out = []
    for r in settings["permissions"]["deny"]:
        if not r.startswith("Read(") or not r.endswith(")"):
            continue
        p = r[5:-1]
        if p.endswith("/**"):
            p = p[:-3]
        if "*" in p:
            continue
        if p.startswith("//"):
            p = p[1:]
        if p not in out:
            out.append(p)
    return out


class Plan:
    def __init__(self, apply):
        self.apply, self.changes = apply, []

    def write(self, path, text, mode=0o644):
        old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
        if old == text:
            print(f"  unchanged  {path}")
            return
        print(f"  {'update' if old is not None else 'create'}     {path}")
        if not self.apply:
            return
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if old is not None:
            bak = f"{path}.bak-{TODAY}"
            if os.path.exists(bak):
                bak += datetime.datetime.now().strftime("-%H%M%S")
            shutil.copy2(path, bak)
            print(f"             backup -> {bak}")
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        os.chmod(path, mode)


def load_json(path):
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        sys.exit(f"{path} is not valid JSON ({e}). Fix it by hand first; nothing was changed.")


def folder_settings(deny_dirs, extra_ask):
    deny = []
    for d in deny_dirs:
        deny += [f"Read({rule_path(d)}/**)", f"Edit({rule_path(d)}/**)"]
    return {"permissions": {"deny": deny, "ask": extra_ask}}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("account", choices=["symbioteos", "creative"])
    ap.add_argument("--other-home", action="append", default=[], help="another account's home folder to fence off")
    ap.add_argument("--private", help="creative: a folder whose text must never be posted or uploaded")
    ap.add_argument("--brand", action="append", default=[], help="creative: one brand's folder (give two or more)")
    ap.add_argument("--apply", action="store_true", help="write the changes (default: dry run)")
    a = ap.parse_args()

    with open(os.path.join(HERE, f"{a.account}.settings.json"), encoding="utf-8") as f:
        ours = json.load(f)
    others = [absdir(h) for h in a.other_home]
    for h in others:
        ours["permissions"]["deny"] += [f"Read({rule_path(h)}/**)", f"Edit({rule_path(h)}/**)"]

    private, brands = None, []
    if a.account == "creative":
        if not a.private or len(a.brand) < 2:
            sys.exit("creative needs --private DIR and at least two --brand DIR")
        private = absdir(a.private)
        brands = [absdir(b) for b in a.brand]
        for d in [private] + brands:
            if not os.path.isdir(d):
                sys.exit(f"Folder {d} does not exist. Create it or fix the path; nothing was changed.")
        if len(set([private] + brands)) != len(brands) + 1:
            sys.exit("Each folder must be different; nothing was changed.")

    plan = Plan(a.apply)
    print(("Applying" if a.apply else "Dry run (add --apply to write)") + f": {a.account} guard rails for {HOME}")

    settings_path = os.path.join(CLAUDE, "settings.json")
    current = load_json(settings_path)
    hooks_part = {"hooks": ours.pop("hooks")}
    merged = merge_hooks(merge(current, ours), hooks_part)
    plan.write(settings_path, json.dumps(merged, indent=2) + "\n")

    hooks_dir = os.path.join(CLAUDE, "hooks")
    with open(os.path.join(HERE, "hooks", "block-secret-paths.py"), encoding="utf-8") as f:
        plan.write(os.path.join(hooks_dir, "block-secret-paths.py"), f.read(), 0o755)
    prot = protected_from(ours) + [d + "/" for d in others]
    plan.write(os.path.join(hooks_dir, "protected-paths.txt"),
               "# Written by apply.py. A Bash command naming one of these is refused.\n" + "\n".join(prot) + "\n")
    plan.write(os.path.join(hooks_dir, "private-folders.txt"),
               "# Written by apply.py. These folders may not be sent off the machine.\n"
               + ("\n".join([private]) + "\n" if private else ""))

    if private:
        layout = {b: folder_settings([o for o in brands if o != b] + [private], []) for b in brands}
        layout[private] = folder_settings(brands, ["mcp__*", "WebFetch", "WebSearch"])
        for d, s_ in layout.items():
            p = os.path.join(d, ".claude", "settings.json")
            plan.write(p, json.dumps(merge(load_json(p), s_), indent=2) + "\n")

    print("Done." if a.apply else "Nothing was written.")


if __name__ == "__main__":
    main()
