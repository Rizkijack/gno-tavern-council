"""Capture precise element crops from the live Tavern Hall dashboard via CDP.

Launches one headless Chrome, reads element rects with Runtime.evaluate, and
saves clipped screenshots at full resolution. No third-party packages: only
stdlib + the `websocket` module already present on this machine.
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

CHROME = r"C:/Program Files/Google/Chrome/Application/chrome.exe"
PORT = 9333
OUT = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(OUT, "shots")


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

    def close(self):
        self.ws.close()


def wait_ready(cdp, probe):
    for _ in range(60):
        try:
            val = cdp.call(
                "Runtime.evaluate",
                expression=f"(function(){{try{{return {probe}}}catch(e){{return ''}}}})()",
                returnByValue=True,
            )["result"].get("value")
        except Exception:
            val = ""
        if val:
            return val
        time.sleep(0.5)
    return ""


def capture(url, name, elements, viewport_h, scales=None):
    scales = scales or {}
    profile = tempfile.mkdtemp(prefix="gnome-cdp-")
    proc = subprocess.Popen(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            f"--user-data-dir={profile}",
            f"--window-size=1920,{viewport_h}",
            f"--remote-debugging-port={PORT}",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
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
        try:
            cdp.call("Page.enable")
            cdp.call("Page.navigate", url=url)
            wait_ready(cdp, "document.querySelector('#seats-count') && document.querySelector('#seats-count').textContent")
            time.sleep(3)

            rects = cdp.call(
                "Runtime.evaluate",
                expression="""(function(){
                    const ids = %s;
                    const out = {};
                    for (const id of ids) {
                        const el = document.getElementById(id);
                        if (!el) { out[id] = null; continue; }
                        const r = el.getBoundingClientRect();
                        out[id] = {x:r.x+window.scrollX, y:r.y+window.scrollY,
                                   w:r.width, h:r.height};
                    }
                    out.pageHeight = document.documentElement.scrollHeight;
                    return JSON.stringify(out);
                })()""" % json.dumps(elements),
                returnByValue=True,
            )["result"]["value"]
            rect_map = json.loads(rects)

            results = {}
            for el_id in elements:
                r = rect_map.get(el_id)
                if not r:
                    results[el_id] = None
                    continue
                pad_x = 28
                pad_y = 8
                x = max(0, r["x"] - pad_x)
                y = max(0, r["y"] - pad_y)
                w = min(1920 - x, r["w"] + pad_x * 2)
                h = min(rect_map["pageHeight"] - y, r["h"] + pad_y * 2)
                scale = scales.get(el_id, 1)
                shot = cdp.call(
                    "Page.captureScreenshot",
                    format="png",
                    captureBeyondViewport=True,
                    clip={"x": x, "y": y, "width": w, "height": h, "scale": scale},
                )
                import base64

                path = os.path.join(SHOTS, f"{name}-{el_id}.png")
                with open(path, "wb") as fh:
                    fh.write(base64.b64decode(shot["data"]))
                results[el_id] = {"path": path, "x": x, "y": y, "w": w, "h": h}
                print(f"{el_id}: {int(w)}x{int(h)} -> {path}")
            return {"target": name, "pageHeight": rect_map["pageHeight"], "elements": results}
        finally:
            cdp.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        subprocess.run(["cmd", "/c", "rmdir", "/s", "/q", profile], capture_output=True)


if __name__ == "__main__":
    os.makedirs(SHOTS, exist_ok=True)
    plan = [
        ("http://127.0.0.1:5173/?realm=hall", "hall", ["strongbox", "seats", "proposals"], 2200,
         {"strongbox": 1.8, "seats": 1.75, "proposals": 1.75}),
        ("http://127.0.0.1:5173/?realm=civic", "civic", ["civic-block", "seats", "proposals"], 2600,
         {"civic-block": 1.75, "seats": 1.75, "proposals": 1.75}),
    ]
    manifest = []
    for url, name, ids, vh, scales in plan:
        manifest.append(capture(url, name, ids, vh, scales))
    with open(os.path.join(SHOTS, "rects.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print("manifest ->", os.path.join(SHOTS, "rects.json"))
    sys.exit(0)
