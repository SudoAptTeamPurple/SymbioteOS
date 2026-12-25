#!/usr/bin/env python3
"""Takes in downloads from Symbiote Lamprey on the phone and saves them in Jellyfin's media folder.

Jellyfin only reads folders and has no upload of its own, so this small service runs beside it.
Run it as your normal user, on the computer that runs Jellyfin:

  python3 symbiote-lamprey-receiver.py install    set it up and start it (safe to run again: it updates)
         --media FOLDER                          Jellyfin's media folder, if it isn't found by itself
         --any-user                              let every Jellyfin user send, not only administrators
  python3 symbiote-lamprey-receiver.py status     show whether it is running
  python3 symbiote-lamprey-receiver.py remove     take it away; your media stays

It listens on this computer and its Tailscale address only, never on every address. Each request must
carry a valid Jellyfin sign-in, which it checks with Jellyfin and does not keep. It can only add
media files to the folders in the media folder: it never replaces, reads out or deletes one.
"""
import argparse, contextlib, http.server, ipaddress, json, os, re, shutil, subprocess, sys, threading, time
import unicodedata, urllib.error, urllib.parse, urllib.request

PORT, JELLYFIN = 8097, "http://127.0.0.1:8096"
UNIT = "symbiote-stream-receiver.service"
HOME = os.path.expanduser("~")
CONFIG = os.environ.get("XDG_CONFIG_HOME") or f"{HOME}/.config"
UNIT_FILE = f"{CONFIG}/systemd/user/{UNIT}"
PROGRAM = f"{os.environ.get('XDG_DATA_HOME') or HOME + '/.local/share'}/symbiote-stream/receiver.py"
TYPES = {"mp4", "m4v", "mkv", "webm", "mov", "3gp", "m4a", "mp3", "opus", "ogg", "oga", "webma", "aac", "flac", "wav", "mp2", "aif", "aiff", "alac",
         "srt", "vtt", "ttml"}
KEEP_FREE = 1024 ** 3  # never fill the last gigabyte of the disk
PART = ".symbiote-stream-"  # hidden while it arrives, so Jellyfin doesn't pick up half a video
naming = threading.Lock()


class Refused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def folders(media):
    return sorted((e.name for e in os.scandir(media) if e.is_dir(follow_symlinks=False) and not e.name.startswith(".")),
                  key=str.casefold)


def safe_name(name):
    """The file name to use: no path, nothing hidden, a media type, short enough for any disk."""
    name = unicodedata.normalize("NFC", name)
    name = re.sub(r'[\x00-\x1f\x7f/\\:*?"<>|]', "_", name).strip(" .")
    stem, dot, ext = name.rpartition(".")
    if not dot or not stem.strip(" .") or ext.lower() not in TYPES:
        raise Refused(415, "This is not a video, sound or subtitle file.")
    return stem.encode()[:200].decode(errors="ignore").rstrip(" .") + "." + ext.lower()


def ask_jellyfin(jellyfin, token, path, body=None):
    request = urllib.request.Request(jellyfin + path, data=None if body is None else json.dumps(body).encode(), headers={
        "Authorization": f'MediaBrowser Client="Symbiote Lamprey receiver", Token="{token}"', "Content-Type": "application/json"})
    # No proxy: this goes to Jellyfin on the same computer.
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=15) as answer:
        return answer.read()


