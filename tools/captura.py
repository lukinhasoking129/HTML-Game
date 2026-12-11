"""Captura de tela do jogo num Edge sem janela, para provar que ele abre e desenha.

Uso: python tools/captura.py [saida.png] [--ms 4000] [--largura 1280] [--altura 720]
Sobe um servidor local só durante a captura (módulos ES não abrem por file://).
"""
import argparse, functools, http.server, subprocess, sys, threading
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")


class Silencioso(http.server.SimpleHTTPRequestHandler):
    moldura = b""

    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path != "/__moldura.html":
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(self.moldura)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("saida", nargs="?", default=str(RAIZ / "tools" / "captura.png"))
    ap.add_argument("--ms", type=int, default=4000, help="tempo de jogo antes da foto")
    ap.add_argument("--largura", type=int, default=1280)
    ap.add_argument("--altura", type=int, default=720)
    a = ap.parse_args()
    if not EDGE.exists():
        sys.exit(f"Edge não encontrado em {EDGE}")
    # O Edge headless não desenha abaixo de ~500 px de largura e rouba altura da janela:
    # o jogo roda num iframe do tamanho exato e a foto é cortada nele depois.
    Silencioso.moldura = (f'<body style="margin:0;background:#000"><iframe src="index.html" '
                          f'style="border:0;display:block;width:{a.largura}px;height:{a.altura}px"></iframe>').encode()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Silencioso, directory=str(RAIZ)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/__moldura.html"
    saida = Path(a.saida).resolve()
    saida.unlink(missing_ok=True)
    try:
        subprocess.run([str(EDGE), "--headless=new", "--disable-gpu", "--mute-audio", "--hide-scrollbars",
                        f"--window-size={max(a.largura, 800)},{a.altura + 300}", f"--virtual-time-budget={a.ms}",
                        f"--screenshot={saida}", url], capture_output=True, timeout=60)
    finally:
        srv.shutdown()
    if not saida.exists() or saida.stat().st_size == 0:
        sys.exit("a captura não foi gerada")
    from PIL import Image
    with Image.open(saida) as img:
        img.crop((0, 0, a.largura, a.altura)).save(saida)
    print(f"captura: {saida} ({saida.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
