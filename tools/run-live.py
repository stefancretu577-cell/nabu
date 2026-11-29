#!/usr/bin/env python3
"""Runs browser tests in real time (camera, microphone, model downloads) in headless Chrome with fake media devices.
The test page posts its result to /result; this prints it and exits 0 on pass.
Usage: python3 tools/run-live.py safety-live-test.js [timeout_s]"""
import http.server, socketserver, subprocess, sys, threading, os, time, json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEST = sys.argv[1] if len(sys.argv) > 1 else "safety-live-test.js"
TIMEOUT = int(sys.argv[2]) if len(sys.argv) > 2 else 180
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
result = {}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
    def do_POST(self):
        if self.path == "/progress":
            n = int(self.headers.get("Content-Length", 0)); print("  …", self.rfile.read(n).decode()[:200], flush=True)
            self.send_response(200); self.end_headers(); return
        if self.path == "/result":
            n = int(self.headers.get("Content-Length", 0)); result.update(json.loads(self.rfile.read(n)))
            self.send_response(200); self.end_headers(); self.wfile.write(b"ok")
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 8798), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
flags = os.environ.get("CHROME_FLAGS", "").split()
p = subprocess.Popen([CHROME, *flags, "--headless=new", "--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                      "--autoplay-policy=no-user-gesture-required", f"--user-data-dir=/tmp/nabu-live-{os.getpid()}", "--remote-debugging-port=0",
                      f"http://localhost:8798/tools/test.html?t={TEST}&post=1{os.environ.get('EXTRA', '')}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
t0 = time.time()
while not result and time.time() - t0 < TIMEOUT: time.sleep(0.5)
p.kill(); srv.shutdown()
print(result.get("text", f"no result within {TIMEOUT} s"))
sys.exit(0 if result.get("pass") else 1)
