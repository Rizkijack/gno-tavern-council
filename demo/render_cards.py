"""Render the demo's title and outro cards to 1920x1080 PNGs via headless Chrome.

The HTML cards are the source of truth; this script exists so the PNGs in
demo/shots can be regenerated from the repo instead of being unexplained
binaries. Uses CDP over the DevTools websocket (stdlib + websocket module).
"""
import base64
import json
import os
import subprocess
import tempfile
import time
import urllib.request

import websocket

CHROME = r"C:/Program Files/Google/Chrome/Application/chrome.exe"
PORT = 9347
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots")


def http_json(path, method="GET"):
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", method=method)
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())


class CDP:
    def __init__(self, ws_url):
        self.ws = websocket.create_connection(ws_url, timeout=60)
        self.n = 0

    def call(self, method, **params):
        self.n += 1
        mid = self.n
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})


def render(html_name, out_name):
    path = os.path.join(HERE, html_name)
    url = "file:///" + path.replace("\\", "/")
    profile = tempfile.mkdtemp(prefix="gnome-card-")
    proc = subprocess.Popen(
        [CHROME, "--headless=new", "--disable-gpu", "--no-first-run",
         "--no-default-browser-check", "--hide-scrollbars",
         "--force-device-scale-factor=1", f"--user-data-dir={profile}",
         "--window-size=1920,1080", f"--remote-debugging-port={PORT}", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(80):
            try:
                http_json("/json/version")
                break
            except Exception:
                time.sleep(0.25)
        target = http_json("/json/new?about:blank", method="PUT")
        cdp = CDP(target["webSocketDebuggerUrl"])
        cdp.call("Page.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", width=1920, height=1080,
                 deviceScaleFactor=1, mobile=False)
        cdp.call("Page.navigate", url=url)
        time.sleep(2.5)
        doc_h = cdp.call("Runtime.evaluate", expression="document.body.scrollHeight",
                         returnByValue=True)["result"].get("value")
        print(f"{html_name}: body height {doc_h}")
        shot = cdp.call("Page.captureScreenshot", format="png",
                        captureBeyondViewport=False)
        out = os.path.join(SHOTS, out_name)
        with open(out, "wb") as fh:
            fh.write(base64.b64decode(shot["data"]))
        print("wrote", out)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        subprocess.run(["cmd", "/c", "rmdir", "/s", "/q", profile], capture_output=True)


if __name__ == "__main__":
    os.makedirs(SHOTS, exist_ok=True)
    render("title.html", "title.png")
    render("outro.html", "outro.png")
