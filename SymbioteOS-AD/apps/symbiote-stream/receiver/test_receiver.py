"""Runs the receiver beside a stand-in for Jellyfin:  python3 -B -m unittest test_receiver.py"""
import http.client, http.server, json, os, pathlib, subprocess, sys, tempfile, threading, time, unittest

HERE = pathlib.Path(__file__).parent
ADMIN, VIEWER = "a" * 32, "b" * 32
told = []


class Jellyfin(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        login = self.headers["Authorization"]
        user = {"Policy": {"IsAdministrator": ADMIN in login}} if ADMIN in login or VIEWER in login else None
        self.send_response(200 if user else 401)
        self.end_headers()
        self.wfile.write(json.dumps(user).encode())

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        told.append(body["Updates"][0]["Path"] if body else self.path)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *_):
        pass


def free_port():
    with http.server.HTTPServer(("127.0.0.1", 0), Jellyfin) as s:
        return s.server_address[1]


class Receiver(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.media = pathlib.Path(cls.folder.name, "media")
        for name in ("Movies", "Home Videos", ".hidden"):
            (cls.media / name).mkdir(parents=True)
        (cls.media / "link").symlink_to(cls.folder.name)
        (cls.media / "Movies" / ".symbiote-stream-old.part").write_text("cut off")
        cls.jellyfin = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Jellyfin)
        threading.Thread(target=cls.jellyfin.serve_forever, daemon=True).start()
        cls.port = free_port()
        cls.program = subprocess.Popen(
            [sys.executable, HERE / "symbiote-lamprey-receiver.py", "serve", "--media", cls.media, "--port", str(cls.port),
             "--jellyfin", f"http://127.0.0.1:{cls.jellyfin.server_address[1]}"], stdout=subprocess.PIPE, text=True)
        cls.program.stdout.readline()

    @classmethod
    def tearDownClass(cls):
        cls.program.kill()
        cls.program.communicate()
        cls.jellyfin.shutdown()
        cls.jellyfin.server_close()
        cls.folder.cleanup()

    def ask(self, method, path, body=None, token=ADMIN, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        c.request(method, path, body, {**({"Authorization": f'MediaBrowser Token="{token}"'} if token else {}), **(headers or {})})
        answer = c.getresponse()
        result = answer.status, json.loads(answer.read())
        c.close()
        return result

    def files(self):
        return sorted(str(p.relative_to(self.media)) for p in self.media.rglob("*") if p.is_file())

    def test_who_may_send(self):
        self.assertEqual(self.ask("GET", "/", token=None)[1]["name"], "symbiote-stream-receiver")
        for token, status in ((None, 401), ("c" * 32, 401), ('x"\r\ny', 401), (VIEWER, 403)):
            if token and "\r" in token:
                token = 'x" , y="'
            self.assertEqual(self.ask("GET", "/folders", token=token)[0], status)
            self.assertEqual(self.ask("PUT", "/files/Movies/no.mp4", b"x", token=token)[0], status)
        self.assertNotIn("Movies/no.mp4", self.files())

    def test_folders(self):
        self.assertEqual(self.ask("GET", "/folders"), (200, {"folders": ["Home Videos", "Movies"]}))

    def test_saves_and_tells_jellyfin(self):
        data = os.urandom(3_000_000)
        self.assertEqual(self.ask("PUT", "/files/Home%20Videos/Caf%C3%A9%20%26%20more.MP4", data),
                         (201, {"folder": "Home Videos", "name": "Café & more.mp4"}))
        self.assertEqual((self.media / "Home Videos" / "Café & more.mp4").read_bytes(), data)
        self.assertEqual(told[-2:], ["/media/Home Videos/Café & more.mp4", "/Library/Refresh"])
        self.ask("PUT", "/files/Home%20Videos/second.mp4", data)
        self.assertEqual(told[-1], "/media/Home Videos/second.mp4")  # no full scan this time

    def test_never_replaces(self):
        names = [self.ask("PUT", "/files/Movies/twice.mp4", b)[1]["name"] for b in (b"one", b"two", b"one", b"two")]
        self.assertEqual(names, ["twice.mp4", "twice (2).mp4", "twice.mp4", "twice (2).mp4"])
        self.assertEqual((self.media / "Movies" / "twice.mp4").read_bytes(), b"one")

    def test_stays_in_its_folders(self):
        before = self.files()
        for path, status in (("/files/../x.mp4", 404), ("/files/%2e%2e/x.mp4", 404), ("/files/link/x.mp4", 404),
                             ("/files/.hidden/x.mp4", 404), ("/files//x.mp4", 404), ("/files/Movies/a/x.mp4", 404),
                             ("/files/Movies/run.sh", 415), ("/files/Movies/.mp4", 415), ("/files/Movies/", 415),
                             ("/files/Movies/%2e%2e", 415), ("/other", 404)):
            self.assertEqual(self.ask("PUT", path, b"x")[0], status, path)
        self.assertEqual(self.files(), before)
        name = self.ask("PUT", "/files/Movies/..%2F..%2Fup%00.mp4", b"x")[1]["name"]
        self.assertTrue((self.media / "Movies" / name).is_file())
        self.assertNotIn("/", name)
        self.assertLess(len(self.ask("PUT", "/files/Movies/" + "%C3%A9" * 300 + ".mp4", b"x")[1]["name"].encode()), 255)

    def test_size(self):
        self.assertEqual(self.ask("PUT", "/files/Movies/huge.mp4", headers={"Content-Length": "999999999999999"})[0], 507)
        self.assertEqual(self.ask("PUT", "/files/Movies/none.mp4", b"")[0], 411)

    def test_cut_off_leaves_nothing(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        c.putrequest("PUT", "/files/Movies/half.mp4")
        c.putheader("Authorization", f'MediaBrowser Token="{ADMIN}"')
        c.putheader("Content-Length", "1000")
        c.endheaders(b"only this")
        time.sleep(0.5)
        self.assertTrue([f for f in self.files() if f.endswith(".part")])
        c.close()
        time.sleep(0.5)
        self.assertFalse([f for f in self.files() if f.endswith(".part") or "half" in f])

    def test_only_private_addresses(self):
        for address in ("0.0.0.0", "192.168.1.5", "8.8.8.8"):
            done = subprocess.run([sys.executable, HERE / "symbiote-lamprey-receiver.py", "serve", "--media", self.media,
                                   "--address", address], capture_output=True, text=True, timeout=20, check=False)
            self.assertEqual(done.returncode, 1, address)


if __name__ == "__main__":
    unittest.main()
