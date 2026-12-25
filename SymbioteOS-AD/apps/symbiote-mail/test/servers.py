#!/usr/bin/env python3
"""Starts four mail servers on this computer with made-up mail, then waits. For tests only.

"bridge": Gluon (Proton Mail Bridge's own mail library) and an SMTP sink, both with a self-made certificate.
"mail":   Dovecot and an SMTP sink, both with a certificate from a test authority.
Usage: servers.py WORK_FOLDER GLUON_PROGRAM   (needs dovecot-imapd, openssl and aiosmtpd)
"""
import base64, imaplib, json, os, shutil, socket, ssl, subprocess, sys, tempfile, time
from email.message import EmailMessage
from email.utils import format_datetime
from datetime import datetime, timedelta, timezone
from aiosmtpd.controller import Controller
from aiosmtpd.smtp import AuthResult

work, gluon = os.path.realpath(sys.argv[1]), os.path.realpath(sys.argv[2])
run = lambda *a: subprocess.run(a, check=True, capture_output=True)
at = lambda *p: os.path.join(work, *p)
def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC")
ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//test//EN\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:reef-1@example.org\r\nDTSTAMP:20261224T100000Z\r\nDTSTART:20270105T170000Z\r\nDTEND:20270105T173000Z\r\nSUMMARY:Reef survey planning\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"

def letters():
    now = datetime.now(timezone.utc).replace(microsecond=0)
    def new(sender, subject, ago, body):
        m = EmailMessage()
        m["From"], m["To"], m["Subject"], m["Date"] = sender, "Remora <remora@example.com>", subject, format_datetime(now - timedelta(hours=ago))
        m["Message-ID"] = f"<{abs(hash((sender, subject)))}@example.org>"
        m.set_content(body)
        return m
    out = [new("Harbor Newsletter <news@harbor.example>", f"Tide table, week {i}", 24 * (70 - i), f"Tides for week {i}.\n") for i in range(1, 58)]
    m = new("Maya Okafor <maya@reef.example>", "Invitation: Reef survey planning", 30, "Can you make it on January 5?\n")
    m.add_alternative("<p>Can you make it on <b>January 5</b>?</p>", subtype="html")
    m.get_payload().append(part := EmailMessage()); part.set_content(ICS, subtype="calendar", params={"method": "REQUEST"})
    out.append(m)
    m = new("Søren Ærø <soren@ferry.example>", "Færgen er forsinket ⛴", 26, "Hej! Færgen er 20 minutter forsinket.\n")
    m["Cc"] = "Crew <crew@ferry.example>, maya@reef.example"
    out.append(m)
    m = new("Print Shop <orders@print.example>", "Your sticker proof is ready", 20, "The proof is attached.\n")
    m.add_attachment(b"%PDF-1.4 made-up proof" + b"x" * 60000, maintype="application", subtype="pdf", filename="Sticker proof ✓.pdf")
    m.add_attachment(b"MZ not really", maintype="application", subtype="octet-stream", filename="../../viewer.exe")
    out.append(m)
    m = new("Harbor Market <offers@market.example>", "Fresh this week at the harbor", 5, "See the web version.\n")
    m.add_alternative("""<html><head><style>.b{background:url(https://track.example/bg.png);color:#14506b}@import url(https://track.example/a.css);</style><script>parent.document.title='HACKED'</script><meta http-equiv="refresh" content="0;url=https://track.example/"></head>
<body onload="parent.document.title='HACKED'" style="margin:0"><table width="640" style="font-family:Georgia,serif"><tr><td class="b" style="padding:24px"><h1>Fresh this week</h1>
<p>Mussels, kelp and warm bread, Saturday from 8:00.</p><img src="cid:logo@market" width="80" height="80" alt="Harbor Market"><img src="https://track.example/open.gif?id=1" width="1" height="1"><img src="https://pictures.example/mussels.png" width="400" height="200" alt="Mussels">
<p><a href="https://evil.example/login">www.harbormarket.example</a> <a href="javascript:parent.document.title='HACKED'">odd</a> <a href="mailto:orders@market.example?subject=Order">Write to us</a></p>
<form action="https://evil.example"><input name="password"><button>Sign in</button></form><iframe src="https://track.example/"></iframe><svg><a href="https://x.example"><text>x</text></a></svg></td></tr></table></body></html>""", subtype="html")
    m.get_payload()[1].add_related(PNG, "image", "png", cid="<logo@market>")
    out.append(m)
    m = new("Ada Lin <ada@tidepool.example>", "Saturday dive plan", 1, "Hi,\n\nMeet at the north pier at 7:30 on Saturday. Bring the spare tank and the camera housing.\n\nThe water should be 9 degrees, so pack the thick gloves.\n\nAda\n")
    out.append(m)
    raw = [x.as_bytes() for x in out]
    raw.append(b"From: broken@example.org\r\nDate: Thu, 24 Dec 2026 01:00:00 +0000\r\nSubject: =?utf-8?b?bm90IGJyb2tlbg==?= \xe2\x80\xae end\r\nContent-Type: text/plain; charset=no-such-set\r\nContent-Transfer-Encoding: bogus\r\n\r\ncaf\xc3\xa9\r\n")
    return raw

