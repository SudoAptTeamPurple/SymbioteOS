#!/usr/bin/env python3
"""Local helper for the Content Calendar & Mail app.

It talks only to Proton Mail Bridge on this computer (127.0.0.1), reads the
Bridge password from the system keyring with `secret-tool`, and answers the
app with one JSON object per line on stdout. It uses only Python's standard
library.

Guardrails enforced here, not just in the app's window:
- The host is fixed to 127.0.0.1. Only the port numbers can be set.
- The Bridge TLS certificate is pinned on first use; a changed certificate is
  refused until it is reset in Settings.
- Mailboxes are opened read-only (EXAMINE + BODY.PEEK), so reading never
  changes flags, moves or deletes mail.
- Sending is refused unless sending is turned on in the config file.
- Attachments are only ever written to disk, never opened or run.
"""
import base64
import email
import email.header
import email.policy
import email.utils
import hashlib
import imaplib
import json
import os
import re
import smtplib
import socket
import ssl
import subprocess
import sys
from email.message import EmailMessage

VERSION = 1
HOST = "127.0.0.1"
SERVICE = "symbiote-mail"
CONF_DIR = os.path.expanduser("~/.config/symbiote-mail")
CONF = os.path.join(CONF_DIR, "config.json")
SAVE_DIR = os.path.expanduser("~/Downloads/Mail attachments")
MAX_MSG = 30 * 1024 * 1024
MAX_INLINE = 2 * 1024 * 1024
INLINE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp"}
ADDR = re.compile(r"^[^@\s<>\"',;:\\()\[\]]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
DEFAULTS = {"user": "", "imap_port": 1143, "smtp_port": 1025,
            "security": "starttls", "pin_imap": "", "pin_smtp": "",
            "send_enabled": False}
_password = None


class Fail(Exception):
    pass


# ---------- config ----------
def load_conf():
    c = dict(DEFAULTS)
    try:
        with open(CONF) as f:
            c.update({k: v for k, v in json.load(f).items() if k in DEFAULTS})
    except FileNotFoundError:
        pass
    except Exception as e:
        raise Fail("Settings file is unreadable: %s" % e)
    return c


def save_conf(c):
    os.makedirs(CONF_DIR, mode=0o700, exist_ok=True)
    tmp = CONF + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(c, f, indent=1)
    os.replace(tmp, CONF)


def set_conf(args):
    c = load_conf()
    if "user" in args:
        u = str(args["user"]).strip()
        if u and not ADDR.match(u):
            raise Fail("That doesn't look like an email address.")
        c["user"] = u
    for k in ("imap_port", "smtp_port"):
        if k in args:
            p = int(args[k])
            if not 1 <= p <= 65535:
                raise Fail("Port must be between 1 and 65535.")
            c[k] = p
    if "security" in args:
        if args["security"] not in ("starttls", "ssl"):
            raise Fail("Security must be starttls or ssl.")
        c["security"] = args["security"]
    if "send_enabled" in args:
        c["send_enabled"] = bool(args["send_enabled"])
    if args.get("reset_pins"):
        c["pin_imap"] = c["pin_smtp"] = ""
    save_conf(c)
    return public_conf(c)


def public_conf(c):
    return {k: c[k] for k in DEFAULTS}


# ---------- keyring ----------
def password(c):
    global _password
    if _password:
        return _password
    if not c["user"]:
        raise Fail("Add your Bridge email address in Settings first.")
    try:
        r = subprocess.run(["secret-tool", "lookup", "service", SERVICE,
                            "account", c["user"]], capture_output=True,
                           text=True, timeout=20)
    except FileNotFoundError:
        raise Fail("NOKEYRING: secret-tool is not installed.")
    if r.returncode != 0 or not r.stdout:
        raise Fail("NOPASSWORD: No Bridge password is saved in the keyring yet.")
    _password = r.stdout.rstrip("\n")
    return _password


# ---------- TLS pinning ----------
def tls_ctx():
    # Bridge uses its own self-signed certificate, so chain checks can't
    # pass; the certificate is pinned by fingerprint instead (see pin()).
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    return ctx


def pin(c, key, sslsock):
    der = sslsock.getpeercert(binary_form=True)
    fp = hashlib.sha256(der).hexdigest()
    if not c[key]:
        c[key] = fp
        save_conf(c)
    elif c[key] != fp:
        raise Fail("CERTCHANGED: Bridge's certificate changed since the first "
                   "connection. If you reinstalled or reset Bridge, reset the "
                   "pinned certificates in Settings; otherwise don't connect.")
    return fp


# ---------- IMAP ----------
_imap = None


def imap(c):
    global _imap
    if _imap is not None:
        try:
            _imap.noop()
            return _imap
        except Exception:
            _imap = None
    try:
        if c["security"] == "ssl":
            m = imaplib.IMAP4_SSL(HOST, c["imap_port"], ssl_context=tls_ctx(), timeout=30)
        else:
            m = imaplib.IMAP4(HOST, c["imap_port"], timeout=30)
            m.starttls(ssl_context=tls_ctx())
    except (ConnectionRefusedError, socket.timeout, OSError) as e:
        raise Fail("NOBRIDGE: Can't reach Bridge on 127.0.0.1:%s (%s). Is Proton "
                   "Mail Bridge running?" % (c["imap_port"], e))
    pin(c, "pin_imap", m.sock)
    try:
        m.login(c["user"], password(c))
    except imaplib.IMAP4.error:
        raise Fail("LOGIN: Bridge refused the login. Use the mailbox password "
                   "shown in Bridge, not your Proton account password.")
    _imap = m
    return m


def q(name):
    return '"' + name.replace("\\", "\\\\").replace('"', '\\"') + '"'


def folders(c):
    m = imap(c)
    typ, data = m.list()
    out = []
    for raw in data or []:
        line = raw.decode("utf-8", "replace") if isinstance(raw, bytes) else str(raw)
        mt = re.match(r'\((?P<f>[^)]*)\) (?P<d>"[^"]*"|NIL) (?P<n>.+)$', line)
        if not mt or "\\Noselect" in mt.group("f"):
            continue
        n = mt.group("n").strip()
        if n.startswith('"') and n.endswith('"'):
            n = n[1:-1].replace('\\"', '"').replace("\\\\", "\\")
        out.append(n)
    return out


def select_ro(m, folder):
    typ, data = m.select(q(folder), readonly=True)
    if typ != "OK":
        raise Fail("Can't open folder %s." % folder)


def dec(v):
    if v is None:
        return ""
    try:
        return str(email.header.make_header(email.header.decode_header(v)))
    except Exception:
        return str(v)


def criteria(f):
    """Turn a filter from the app into IMAP SEARCH keys. Searching is
    read-only: it never changes, moves or flags mail."""
    f = f or {}
    keys = []
    def text(v):
        v = str(v or "").strip()[:200]
        if not v:
            return None
        if not all(32 <= ord(ch) < 127 for ch in v):
            raise Fail("Filters can only match plain (unaccented) letters and symbols for now.")
        return q(v)
    if f.get("unread"):
        keys.append("UNSEEN")
    if f.get("flagged"):
        keys.append("FLAGGED")
    v = text(f.get("from"))
    if v:
        keys += ["FROM", v]
    v = text(f.get("subject"))
    if v:
        keys += ["SUBJECT", v]
    v = text(f.get("any"))
    if v:
        keys += ["OR", "FROM", v, "SUBJECT", v]
    days = f.get("days")
    if days:
        import datetime
        d = datetime.date.today() - datetime.timedelta(days=max(1, min(int(days), 3650)))
        keys += ["SINCE", d.strftime("%d-%b-%Y")]
    return keys or ["ALL"]


def list_msgs(c, folder, limit=50, before=None, filt=None):
    m = imap(c)
    select_ro(m, folder)
    typ, data = m.uid("search", None, *criteria(filt))
    if typ != "OK":
        raise Fail("Bridge couldn't run that filter.")
    uids = [int(x) for x in (data[0] or b"").split()]
    if before:
        uids = [u for u in uids if u < int(before)]
    uids = uids[-max(1, min(int(limit), 200)):]
    if not uids:
        return {"items": [], "more": False}
    typ, data = m.uid("fetch", ",".join(map(str, uids)),
                      "(UID FLAGS RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])")
    items = []
    for part in data:
        if not isinstance(part, tuple):
            continue
        meta = part[0].decode("ascii", "replace")
        uid = re.search(r"UID (\d+)", meta)
        if not uid:
            continue
        h = email.message_from_bytes(part[1], policy=email.policy.compat32)
        name, addr = email.utils.parseaddr(dec(h.get("From")))
        try:
            dt = email.utils.parsedate_to_datetime(h.get("Date")).isoformat()
        except Exception:
            dt = ""
        items.append({"uid": int(uid.group(1)), "from": name or addr,
                      "addr": addr, "subject": dec(h.get("Subject")),
                      "date": dt, "seen": "\\Seen" in meta})
    items.sort(key=lambda x: x["uid"], reverse=True)
    return {"items": items, "more": len(uids) >= int(limit)}


def fetch_raw(c, folder, uid):
    m = imap(c)
    select_ro(m, folder)
    typ, data = m.uid("fetch", str(int(uid)), "(RFC822.SIZE)")
    sz = re.search(rb"RFC822.SIZE (\d+)", data[0] or b"") if data and data[0] else None
    if sz and int(sz.group(1)) > MAX_MSG:
        raise Fail("This message is larger than 30 MB; open it in Proton instead.")
    typ, data = m.uid("fetch", str(int(uid)), "(BODY.PEEK[])")
    for part in data or []:
        if isinstance(part, tuple):
            return part[1]
    raise Fail("Message not found. It may have been moved.")


def attachments(msg):
    out = []
    for i, p in enumerate(msg.walk()):
        if p.is_multipart():
            continue
        disp = p.get_content_disposition()
        name = p.get_filename()
        if disp == "attachment" or (name and disp != "inline"):
            out.append((i, p))
        elif disp == "inline" and name and p.get_content_type() not in INLINE_TYPES:
            out.append((i, p))
    return out


def get_msg(c, folder, uid):
    raw = fetch_raw(c, folder, uid)
    msg = email.message_from_bytes(raw, policy=email.policy.default)
    text = html = None
    for p in msg.walk():
        if p.is_multipart() or p.get_content_disposition() == "attachment":
            continue
        ct = p.get_content_type()
        try:
            if ct == "text/plain" and text is None:
                text = p.get_content()
            elif ct == "text/html" and html is None:
                html = p.get_content()
        except Exception:
            pass
    cid = {}
    for p in msg.walk():
        if p.is_multipart():
            continue
        ct = p.get_content_type()
        c_id = (p.get("Content-ID") or "").strip().strip("<>")
        if c_id and ct in INLINE_TYPES:
            data = p.get_payload(decode=True) or b""
            if len(data) <= MAX_INLINE:
                cid[c_id] = "data:%s;base64,%s" % (ct, base64.b64encode(data).decode())
    atts = []
    for i, p in attachments(msg):
        data = p.get_payload(decode=True) or b""
        atts.append({"idx": i, "name": safe_name(p.get_filename() or "attachment"),
                     "type": p.get_content_type(), "size": len(data)})

    def addrs(h):
        return [{"name": n, "addr": a} for n, a in
                email.utils.getaddresses([str(x) for x in msg.get_all(h, [])]) if a]
    try:
        dt = email.utils.parsedate_to_datetime(msg.get("Date")).isoformat()
    except Exception:
        dt = ""
    return {"uid": int(uid), "subject": str(msg.get("Subject", "")),
            "from": addrs("From"), "to": addrs("To"), "cc": addrs("Cc"),
            "reply_to": addrs("Reply-To"), "date": dt,
            "message_id": str(msg.get("Message-ID", "")),
            "references": str(msg.get("References", "")),
            "text": text, "html": html, "cid": cid, "attachments": atts}


def safe_name(n):
    n = os.path.basename(str(n).replace("\\", "/"))
    n = re.sub(r"[\x00-\x1f/]", "_", n).strip(". ") or "attachment"
    return n[:150]


def save_att(c, folder, uid, idx):
    msg = email.message_from_bytes(fetch_raw(c, folder, uid), policy=email.policy.default)
    for i, p in attachments(msg):
        if i == int(idx):
            os.makedirs(SAVE_DIR, mode=0o700, exist_ok=True)
            base = safe_name(p.get_filename() or "attachment")
            stem, ext = os.path.splitext(base)
            path = os.path.join(SAVE_DIR, base)
            k = 1
            while os.path.exists(path):
                path = os.path.join(SAVE_DIR, "%s (%d)%s" % (stem, k, ext))
                k += 1
            # 0600 and no execute bit, whatever the file claims to be.
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(p.get_payload(decode=True) or b"")
            return {"path": path}
    raise Fail("Attachment not found.")


# ---------- SMTP ----------
def clean_addrs(lst, label):
    out = []
    for a in lst or []:
        a = str(a).strip()
        if not a:
            continue
        if "\r" in a or "\n" in a or not ADDR.match(a):
            raise Fail("%s address isn't valid: %s" % (label, a[:80]))
        out.append(a)
    return out


def one_line(s, n=998):
    s = str(s or "")
    if "\r" in s or "\n" in s:
        raise Fail("Header values can't contain line breaks.")
    return s[:n]


def build(c, args):
    to = clean_addrs(args.get("to"), "To")
    cc = clean_addrs(args.get("cc"), "Cc")
    if not to:
        raise Fail("Add at least one recipient.")
    if len(to) + len(cc) > 20:
        raise Fail("More than 20 recipients; send from Proton instead.")
    msg = EmailMessage()
    msg["From"] = c["user"]
    msg["To"] = ", ".join(to)
    if cc:
        msg["Cc"] = ", ".join(cc)
    msg["Subject"] = one_line(args.get("subject"))
    msg["Date"] = email.utils.formatdate(localtime=True)
    msg["Message-ID"] = email.utils.make_msgid(domain=c["user"].split("@")[-1])
    irt = one_line(args.get("in_reply_to"))
    if irt:
        msg["In-Reply-To"] = irt
        refs = one_line(args.get("references"))
        msg["References"] = (refs + " " + irt).strip()
    msg.set_content(str(args.get("body") or ""))
    return msg, to + cc


def send(c, args):
    if not c["send_enabled"]:
        raise Fail("SENDOFF: Sending is turned off. Turn it on in Settings first.")
    if args.get("confirmed") is not True:
        raise Fail("Sending needs your confirmation in the app.")
    msg, rcpts = build(c, args)
    try:
        if c["security"] == "ssl":
            s = smtplib.SMTP_SSL(HOST, c["smtp_port"], context=tls_ctx(), timeout=60)
        else:
            s = smtplib.SMTP(HOST, c["smtp_port"], timeout=60)
            s.starttls(context=tls_ctx())
    except (ConnectionRefusedError, socket.timeout, OSError) as e:
        raise Fail("NOBRIDGE: Can't reach Bridge on 127.0.0.1:%s (%s)." % (c["smtp_port"], e))
    try:
        pin(c, "pin_smtp", s.sock)
        s.login(c["user"], password(c))
        s.send_message(msg, from_addr=c["user"], to_addrs=rcpts)
    except smtplib.SMTPAuthenticationError:
        raise Fail("LOGIN: Bridge refused the login.")
    finally:
        try:
            s.quit()
        except Exception:
            pass
    return {"sent": True, "to": rcpts, "message_id": msg["Message-ID"]}


# ---------- status ----------
def status(c):
    out = {"version": VERSION, "conf": public_conf(c), "keyring": True,
           "password": False, "bridge": False, "error": ""}
    try:
        password(c)
        out["password"] = True
        imap(c)
        out["bridge"] = True
    except Fail as e:
        msg = str(e)
        if msg.startswith("NOKEYRING"):
            out["keyring"] = False
        out["error"] = msg
    return out


def forget():
    global _password, _imap
    _password = None
    if _imap is not None:
        try:
            _imap.logout()
        except Exception:
            pass
    _imap = None


def handle(req):
    cmd = req.get("cmd")
    a = req.get("args") or {}
    if cmd == "status":
        return status(load_conf())
    if cmd == "set_config":
        forget()
        return set_conf(a)
    if cmd == "forget":
        forget()
        return {"ok": True}
    c = load_conf()
    if cmd == "folders":
        return folders(c)
    if cmd == "list":
        return list_msgs(c, str(a.get("folder") or "INBOX"), a.get("limit", 50), a.get("before"),
                         a.get("filter") if isinstance(a.get("filter"), dict) else None)
    if cmd == "get":
        return get_msg(c, str(a.get("folder") or "INBOX"), a["uid"])
    if cmd == "save_attachment":
        return save_att(c, str(a.get("folder") or "INBOX"), a["uid"], a["idx"])
    if cmd == "send":
        return send(c, a)
    raise Fail("Unknown command.")


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        rid = None
        try:
            req = json.loads(line)
            rid = req.get("id")
            res = {"id": rid, "ok": True, "result": handle(req)}
        except Fail as e:
            res = {"id": rid, "ok": False, "error": str(e)}
        except Exception as e:
            res = {"id": rid, "ok": False, "error": "%s: %s" % (type(e).__name__, e)}
        sys.stdout.write(json.dumps(res) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
