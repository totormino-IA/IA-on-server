"""Agent local : expose les vraies stats de ton PC à Jarvis (RAM, CPU, disque, réseau).
Écoute uniquement sur 127.0.0.1, protégé par un jeton, CORS limité à ton site.
Lancement :  pip install fastapi uvicorn psutil
             set JARVIS_ORIGIN=https://ton-site.pages.dev   (PowerShell : $env:JARVIS_ORIGIN="...")
             python jarvis_agent.py
"""
import os, secrets, time, threading
from collections import defaultdict

import psutil, uvicorn
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

ORIGIN = os.environ.get("JARVIS_ORIGIN", "https://ton-site.pages.dev").rstrip("/")
TOKEN = os.environ.get("JARVIS_TOKEN") or secrets.token_urlsafe(16)

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=[ORIGIN], allow_methods=["GET"], allow_headers=["X-Token"])
psutil.cpu_percent(interval=None)
app.state.last = {"t": time.time(), "n": psutil.net_io_counters()}
app.state.last_lock = threading.Lock()

# Cache des processus pour limiter la fréquence de collecte
_process_cache = {"t": 0, "top": []}
process_cache_lock = threading.Lock()


@app.get("/stats")
def stats(x_token: str = Header("")):
    if not secrets.compare_digest(x_token, TOKEN):
        raise HTTPException(401)
    now, n = time.time(), psutil.net_io_counters()
    with app.state.last_lock:
        dt = max(now - app.state.last["t"], 0.001)
        up = (n.bytes_sent - app.state.last["n"].bytes_sent) / dt
        down = (n.bytes_recv - app.state.last["n"].bytes_recv) / dt
        app.state.last.update(t=now, n=n)
    vm, sw, d = psutil.virtual_memory(), psutil.swap_memory(), psutil.disk_usage(os.path.abspath(os.sep))
    # Utiliser le cache des processus, rafraîchir au maximum toutes les 5 secondes
    now_proc = time.time()
    with process_cache_lock:
        if now_proc - _process_cache["t"] > 5:
            per = defaultdict(int)
            for p in psutil.process_iter(["name", "memory_info"]):
                try:
                    info = p.info
                except (psutil.AccessDenied, psutil.NoSuchProcess):
                    continue
                if info["memory_info"]:
                    per[info["name"]] += info["memory_info"].rss
            _process_cache["top"] = sorted(per.items(), key=lambda x: -x[1])[:3]
            _process_cache["t"] = now_proc
        top = _process_cache["top"]
    return {"cpu": psutil.cpu_percent(interval=None), "cores": psutil.cpu_count(),
            "ram_used": vm.used, "ram_total": vm.total, "ram_pct": vm.percent,
            "swap_used": sw.used, "swap_total": sw.total, "swap_pct": sw.percent,
            "disk_used": d.used, "disk_total": d.total, "disk_pct": d.percent,
            "up": up, "down": down, "uptime": now - psutil.boot_time(), "top": top}


if __name__ == "__main__":
    print(f"\nOrigine autorisée : {ORIGIN}\n")
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")