class Handler(http.server.BaseHTTPRequestHandler):
    server_version, sys_version, protocol_version, timeout = "SymbioteStreamReceiver", "", "HTTP/1.1", 60

    def do_GET(self):
        self.guard(self.get)

    def do_PUT(self):
        self.guard(self.put)

    def guard(self, work):
        try:
            work()
        except Refused as e:
            self.answer(e.status, {"error": str(e)}, close=True)
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception as e:  # shown in the journal; the phone only learns that it failed
            print(f"error: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
            with contextlib.suppress(OSError):
                self.answer(500, {"error": "The receiver could not save the file."}, close=True)

    def answer(self, status, data, close=False):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if close:
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        self.wfile.write(body)

    def sign_in(self):
        found = re.search(r'Token="([A-Za-z0-9._-]{16,256})"', self.headers.get("Authorization", ""))
        if not found:
            raise Refused(401, "Sign in to Jellyfin first.")
        try:
            user = json.loads(ask_jellyfin(self.server.jellyfin, found[1], "/Users/Me"))
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403):
                raise Refused(401, "Jellyfin no longer knows this sign-in.") from None
            raise Refused(502, "Jellyfin did not answer properly.") from None
        except OSError:
            raise Refused(502, "Jellyfin is not running on this computer.") from None
        if not self.server.any_user and not (user.get("Policy") or {}).get("IsAdministrator"):
            raise Refused(403, "Only a Jellyfin administrator may send files here.")
        return found[1]

    def get(self):
        if self.path == "/":
            return self.answer(200, {"name": "symbiote-stream-receiver", "version": 1})
        if self.path != "/folders":
            raise Refused(404, "Not found.")
        self.sign_in()
        self.answer(200, {"folders": folders(self.server.media)})

    def put(self):
        parts = self.path.split("/")
        if len(parts) != 4 or parts[1] != "files":
            raise Refused(404, "Not found.")
        folder, name = (urllib.parse.unquote(p, errors="strict") for p in parts[2:])
        token = self.sign_in()
        if folder not in folders(self.server.media):
            raise Refused(404, "That folder is not there any more.")
        name = safe_name(name)
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,15}", length) or int(length) == 0:
            raise Refused(411, "The size of the file is missing.")
        length, target = int(length), os.path.join(self.server.media, folder)
        if shutil.disk_usage(target).free < length + KEEP_FREE:
            raise Refused(507, "There is not enough free space on the computer.")
        first = not any(not e.name.startswith(".") for e in os.scandir(target))
        part = os.path.join(target, f"{PART}{os.urandom(8).hex()}.part")
        try:
            # Made inside the target folder, so it gets the label SELinux wants there.
            with open(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644), "wb") as out:
                left = length
                while left:
                    block = self.rfile.read(min(left, 1 << 20))
                    if not block:
                        raise ConnectionError("the phone stopped sending")
                    out.write(block)
                    left -= len(block)
                out.flush()
                os.fsync(out.fileno())
            saved = self.keep(part, target, name, length)
        finally:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(part)
        print(f"saved {length} bytes in {folder}", flush=True)
        # Tells Jellyfin about the file at once. Its own folder watch finds it later if this fails.
        with contextlib.suppress(OSError):
            ask_jellyfin(self.server.jellyfin, token, "/Library/Media/Updated",
                         {"Updates": [{"Path": f"{self.server.inside}/{folder}/{saved}", "UpdateType": "Created"}]})
        if first:  # Jellyfin skips a library whose folder was empty, until its next full scan
            with contextlib.suppress(OSError):
                ask_jellyfin(self.server.jellyfin, token, "/Library/Refresh", {})
        self.answer(201, {"folder": folder, "name": saved})

    @staticmethod
    def keep(part, target, name, length):
        """Gives the finished file its name. Never replaces a file; the same one sent twice stays one."""
        stem, ext = os.path.splitext(name)
        with naming:
            for n in range(1, 1000):
                saved = name if n == 1 else f"{stem} ({n}){ext}"
                path = os.path.join(target, saved)
                if not os.path.lexists(path):
                    os.rename(part, path)
                    return saved
                if os.path.isfile(path) and os.path.getsize(path) == length and same(part, path):
                    return saved
        raise Refused(409, "Too many files with this name.")

    def log_message(self, *_):  # no titles in the journal
        pass


def same(a, b):
    with open(a, "rb") as x, open(b, "rb") as y:
        while True:
            left, right = x.read(1 << 20), y.read(1 << 20)
            if left != right:
                return False
            if not left:
                return True


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True


def allowed_address(address):
    ip = ipaddress.ip_address(address)
    return ip.is_loopback or ip in ipaddress.ip_network("100.64.0.0/10")


def serve(options):
    for folder in folders(options.media):  # leftovers of a transfer cut off by a power loss
        for entry in os.scandir(os.path.join(options.media, folder)):
            if entry.name.startswith(PART) and entry.name.endswith(".part"):
                os.unlink(entry.path)

    def listen(address):
        while True:
            try:
                server = Server((address, options.port), Handler)
                break
            except OSError:  # the Tailscale address can come up late when the computer starts
                time.sleep(10)
        server.media, server.inside = options.media, options.inside
        server.jellyfin, server.any_user = options.jellyfin.rstrip("/"), options.any_user
        print(f"listening on {address}:{options.port}", flush=True)
        server.serve_forever()

    threads = [threading.Thread(target=listen, args=(a,), daemon=True) for a in options.address]
    for t in threads:
        t.start()
    for t in threads:
        t.join()


def run(*command):
    try:
        return subprocess.run(command, capture_output=True, text=True, check=False)
    except FileNotFoundError:
        return subprocess.CompletedProcess(command, 127, "", "")


