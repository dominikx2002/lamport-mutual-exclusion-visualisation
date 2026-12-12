import json
import sys
import threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from lamport import Simulation

WEB = Path(__file__).parent / "web"     # pliki strony (działa z dowolnego folderu)
sim = Simulation(5)
lock = threading.Lock()                 # jedno zapytanie naraz zmienia symulację


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def do_GET(self):
        url = urlparse(self.path)
        if not url.path.startswith("/api/"):
            super().do_GET()            # index.html, style.css, *.js
            return
        params = parse_qs(url.query)
        try:
            with lock:
                self.api(url.path, params)
                data = sim.to_json()
        except (KeyError, ValueError, IndexError):
            self.send_error(400, "Bad parameters")
            return
        self.send_json(data)

    def api(self, path, params):
        global sim
        if path == "/api/start":
            n = max(2, min(50, int(params["n"][0])))
            sim = Simulation(n)
        elif path == "/api/state":
            pass
        elif path == "/api/step":
            sim.step()
        elif path == "/api/request":
            sim.request(self.pid(params))
        elif path == "/api/kill":
            sim.kill(self.pid(params))
        else:
            raise KeyError(path)

    def pid(self, params):
        pid = int(params["pid"][0])
        if not 0 <= pid < len(sim.procs):
            raise IndexError(pid)
        return pid

    def send_json(self, data):
        text = json.dumps(data)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(text.encode())

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # zawsze świeże pliki po zmianach
        super().end_headers()

    def log_message(self, *args):
        pass                            # nie zaśmiecaj konsoli każdym zapytaniem


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"Otworz http://localhost:{port}   (zatrzymanie: Ctrl+C)", flush=True)
    ThreadingHTTPServer(("localhost", port), Handler).serve_forever()