def seed(server, port, user, password, starttls):
    ctx = ssl._create_unverified_context()
    for _ in range(100):
        try:
            m = imaplib.IMAP4(server, port) if starttls else imaplib.IMAP4_SSL(server, port, ssl_context=ctx); break
        except OSError: time.sleep(.1)
    if starttls: m.starttls(ctx)
    m.login(user, password)
    for box in ("Sent", "Trash", "Archive", "Drafts", "Folders/Reef log"): m.create(f'"{box}"')
    raw = letters()
    for i, r in enumerate(raw):
        ok, why = m.append("INBOX", r"(\Seen)" if i < 57 or i == 59 else None, None, r)
        assert ok == "OK", why
    m.select("INBOX"); m.store(str(len(raw) - 3), "+FLAGS", r"(\Flagged)")
    m.logout()

class Sink:
    def __init__(self, box): self.box, self.n = box, 0
    async def handle_RCPT(self, server, session, envelope, address, options):
        if address.startswith("refused@"): return "550 No such person here"
        envelope.rcpt_tos.append(address); return "250 OK"
    async def handle_DATA(self, server, session, envelope):
        self.n += 1
        with open(at(self.box, f"{self.n}.json"), "w") as f: json.dump({"to": envelope.rcpt_tos, "helo": session.host_name, "raw": envelope.content.decode("latin-1")}, f)
        if any(a.startswith("drop@") for a in envelope.rcpt_tos): server.transport.abort()
        return "250 Kept"

def sink(box, user, password, cert, implicit):
    os.makedirs(at(box))
    ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH); ctx.load_cert_chain(at(cert + ".crt"), at(cert + ".key"))
    auth = lambda server, session, envelope, how, data: AuthResult(success=(data.login.decode(), data.password.decode()) == (user, password))
    c = Controller(Sink(box), hostname="127.0.0.1", port=port(), authenticator=auth, auth_required=True, auth_require_tls=not implicit, **({"ssl_context": ctx} if implicit else {"tls_context": ctx, "require_starttls": True}))
    c.start(); return c.port

run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "9", "-subj", "/CN=127.0.0.1/O=Proton AG", "-keyout", at("bridge.key"), "-out", at("bridge.crt"))
run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "9", "-subj", "/CN=Test authority", "-keyout", at("ca.key"), "-out", at("ca.crt"))
run("openssl", "req", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=localhost", "-keyout", at("mail.key"), "-out", at("mail.csr"))
with open(at("ext"), "w") as f: f.write("subjectAltName=DNS:localhost")
run("openssl", "x509", "-req", "-days", "9", "-in", at("mail.csr"), "-CA", at("ca.crt"), "-CAkey", at("ca.key"), "-CAcreateserial", "-extfile", at("ext"), "-out", at("mail.crt"))

bridge_imap, mail_imap = port(), port()
dove = tempfile.mkdtemp(prefix="dove", dir="/tmp")  # its sockets need a short path, and its mail a folder that "nobody" can reach
os.chmod(dove, 0o755)
os.makedirs(at("gluon")); os.makedirs(f"{dove}/boxes")
children = [subprocess.Popen([gluon, at("bridge.crt"), at("bridge.key"), at("gluon"), str(bridge_imap)], stdout=subprocess.DEVNULL, stderr=open(at("gluon.log"), "w"))]
subprocess.run(["chown", "-R", "nobody:nogroup", f"{dove}/boxes"], check=False)
with open(at("dovecot.conf"), "w") as f: f.write(f"""
protocols = imap
listen = 127.0.0.1
base_dir = {dove}
log_path = {at('dovecot.log')}
ssl = required
ssl_cert = <{at('mail.crt')}
ssl_key = <{at('mail.key')}
mail_location = maildir:{dove}/boxes/%u:LAYOUT=fs
first_valid_uid = 1
first_valid_gid = 1
passdb {{
  driver = static
  args = password=mail-pass
}}
userdb {{
  driver = static
  args = uid=nobody gid=nogroup home={dove}/boxes/%u
}}
namespace inbox {{
  inbox = yes
  separator = /
  mailbox Sent {{
    special_use = \\Sent
  }}
  mailbox Trash {{
    special_use = \\Trash
  }}
  mailbox Archive {{
    special_use = \\Archive
  }}
}}
service imap-login {{
  inet_listener imap {{
    port = 0
  }}
  inet_listener imaps {{
    port = {mail_imap}
    ssl = yes
  }}
}}
""")
children.append(subprocess.Popen(["dovecot", "-F", "-c", at("dovecot.conf")]))
try:
    bridge_smtp = sink("bridge-sent", "remora@example.com", "bridge-pass", "bridge", False)
    mail_smtp = sink("mail-sent", "remora@example.com", "mail-pass", "mail", True)
    seed("127.0.0.1", bridge_imap, "remora@example.com", "bridge-pass", True)
    seed("127.0.0.1", mail_imap, "remora@example.com", "mail-pass", False)
    print(json.dumps({"bridgeImap": bridge_imap, "bridgeSmtp": bridge_smtp, "mailImap": mail_imap, "mailSmtp": mail_smtp, "work": work}), flush=True)
    sys.stdin.read()  # until the test closes it
finally:
    for c in children: c.terminate()
    for c in children:
        try: c.wait(3)
        except subprocess.TimeoutExpired: c.kill()
    shutil.rmtree(dove, ignore_errors=True)
    os._exit(0)  # the mail sinks have threads that would wait forever