def find_media():
    """Jellyfin's media folder, from the service that either of our media scripts made."""
    try:
        with open(f"{CONFIG}/containers/systemd/symbiote-jellyfin.container", encoding="utf-8") as unit:
            found = re.search(r"^Volume=(/[^:\n]+):/media(:|$)", unit.read(), re.M)
            return found and found[1]
    except FileNotFoundError:
        return None


def install(options):
    if os.geteuid() == 0:
        sys.exit("Run this as your normal user, not with sudo.")
    media = os.path.realpath(os.path.expanduser(options.media or find_media() or ""))
    if not (options.media or find_media()):
        sys.exit("Jellyfin's media folder was not found. Add it, for example:  install --media ~/Media")
    if not os.path.isdir(media) or not os.access(media, os.W_OK):
        sys.exit(f"{media} is not a folder you can write in.")
    if re.search(r"[\s%\"'\\$]", media):
        sys.exit("The path of the media folder may not have spaces or quotes in it.")
    if not folders(media):
        sys.exit(f"{media} has no folders in it. Make one for each Jellyfin library, such as Movies.")
    tailnet = run("tailscale", "ip", "-4").stdout.split()[:1]
    addresses = ["127.0.0.1", *[a for a in tailnet if allowed_address(a)]]
    os.makedirs(os.path.dirname(PROGRAM), exist_ok=True)
    os.makedirs(os.path.dirname(UNIT_FILE), exist_ok=True)
    if os.path.realpath(__file__) != os.path.realpath(PROGRAM):
        shutil.copyfile(__file__, PROGRAM)
    command = f"/usr/bin/python3 {PROGRAM} serve --media {media}" + "".join(f" --address {a}" for a in addresses)
    if options.any_user:
        command += " --any-user"
    with open(UNIT_FILE, "w", encoding="utf-8") as unit:
        unit.write(f"[Unit]\nDescription=Symbiote Lamprey receiver for Jellyfin\n\n[Service]\nExecStart={command}\n"
                   "Restart=always\nRestartSec=15\nNoNewPrivileges=yes\n\n[Install]\nWantedBy=default.target\n")
    for step in (["daemon-reload"], ["enable", UNIT], ["restart", UNIT]):
        done = run("systemctl", "--user", *step)
        if done.returncode:
            sys.exit(f"systemctl --user {' '.join(step)} failed: {done.stderr.strip()}")
    for _ in range(40):
        time.sleep(0.25)
        if answers():
            break
    else:
        sys.exit(f"It did not start. See:  journalctl --user -u {UNIT} -n 30")
    print(f"The receiver is running. Files go to {media}: {', '.join(folders(media))}")
    if len(addresses) == 1:
        print("Tailscale is not connected, so your phone can't reach it yet. Connect it and run install again.")
        return
    print("On the phone, use the Jellyfin address  http://" + addresses[1] + ":8096")
    print("If the phone can't connect, let your tailnet through the firewall once:")
    print("  sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=100.64.0.0/10 "
          f"port port={PORT} protocol=tcp accept' && sudo firewall-cmd --reload")
    if run("loginctl", "show-user", str(os.getuid()), "-p", "Linger", "--value").stdout.strip() != "yes":
        print("To keep it running while you are logged out:  sudo loginctl enable-linger \"$USER\"")


def answers():
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f"http://127.0.0.1:{PORT}/", timeout=3) as answer:
            return json.loads(answer.read()).get("name") == "symbiote-stream-receiver"
    except (OSError, ValueError):
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=["install", "status", "remove", "serve"])
    parser.add_argument("--media")
    parser.add_argument("--any-user", action="store_true")
    parser.add_argument("--address", action="append", help=argparse.SUPPRESS)
    parser.add_argument("--port", type=int, default=PORT, help=argparse.SUPPRESS)
    parser.add_argument("--inside", default="/media", help=argparse.SUPPRESS)
    parser.add_argument("--jellyfin", default=JELLYFIN, help=argparse.SUPPRESS)
    options = parser.parse_args()
    if options.action == "serve":
        options.address = options.address or ["127.0.0.1"]
        if not options.media or not all(map(allowed_address, options.address)):
            sys.exit("serve needs --media, and only this computer's or a Tailscale address.")
        serve(options)
    elif options.action == "install":
        install(options)
    elif options.action == "status":
        print("Running" if answers() else f"Not running. See:  journalctl --user -u {UNIT} -n 30")
    else:
        run("systemctl", "--user", "disable", "--now", UNIT)
        for path in (UNIT_FILE, PROGRAM):
            with contextlib.suppress(FileNotFoundError):
                os.unlink(path)
        run("systemctl", "--user", "daemon-reload")
        print("Removed. Your media is untouched.")


if __name__ == "__main__":
    main()
