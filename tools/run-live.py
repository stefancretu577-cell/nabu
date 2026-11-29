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

# a still "room" for the fake camera: Chrome's default fake video is an animation that changes every second, which no
# real room does. A static picture (walls, a door, a bed, a lamp) makes the room-recognition check meaningful.
def room_y4m(path, w=320, h=240, frames=10):
    px = [[(70, 62, 90)] * w for _ in range(h)]                       # wall
    def box(x0, y0, x1, y1, c):
        for y in range(y0, y1):
            for x in range(x0, x1): px[y][x] = c
    box(0, 170, w, h, (120, 96, 72)); box(30, 40, 90, 170, (150, 120, 80)); box(200, 120, 300, 175, (200, 200, 215))
    box(230, 60, 250, 120, (240, 220, 140)); box(120, 30, 180, 80, (60, 120, 160))
    yp = bytearray(); up = bytearray(); vp = bytearray()
    for y in range(h):
        for x in range(w):
            r, g, b = px[y][x]; yp.append(int(0.299 * r + 0.587 * g + 0.114 * b))
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            r, g, b = px[y][x]; up.append(int(128 - 0.168736 * r - 0.331264 * g + 0.5 * b)); vp.append(int(128 + 0.5 * r - 0.418688 * g - 0.081312 * b))
    with open(path, "wb") as f:
        f.write(f"YUV4MPEG2 W{w} H{h} F15:1 Ip A1:1 C420jpeg\n".encode())
        for _ in range(frames): f.write(b"FRAME\n" + bytes(yp) + bytes(up) + bytes(vp))
Y4M = f"/tmp/nabu-room-{os.getpid()}.y4m"; room_y4m(Y4M); flags.append(f"--use-file-for-fake-video-capture={Y4M}")
p = subprocess.Popen([CHROME, *flags, "--headless=new", "--disable-gpu", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                      "--autoplay-policy=no-user-gesture-required", f"--user-data-dir=/tmp/nabu-live-{os.getpid()}", "--remote-debugging-port=0",
                      f"http://localhost:8798/tools/test.html?t={TEST}&post=1{os.environ.get('EXTRA', '')}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
t0 = time.time()
while not result and time.time() - t0 < TIMEOUT: time.sleep(0.5)
p.kill(); srv.shutdown()
print(result.get("text", f"no result within {TIMEOUT} s"))
sys.exit(0 if result.get("pass") else 1)
