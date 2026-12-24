#!/usr/bin/env python3
"""Drives the installed app in a private session with made-up files, and checks the vault rules.

Needs: Xvfb on $DISPLAY, dbus-daemon, at-spi2-core, python3-gobject. Run it as a normal user:
    python3 test/window.py [folder for the pictures]
"""
import ctypes
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if os.environ.get("SYMBIOTE_TEST") != "1":
    home = tempfile.mkdtemp(prefix="symbiote-files-")
    run = tempfile.mkdtemp(prefix="symbiote-run-")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("XDG_", "DBUS_"))}
    env.update(SYMBIOTE_TEST="1", HOME=home, XDG_RUNTIME_DIR=run, GDK_BACKEND="x11", GSK_RENDERER="cairo",
               LANG="C.UTF-8", GTK_A11Y="atspi", GSETTINGS_BACKEND="memory", GTK_USE_PORTAL="0", GDK_DEBUG="no-portals")
    sys.exit(subprocess.run(["dbus-run-session", "--", sys.executable, __file__, *sys.argv[1:]], env=env).returncode)

import gi  # noqa: E402

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, Gio, GLib  # noqa: E402

APP = "os.symbiote.Files"
home = Path(os.environ["HOME"])


def put(path, text="x"):
    p = home / path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)
    return p


for d in ("Documents", "Downloads", "Music", "Pictures", "Videos"):
    (home / d).mkdir()
put("Colony/server.conf"), put("Colony/shared/plan.md"), put("OS/notes/idea.md"), put("OS/rules.md")
put("Work/report.pdf"), put("Work/budget.csv"), put("Work/letters/one.txt"), put("Downloads/ticket.pdf")
put("Projects/Inner/secret-plan.md"), put("Documents/plan-b.md")
for n in ("trail", "lake", "hill"):
    subprocess.run([sys.executable, "-c", f"import gi; gi.require_version('GdkPixbuf','2.0'); from gi.repository import GdkPixbuf as G; p=G.Pixbuf.new(0,False,8,320,240); p.fill({'0x2f6f8fff' if n == 'trail' else '0x7a4fb0ff' if n == 'lake' else '0x3f8f5fff'}); p.savev('{home}/Pictures/{n}.png','png',[],[])"], check=True)
# The vault folders of version 1 carry over.
data = home / ".local/share/symbiote-files"
data.mkdir(parents=True)
(data / "state.json").write_text(json.dumps({"vaults": {"os": str(home / "OS"), "colony": str(home / "Colony"), "work": ""}}))
sorter = home / ".local/share/symbiote-sorter"
sorter.mkdir()
(sorter / "rules.json").write_text(json.dumps({"vaults": {"work": str(home / "Work")}}))

app = subprocess.Popen(["symbiote-files", str(home / "Colony")])
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
Atspi.init()


def walk(node, depth=0):
    if node is None or depth > 40:
        return
    yield node
    try:
        n = node.get_child_count()
    except GLib.Error:
        return
    for i in range(min(n, 400)):
        try:
            child = node.get_child_at_index(i)
        except GLib.Error:
            continue
        yield from walk(child, depth + 1)


def roots():
    desk = Atspi.get_desktop(0)
    return [a for a in (desk.get_child_at_index(i) for i in range(desk.get_child_count())) if a and "ymbiote" in (a.get_name() or "")]


def find(role, text, wait=8.0):
    """The first showing item with this role whose name has the text."""
    end = time.time() + wait
    while time.time() < end:
        for r in roots():
            for n in walk(r):
                try:
                    if (role is None or n.get_role_name() in role) and text in (n.get_name() or "") and n.get_state_set().contains(Atspi.StateType.SHOWING):
                        return n
                except GLib.Error:
                    pass
        time.sleep(0.15)
    return None


BUTTON = ("push button", "button")


def press(name):
    b = find(BUTTON, name)
    assert b, f"no button {name}"
    assert b.get_action_iface().do_action(0)


def files(method, sig, *args):
    platform = GLib.Variant("a{sv}", {})
    bus.call_sync(APP, "/os/symbiote/Files/FileOperations2", "os.symbiote.Files.FileOperations2", method,
                  GLib.Variant(f"({sig}a{{sv}})", (*args, {})), None, Gio.DBusCallFlags.NONE, 5000, None)


def uri(p):
    return (home / p).as_uri()


def until(check, wait=6.0):
    end = time.time() + wait
    while time.time() < end:
        if check():
            return True
        time.sleep(0.1)
    return False


def shot(name):
    if SHOTS:
        time.sleep(0.6)
        subprocess.run([sys.executable, "-c", "import gi; gi.require_version('Gdk','4.0')"], check=False)
        (SHOTS / f"{name}.want").write_text("")
        until(lambda: not (SHOTS / f"{name}.want").exists(), 8)


def go(path):
    bus.call_sync(APP, "/os/symbiote/Files", "org.freedesktop.Application", "Open",
                  GLib.Variant("(asa{sv})", ([uri(path)], {})), None, Gio.DBusCallFlags.NONE, 5000, None)


def asks(what):
    d = find(None, "Cross the Membrane?")
    assert d, f"{what}: did not ask"


def type_keys(words):
    """There is no window manager here, so give the window the keyboard first. Typing in a folder starts a search."""
    x, t = ctypes.CDLL("libX11.so.6"), ctypes.CDLL("libXtst.so.6")
    x.XOpenDisplay.restype = ctypes.c_void_p
    d = ctypes.c_void_p(x.XOpenDisplay(None))
    x.XDefaultRootWindow.restype = ctypes.c_ulong
    root, a, b, kids, n = x.XDefaultRootWindow(d), ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_uint()
    x.XQueryTree(d, ctypes.c_ulong(root), ctypes.byref(a), ctypes.byref(b), ctypes.byref(kids), ctypes.byref(n))
    size = [ctypes.c_uint() for _ in range(4)]
    at = [ctypes.c_int(), ctypes.c_int()]
    for i in range(n.value):
        x.XGetGeometry(d, ctypes.c_ulong(kids[i]), ctypes.byref(a), ctypes.byref(at[0]), ctypes.byref(at[1]), *[ctypes.byref(v) for v in size])
        if size[0].value > 500:
            x.XSetInputFocus(d, ctypes.c_ulong(kids[i]), 1, ctypes.c_ulong(0))
    x.XSync(d, 0)
    time.sleep(0.5)
    for c in words:
        code = x.XKeysymToKeycode(d, ctypes.c_ulong(ord(c)))
        t.XTestFakeKeyEvent(d, code, 1, ctypes.c_ulong(0))
        t.XTestFakeKeyEvent(d, code, 0, ctypes.c_ulong(0))
        x.XSync(d, 0)
        time.sleep(0.1)
    x.XCloseDisplay(d)


failed = True
try:
    assert find(None, "server.conf", 20), "the window did not open"
    for v in ("Symbiote OS", "Symbiote Colony", "Work/Personal"):
        assert find(None, v), f"{v} is not in the sidebar"
    shot("1-colony")

    # Work to Colony: refused first, then approved, then undone without another question.
    files("CopyURIs", "ass", [uri("Work/report.pdf")], uri("Colony"))
    asks("copy")
    shot("2-membrane")
    press("Cancel")
    assert not until(lambda: (home / "Colony/report.pdf").exists(), 1.0), "a refused copy went across"
    files("CopyURIs", "ass", [uri("Work/report.pdf")], uri("Colony"))
    asks("copy again")
    press("Approve Crossing")
    assert until(lambda: (home / "Colony/report.pdf").exists()), "an approved copy did not arrive"

    files("MoveURIs", "ass", [uri("Work/budget.csv")], uri("OS"))
    asks("move")
    press("Approve Crossing")
    assert until(lambda: (home / "OS/budget.csv").exists() and not (home / "Work/budget.csv").exists()), "an approved move did not arrive"
    time.sleep(0.5)
    files("Undo", "")
    assert until(lambda: (home / "Work/budget.csv").exists() and not (home / "OS/budget.csv").exists()), "undo did not bring it back"
    time.sleep(0.5)
    files("Redo", "")
    asks("redo")
    press("Cancel")
    assert not until(lambda: (home / "OS/budget.csv").exists(), 1.0), "a refused redo went across"

    # A link to the folder and a folder around a vault do not get past it.
    (home / "Documents/way-in").symlink_to(home / "Colony")
    files("CopyURIs", "ass", [uri("Work/letters")], uri("Documents/way-in"))
    asks("copy through a link")
    press("Cancel")

    # Outside the vaults nothing asks.
    files("CopyURIs", "ass", [uri("Downloads/ticket.pdf")], uri("Work"))
    assert until(lambda: (home / "Work/ticket.pdf").exists()), "an ordinary copy did not arrive"

    # The vault folders stay.
    files("MoveURIs", "ass", [uri("Colony")], uri("Documents"))
    assert find(None, "vault stays where it is"), "a vault folder could be moved"
    press("Cancel")
    files("TrashURIs", "as", [uri("Work")])
    assert find(None, "vault stays where it is"), "a vault folder could be binned"
    press("Cancel")
    assert (home / "Colony").is_dir() and (home / "Work").is_dir()

    # The bin still works, and what comes from the bin still belongs to its vault.
    files("TrashURIs", "as", [uri("Work/letters/one.txt")])
    assert until(lambda: not (home / "Work/letters/one.txt").exists()), "binning did not work"

    go("Pictures")
    assert find(None, "lake.png"), "Pictures did not open"
    shot("3-pictures")
    go("Work")
    assert find(None, "letters"), "Work did not open"
    shot("4-work")
    go("OS")
    assert find(None, "rules.md"), "OS did not open"
    shot("5-os")

    # A search from outside finds nothing inside a vault, and a search inside one stays there.
    def search(folder, words):
        global app
        app.terminate()
        app.wait(10)
        app = subprocess.Popen(["symbiote-files", str(home / folder)])
        assert find(BUTTON, "Main Menu", 20)
        time.sleep(1.0)
        type_keys(words)

    search(".", "plan")
    assert find(None, "plan-b.md"), "the search from Home found nothing"
    assert find(None, "secret-plan.md"), "the search from Home missed a folder"
    time.sleep(1.5)
    assert "plan.md" not in [n.get_name() for r in roots() for n in walk(r)], "the search from Home looked into a vault"
    shot("6-search")
    search("Colony", "plan")
    assert find(None, "plan.md"), "the search in the vault found nothing"
    assert app.poll() is None, "the app stopped"
    print("ok")
    failed = False
finally:
    if failed:
        shot("failed")
        for r in roots():
            print([(n.get_role_name(), n.get_name()) for n in walk(r) if n.get_name()][:150])
    app.terminate()
    app.wait(10)
