# Gera os SVGs de inimigo e o chao do HTML-Game no estilo "contorno recortado" da ficha.
# Cada parte = poligono de cor; o contorno preto e o mesmo poligono empurrado para fora
# com espessura variavel por vertice (0,5x a 1,5x), sem stroke.
import math, random, sys
from pathlib import Path

# uso: gerar_arte.py [pasta]  -> heroi (hero.svg, hero-blink.svg), inimigos, chao e cristais gem-*.svg (padrao: assets/)
#      gerar_arte.py --conceitos <pasta>  -> so os conceitos de heroi hero-a/b/c.svg, hero-b1/b2/b3.svg
#                                            e o heroi escolhido hero-vigia.svg + hero-vigia-piscando.svg
ARGS = sys.argv[1:]
CONCEITOS = '--conceitos' in ARGS
OUT = Path(ARGS[ARGS.index('--conceitos') + 1] if CONCEITOS else ARGS[0] if ARGS
           else Path(__file__).resolve().parent.parent / 'assets')
OUT.mkdir(parents=True, exist_ok=True)
PRETO, OSSO, VEIA = '#010101', '#f1ffd4', '#8f3e48'
# Escala unica: 100 unidades de viewBox = altura do heroi (64 px no jogo). O jogo desenha cada SVG
# com altura = altura do viewBox x 0,64 px.
# Contorno proporcional: 2,7% da altura do viewBox DA PECA (como o heroi), com minimo de 1 px no jogo.
# Assim todas parecem feitas com a mesma caneta quando vistas do mesmo tamanho.
CONTORNO_PCT, CONTORNO_MIN = 0.027, 100 / 64
FOLGA = 0.04


def area(p):
    return 0.5 * sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))


def membro(pts, ws):
    """linha central + larguras -> poligono que afina; largura 0 vira ponta."""
    esq, dir_ = [], []
    n = len(pts)
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, n - 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        w = ws[i] / 2
        esq.append((x + nx * w, y + ny * w))
        dir_.append((x - nx * w, y - ny * w))
    poli = esq + dir_[::-1]
    limpo = []
    for q in poli:  # tira pontos repetidos (pontas de largura 0)
        if not limpo or math.dist(q, limpo[-1]) > 0.05:
            limpo.append(q)
    if math.dist(limpo[0], limpo[-1]) < 0.05:
        limpo.pop()
    return limpo


def blob(cx, cy, rx, ry, n, rnd, var=0.15, rot=0):
    """poligono torto de n lados (o 'redondo' da ficha), angulos e raios desiguais."""
    pts = []
    for i in range(n):
        a = rot + 2 * math.pi * (i + rnd.uniform(-0.25, 0.25)) / n
        k = 1 + rnd.uniform(-var, var)
        pts.append((cx + math.cos(a) * rx * k, cy + math.sin(a) * ry * k))
    return pts


def curva(ctrl, n):
    """Catmull-Rom pelos pontos de controle, amostrada em n pontos: curva facetada como a do heroi."""
    P = [ctrl[0]] + list(ctrl) + [ctrl[-1]]
    out = []
    for k in range(n):
        t = k * (len(ctrl) - 1) / (n - 1)
        i = min(int(t), len(ctrl) - 2); u = t - i
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u * u
                                + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u ** 3) for j in (0, 1)))
    return out


def larguras(ws, n):
    out = []
    for k in range(n):
        t = k * (len(ws) - 1) / (n - 1); i = min(int(t), len(ws) - 2); u = t - i
        out.append(ws[i] + (ws[i + 1] - ws[i]) * u)
    return out


def tentaculo(ctrl, ws, n=7):
    return membro(curva(ctrl, n), larguras(ws, n))


def tremer(p, amt, rnd):
    return [(x + rnd.uniform(-amt, amt), y + rnd.uniform(-amt, amt)) for x, y in p]


def contorno(p, d, rnd, var=(0.5, 1.5), lim=1.8):
    """poligono empurrado para fora; espessura d*(0,5..1,5) por vertice, ponta em mitra limitada."""
    s = 1 if area(p) > 0 else -1
    n = len(p)
    out = []
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        def nrm(u, v):
            dx, dy = v[0] - u[0], v[1] - u[1]
            L = math.hypot(dx, dy) or 1
            return (s * dy / L, -s * dx / L)
        n1, n2 = nrm(a, b), nrm(b, c)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        L = math.hypot(bx, by)
        if L < 1e-6:
            bx, by, L = n1[0], n1[1], 1
        bx, by = bx / L, by / L
        cosm = max(bx * n1[0] + by * n1[1], 1 / lim)
        dd = d * rnd.uniform(*var)
        out.append((b[0] + bx * dd / cosm, b[1] + by * dd / cosm))
    return out


def raio(p, cx, cy, a):
    """distancia do centro ate a borda do poligono p na direcao a."""
    dx, dy, best = math.cos(a), math.sin(a), None
    for i in range(len(p)):
        (x1, y1), (x2, y2) = p[i], p[(i + 1) % len(p)]
        ex, ey = x2 - x1, y2 - y1
        den = dx * ey - dy * ex
        if abs(den) < 1e-9:
            continue
        t = ((x1 - cx) * ey - (y1 - cy) * ex) / den
        u = ((x1 - cx) * dy - (y1 - cy) * dx) / den
        if t > 0 and 0 <= u <= 1:
            best = t if best is None else min(best, t)
    return best


def path(p):
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in p) + 'Z'


class Arte:
    """Desenho em coordenadas de projeto; k converte para unidades finais (escala unica).
    d = espessura do contorno da peca, em unidades finais (2,7% da altura dela); larguras de lasca sao fracoes de d."""
    def __init__(self, seed, k, d):
        self.rnd = random.Random(seed)
        self.k, self.d = k, d
        self.camadas = []   # (fill, poligono) ja em unidades finais
        self.todos = []

    def _e(self, p):
        return [(x * self.k, y * self.k) for x, y in p]

    def grupo(self, partes, detalhes=()):
        """partes: (poligono, cor, fator_do_contorno). Contornos do grupo primeiro, depois as cores:
        partes do mesmo grupo se fundem sem linha entre elas."""
        partes = [(self._e(p), cor, f) for p, cor, f in partes]
        for p, _, f in partes:
            if f:
                c = contorno(p, self.d * f, self.rnd)
                self.camadas.append((PRETO, c))
                self.todos += c
        for p, cor, _ in partes:
            self.camadas.append((cor, p))
            self.todos += p
        for cor, p in detalhes:
            self.camadas.append((cor, self._e(p)))

    def lasca(self, pts, f, cor=PRETO):
        """linha interna: poligono fino que fecha nas duas pontas; largura = f x contorno (costela do heroi ~0,55)."""
        ws = [0] + [f * self.d / self.k * self.rnd.uniform(0.7, 1.1) for _ in pts[1:-1]] + [0]
        return (cor, membro(pts, ws))

    def olho(self, cx, cy, r):
        """O olho do heroi e de todos os inimigos, sempre com as mesmas proporcoes (R = raio do branco).
        So o tamanho muda de peca para peca; em volta do anel vem a cor de destaque da peca (o "capuz").
        - branco: poligono torto de 10-11 lados, raio +-10%;
        - anel preto: 25% de R (+-25%);
        - 8 veias vinho em zigue-zague de 2 a 4 trechos, saindo da borda;
          as do lado da pupila sao curtas (ate 68-80% de R), as outras longas (ate 42-52% de R); ~1/3 com galho;
        - veias: ~11% de R de largura, quase constante, com a ponta fina;
        - pupila: fenda vertical com 147% de R de comprimento, ~18% de R de largura, 25% de R a esquerda."""
        rnd = self.rnd
        b = blob(cx, cy, r, r, rnd.choice([10, 11]), rnd, 0.1)
        anel = contorno(self._e(b), 0.25 * r * self.k, rnd, var=(0.75, 1.25))
        self.camadas += [(PRETO, anel), (OSSO, self._e(b))]
        self.todos += anel
        fx, h = cx - 0.25 * r, 0.73 * r
        for i in range(8):
            a = 2 * math.pi * (i + rnd.uniform(-0.3, 0.3)) / 8
            ca, sa = math.cos(a), math.sin(a)
            rb = raio(b, cx, cy, a) * 0.99
            fim = (rnd.uniform(0.68, 0.8) if ca < -0.35 else rnd.uniform(0.42, 0.52)) * r
            n = rnd.choice([2, 3, 3, 4])
            pts = []
            for j in range(n + 1):
                t = rb + (fim - rb) * j / n
                dv = 0 if j == 0 else (1 if j % 2 else -1) * rnd.uniform(0.04, 0.1) * r
                pts.append((cx + ca * t - sa * dv, cy + sa * t + ca * dv))
            while len(pts) > 2 and abs(pts[-1][0] - fx) < 0.18 * r and abs(pts[-1][1] - cy) < h + 0.08 * r:
                pts.pop()   # veia nao encosta na fenda: senao a pupila some no meio delas
            ws = [0.11 * r - 0.015 * r * j for j in range(len(pts) - 1)] + [0]   # largura quase igual, ponta fina
            self.camadas.append((VEIA, self._e(membro(pts, ws))))
            if len(pts) > 2 and rnd.random() < 0.35:   # galho curto, para dentro
                ag = a + math.pi + rnd.choice([-1, 1]) * rnd.uniform(0.6, 0.9)
                p0 = pts[1]
                self.camadas.append((VEIA, self._e(membro([p0, (p0[0] + math.cos(ag) * 0.2 * r, p0[1] + math.sin(ag) * 0.2 * r)],
                                                          [0.08 * r, 0]))))
        ys, dxs = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1], [0.03, 0.01, 0, -0.01, 0, 0.02, 0.04]
        fenda = membro([(fx + dx * r, cy + y * h) for y, dx in zip(ys, dxs)], [w * r for w in (0, 0.14, 0.18, 0.18, 0.17, 0.13, 0)])
        self.camadas.append((VEIA, self._e(fenda)))

    def caixa(self):
        xs = [x for x, _ in self.todos]
        ys = [y for _, y in self.todos]
        return min(xs), max(xs), min(ys), max(ys)

    def svg(self, nome, alvo):
        """viewBox com altura exata = alvo (unidades finais) e folga igual em volta."""
        x0, x1, y0, y1 = self.caixa()
        h = y1 - y0
        f = (alvo - h) / 2
        assert 0.03 * h < f < 0.05 * h, (nome, f / h)   # folga ~4%
        vb = (x0 - f, y0 - f, x1 - x0 + 2 * f, alvo)
        corpo = '\n'.join(f'  <path fill="{c}" d="{path(p)}"/>' for c, p in self.camadas)
        txt = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}" '
               f'width="{vb[2]:.0f}" height="{vb[3]:.0f}">\n{corpo}\n</svg>\n')
        (OUT / nome).write_text(txt, encoding='utf-8')
        print(f'{nome}: viewBox {vb[2]:.1f} x {vb[3]:.1f} unidades = {vb[2] * 0.64:.0f} x {vb[3] * 0.64:.0f} px no jogo, '
              f'k={self.k:.3f}, folga {f / h:.1%}, {len(self.camadas)} poligonos')


def gerar(desenho, alvo, nome, d=None):
    """acha o k que deixa o viewBox com altura = alvo (o contorno e fixo para a peca, por isso itera)."""
    d = d or max(CONTORNO_PCT * alvo, CONTORNO_MIN)
    k = 1.0
    for _ in range(6):
        x0, x1, y0, y1 = desenho(k, d).caixa()
        k *= alvo / ((y1 - y0) * (1 + 2 * FOLGA))
    A = desenho(k, d)
    A.svg(nome, alvo)
    print(f'   contorno {d:.2f} unidades = {d / alvo:.1%} da altura = {d * 0.64:.1f} px no jogo')


# ---------------------------------------------------------------- tons dos inimigos
VINHO = dict(dest='#b0213a', base='#85132a', somb='#5c1036')   # crawler
OCRE = dict(dest='#9c6c10', base='#704a0b', somb='#4e260a')    # flyer
ROXO = dict(dest='#7b2fb0', base='#561a86', somb='#3f1456')    # brute


def crawler(k, d, T=VINHO, seed=11):
    """comum, de frente e um pouco de cima: carrapato com carapaca larga, espinhos de osso no dorso
    abertos em leque, 3 patas abertas para cada lado, cabeca baixa com pincas e um olho."""
    A = Arte(seed, k, d); r = A.rnd
    # espinhos do dorso (atras da carapaca: o contorno dela corta a base), o terceiro maior
    for c, w in (([(40, 30), (33, 18), (28, 9), (25, 3)], 10), ([(52, 24), (49, 11), (48, 2), (50, -5)], 11),
                 ([(66, 23), (69, 9), (74, 1), (80, -4)], 12), ([(79, 29), (86, 19), (92, 13), (97, 11)], 9)):
        A.grupo([(tentaculo(c, [w, w * 0.7, w * 0.35, 0], 6), OSSO, 0.9)])
    # patas: coxa no tom base, ponta de osso; lado direito um pouco mais aberto e mais baixo
    patas = (([(46, 52), (32, 50), (24, 56)], [(24, 56), (20, 64), (19, 72)]),
             ([(40, 42), (24, 36), (14, 42)], [(14, 42), (8, 50), (5, 59)]),
             ([(42, 33), (28, 22), (17, 22)], [(17, 22), (10, 26), (5, 33)]),
             ([(73, 52), (88, 49), (97, 56)], [(97, 56), (102, 64), (104, 74)]),
             ([(80, 41), (97, 34), (109, 40)], [(109, 40), (115, 48), (118, 58)]),
             ([(78, 31), (92, 19), (104, 17)], [(104, 17), (112, 21), (117, 29)]))
    for coxa, ponta in patas:
        A.grupo([(tremer(tentaculo(coxa, [11, 9, 7.5], 5), 0.4, r), T['base'], 1)])
        A.grupo([(tentaculo(ponta, [7.5, 4.5, 0], 4), OSSO, 0.8)])
    carapaca = [(33, 40), (35, 30), (43, 22), (55, 18), (68, 18), (80, 22), (87, 30), (89, 41), (84, 50), (73, 55),
                (60, 56), (47, 55), (37, 50)]
    frente = [(37, 49), (48, 47), (60, 49), (73, 46), (85, 48), (73, 55), (60, 56), (47, 55)]
    placas = [A.lasca([(40, 31), (52, 25), (64, 24), (83, 30)], 0.6), A.lasca([(36, 41), (50, 36), (68, 35), (87, 40)], 0.65)]
    A.grupo([(tremer(carapaca, 0.8, r), T['base'], 1)], [(T['somb'], frente)] + placas)
    # pincas de osso (atras da cabeca), fechando para dentro
    A.grupo([(tentaculo([(50, 64), (43, 70), (45, 78), (52, 82)], [6, 5, 2.5, 0], 5), OSSO, 0.9)])
    A.grupo([(tentaculo([(71, 64), (79, 69), (78, 77), (71, 82)], [5.5, 4.5, 2.2, 0], 5), OSSO, 0.9)])
    cabeca = [(42, 50), (51, 43), (68, 43), (78, 49), (77, 60), (69, 68), (53, 68), (44, 61)]
    A.grupo([(tremer(cabeca, 0.5, r), T['dest'], 1)])
    A.olho(57, 55, 7)
    return A


def flyer(k, d, T=OCRE, seed=23):
    """rapido, de frente: morcego-vespa de asas recortadas com dedos de osso, rabo com ferrao e cabeca de inseto
    (cranio em cunha, antenas-ferrao e pincas de osso, um olho so)."""
    A = Arte(seed, k, d); r = A.rnd
    # rabo sinuoso (atras do corpo) com ferrao de osso
    A.grupo([(tremer(tentaculo([(75, 60), (70, 72), (79, 84), (71, 96)], [9, 7, 5, 3.5], 8), 0.4, r), T['somb'], 1)])
    A.grupo([(tentaculo([(71, 94), (68, 101), (70, 107), (76, 111)], [8, 6, 3, 0], 5), OSSO, 0.9)])
    # asas: membrana com borda de baixo em vieiras; ossos por cima
    asa_e = [(68, 34), (30, 14), (4, 31), (17, 41), (9, 57), (26, 51), (30, 70), (43, 57), (54, 68), (66, 52)]
    asa_d = [(82, 34), (122, 9), (148, 34), (135, 42), (143, 60), (126, 53), (121, 73), (110, 59), (98, 66), (84, 52)]
    for asa, pulso, pontas, garra in ((asa_e, (30, 14), [(4, 31), (9, 57), (30, 70)], [(30, 14), (25, 6), (27, -1), (32, -4)]),
                                      (asa_d, (122, 9), [(148, 34), (143, 60), (121, 73)], [(122, 9), (128, 2), (127, -5), (122, -9)])):
        ombro = asa[0]
        A.grupo([(tremer(asa, 0.8, r), T['base'], 1)],
                [(OSSO, membro([pulso, p], [3.2, 0])) for p in pontas])
        meio = ((ombro[0] + pulso[0]) / 2, (ombro[1] + pulso[1]) / 2 - 5)
        A.grupo([(tentaculo([ombro, meio, pulso], [6, 5, 4], 5), OSSO, 0.8)])
        A.grupo([(tentaculo(garra, [5, 3.5, 2, 0], 5), OSSO, 0.8)])
    corpo = [(68, 30), (76, 27), (84, 31), (87, 42), (83, 55), (78, 64), (72, 65), (67, 55), (64, 43)]
    A.grupo([(tremer(corpo, 0.5, r), T['somb'], 1)],
            [A.lasca([(67, 42), (76, 44), (85, 41)], 0.6), A.lasca([(68, 51), (76, 53), (83, 50)], 0.55)])
    # mandibulas de osso grandes e curvas, saindo do queixo para baixo e para dentro (a esquerda maior)
    A.grupo([(tentaculo([(72, 36), (63, 44), (62, 55), (68, 63), (74, 64)], [8, 6.5, 5, 2.5, 0], 6), OSSO, 0.9)])
    A.grupo([(tentaculo([(82, 36), (90, 43), (91, 53), (86, 60), (81, 61)], [7, 6, 4.5, 2.2, 0], 6), OSSO, 0.9)])
    # antenas-ferrao curtas, para tras e para fora (atras do cranio)
    A.grupo([(tentaculo([(71, 6), (66, -2), (60, -7)], [5, 2.5, 0], 4), OSSO, 0.8)])
    A.grupo([(tentaculo([(85, 5), (91, -2), (97, -5)], [4.5, 2.2, 0], 4), OSSO, 0.8)])
    # cranio de inseto alongado em cunha (queixo fino) com crista no meio. Nada de cabeca redonda com o olho
    # no centro (era o capuz do heroi): o olho, o mesmo do heroi, e pequeno e fica do lado, fora da crista
    cabeca = [(64, 13), (69, 4), (78, 0), (88, 4), (93, 13), (92, 24), (87, 34), (81, 42), (76, 45), (71, 38), (66, 27)]
    A.grupo([(tremer(cabeca, 0.4, r), T['dest'], 1)], [A.lasca([(80, 2), (82, 18), (79, 36)], 0.5)])
    A.olho(73.5, 15, 4.5)
    return A


def brute(k, d, T=ROXO, seed=37):
    """tanque, de frente: massa corcunda sem cabeca, um olho grande e injetado afundado entre os ombros,
    braco de garras e braco com foice de osso."""
    A = Arte(seed, k, d); r = A.rnd
    # tocos de tentaculo como pernas (atras do tronco), ponta cortada
    A.grupo([(tremer(tentaculo([(60, 84), (62, 98), (57, 110), (52, 117)], [18, 15, 12, 10], 6), 0.6, r), T['somb'], 1)])
    A.grupo([(tremer(tentaculo([(44, 80), (38, 95), (30, 107), (22, 115)], [24, 21, 18, 13], 7), 0.7, r), T['somb'], 1)])
    A.grupo([(tremer(tentaculo([(78, 80), (85, 96), (93, 108), (101, 114)], [24, 21, 17, 12], 7), 0.7, r), T['somb'], 1)])
    # placas de osso nas corcovas dos ombros, em foice (atras do tronco); a direita mais alta
    for c, w in (([(27, 28), (19, 18), (11, 11), (5, 10)], 11), ([(38, 20), (36, 9), (32, 0), (27, -4)], 10),
                 ([(86, 14), (90, 2), (95, -6), (101, -10)], 12), ([(99, 24), (109, 14), (118, 9), (125, 9)], 12)):
        A.grupo([(tentaculo(c, [w, w * 0.7, w * 0.35, 0], 6), OSSO, 0.9)])
    # tronco com duas corcovas e um vale no meio, onde o olho fica afundado
    tronco = [(18, 50), (19, 36), (24, 24), (32, 16), (41, 17), (47, 22), (54, 26), (62, 27), (70, 25), (76, 19),
              (84, 11), (93, 10), (101, 17), (106, 28), (109, 40), (106, 53), (100, 66), (92, 79), (84, 87), (72, 91),
              (58, 93), (46, 89), (35, 84), (29, 74), (24, 62)]
    barriga = [(41, 64), (51, 62), (62, 61), (80, 64), (83, 73), (77, 80), (73, 85), (60, 87), (50, 85), (39, 73)]
    costelas = [A.lasca([(45, 67), (60, 66), (78, 68)], 0.55), A.lasca([(43, 73), (60, 72), (80, 74)], 0.6),
                A.lasca([(46, 78), (61, 77), (77, 79)], 0.55), A.lasca([(52, 83), (61, 82), (71, 83)], 0.45)]
    A.grupo([(tremer(tronco, 1.1, r), T['base'], 1)], [(T['somb'], barriga)] + costelas)
    # palpebra de destaque em volta do olho (o "capuz"), baixa entre as corcovas, que sobem mais que ela
    A.grupo([(blob(61, 39, 20, 16, 11, r, 0.1), T['dest'], 1)])
    A.olho(61.5, 38.5, 11.5)
    # braco esquerdo, curvo, com 3 garras de osso
    A.grupo([(tremer(tentaculo([(26, 38), (14, 52), (9, 70), (13, 86), (18, 97)], [24, 21, 17, 16, 17], 8), 0.6, r), T['base'], 1)])
    for c in ([(12, 100), (6, 108), (4, 115), (6, 121)], [(19, 102), (17, 111), (18, 118), (22, 123)],
              [(26, 99), (30, 106), (34, 111), (39, 113)]):
        A.grupo([(tentaculo(c, [7, 5, 3, 0], 5), OSSO, 0.85)])
    # braco direito, mais grosso, termina numa foice de osso enorme
    A.grupo([(tentaculo([(108, 96), (122, 104), (131, 116), (130, 129), (123, 136)], [15, 13, 10, 6, 0], 8), OSSO, 1)],
            [A.lasca([(112, 99), (122, 106), (127, 114)], 0.45)])
    A.grupo([(tremer(tentaculo([(100, 36), (113, 52), (118, 72), (112, 92), (108, 100)], [28, 26, 24, 24, 20], 8), 0.6, r), T['base'], 1)])
    return A


# ---------------------------------------------------------------- cristais de XP (spec 6.3)
# Lasca de cristal: poligono torto de cantos vivos, contorno preto de recorte (no minimo 1 px no jogo, mesmo passando
# dos 2,7%: peca minuscula) e 3 facetas chapadas SEM linha preta entre elas (o preto engoliria a peca):
# claro nos lados virados para a luz (cima-esquerda), escuro nos virados para baixo-direita, base no resto.
GEMA_OSSO = dict(dest=OSSO, base='#c7cc9b', somb='#949968')   # sombra do osso puxada para o amarelo (L 199 / 148)
GEMA_AGUA = dict(dest='#a8f0e2', base='#3fc4c0', somb='#078095')  # verde-agua do olho do heroi (L 224 / 167 / 104)
LUZ_GEMA = (-0.6, -0.8)


def facetas(p, c, T):
    """p: contorno da lasca; c: o ponto de dentro onde as facetas se encontram. Cada triangulo (c, p[i], p[i+1])
    pega o tom pela normal do lado; triangulos seguidos do mesmo tom viram um leque so (sem emenda)."""
    s = 1 if area(p) > 0 else -1
    n = len(p)
    tons = []
    for i in range(n):
        (x1, y1), (x2, y2) = p[i], p[(i + 1) % n]
        L = math.hypot(x2 - x1, y2 - y1)
        luz = (s * (y2 - y1) * LUZ_GEMA[0] - s * (x2 - x1) * LUZ_GEMA[1]) / L
        tons.append('dest' if luz > 0.3 else 'somb' if luz < -0.3 else None)
    i0 = next(i for i in range(n) if tons[i] != tons[i - 1])   # comeca numa troca de tom: nenhum leque da a volta
    leques, cor, pts = [], None, []
    for j in range(n + 1):
        i = (i0 + j) % n
        if j == n or tons[i] != cor:
            if cor:
                leques.append((T[cor], [c] + pts + [p[i]]))
            cor, pts = tons[i], []
        pts.append(p[i])
    return leques


def cristal(k, d, T, seed, lascas, brilho=None):
    """lascas: (contorno, centro das facetas), da de tras para a da frente; cada uma tem o proprio contorno,
    entao a da frente corta a de tras com o preto (le como 2 pontas).
    brilho: (cor, linha, largura em px no jogo), um risco fino no lado claro da lasca da frente (nunca um ponto:
    ponto claro dentro de contorno preto vira olho)."""
    A = Arte(seed, k, d)
    for i, (p, c) in enumerate(lascas):
        p = tremer(p, 1.0, A.rnd)
        Ti = T[i] if isinstance(T, list) else T   # uma lista da um tom por lasca
        det = facetas(p, c, Ti)
        if brilho and i == len(lascas) - 1:
            cor, linha, px = brilho
            det.append((cor, membro(linha, [0] + [px * CONTORNO_MIN / k] * (len(linha) - 2) + [0])))
        A.grupo([(p, Ti['base'], 1)], det)
    return A


def gema_p(k, d, T=GEMA_AGUA, seed=101):
    """valor 1: lasca simples de 5 lados, a ponta de cima tomba um pouco para a direita. Verde-agua claro, nunca o
    vinho do crawler: no jogo o vinho lia como resto de inimigo, nao como premio."""
    return cristal(k, d, T, seed, [([(56, 0), (80, 36), (48, 100), (22, 60), (30, 22)], (54, 50))])


def gema_m(k, d, T=GEMA_OSSO, seed=103):
    """valor 5: o losango da pequena, mais alto e com o ombro direito lascado (um lado a mais); a faceta de osso e so
    a de cima-esquerda, o resto e sombra do osso (toda clara, roubaria a atencao do olho do heroi).
    Lados quase verticais dos dois lados viram um grao/semente: o mais largo fica no alto, como na pequena."""
    return cristal(k, d, T, seed, [([(52, 0), (72, 18), (86, 36), (48, 108), (20, 62), (28, 22)], (50, 46))])


def gema_g(k, d, T=None, seed=107):
    """valor 20: 2 pontas - a lasca principal, alta e torta, e uma menor de tras apontando para cima-esquerda,
    bem mais baixa (com as duas pontas na mesma altura a silhueta vira um coracao). A de tras nos tons do heroi,
    a da frente no verde-agua com um risco de osso: toda escura, a mais valiosa sumia no chao.
    (HEROI e definido mais abaixo.)"""
    T = T or [HEROI, GEMA_AGUA]
    tras = ([(-6, 26), (28, 48), (40, 88), (24, 96), (2, 62)], (18, 62))
    frente = ([(60, 0), (84, 26), (90, 52), (72, 102), (40, 112), (32, 70), (40, 24)], (64, 56))
    return cristal(k, d, T, seed, [tras, frente], brilho=(OSSO, [(56, 10), (46, 30), (42, 54)], 1.0))


def chao(seed=5, L=256, n=20, dmin=44):
    """lajes de pedra num mosaico que repete a cada L (pensado para 256 px na tela).
    Cada laje = a celula de Voronoi (que da a volta no mosaico) encolhida por igual: cada lado recua JUNTA/2
    (+-20%), entao a junta entre duas lajes tem largura quase constante e as juncoes de tres lajes viram um Y
    fino, sem cunha. Luz de cima-esquerda: os lados virados para ela ganham uma borda clara.
    As formas que cruzam a borda do tile sao copiadas nas 8 vizinhas (<use>) e o viewBox corta: sem emenda."""
    rnd = random.Random(seed)
    # oliva acinzentado (~10% de saturacao), tudo abaixo da luminancia da base das pecas (L 45 a 77)
    JUNTA, LAJES, LUZ = '#181a15', ['#232520', '#21231d', '#252721'], '#2b2d25'
    MEIA_JUNTA, BORDA, LUZ_DIR = 1.7, 3.6, (-0.6, -0.8)
    sem = []  # sementes com distancia minima, medida dando a volta no mosaico
    while len(sem) < n:
        q = (rnd.uniform(0, L), rnd.uniform(0, L))
        if all(math.hypot(min(abs(q[0] - o[0]), L - abs(q[0] - o[0])), min(abs(q[1] - o[1]), L - abs(q[1] - o[1]))) > dmin
               for o in sem):
            sem.append(q)
    vizinhas = [(o[0] + dx, o[1] + dy) for o in sem for dx in (-L, 0, L) for dy in (-L, 0, L)]

    def cortar(poli, pt, q, g):  # fica so o lado de pt da mediatriz pt-q, recuada g em direcao a pt
        mx, my = (pt[0] + q[0]) / 2, (pt[1] + q[1]) / 2
        nx, ny = q[0] - pt[0], q[1] - pt[1]
        dn = math.hypot(nx, ny)
        f = lambda v: ((v[0] - mx) * nx + (v[1] - my) * ny) / dn + g
        out = []
        for k in range(len(poli)):
            u, v = poli[k], poli[(k + 1) % len(poli)]
            fu, fv = f(u), f(v)
            if fu <= 0:
                out.append(u)
            if fu * fv < 0:
                t = fu / (fu - fv)
                out.append((u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t))
        return out

    formas = []
    for pt in sem:
        laje = [(pt[0] - L, pt[1] - L), (pt[0] + L, pt[1] - L), (pt[0] + L, pt[1] + L), (pt[0] - L, pt[1] + L)]
        miolo = laje
        for q in vizinhas:
            if q == pt or math.dist(q, pt) > 3 * dmin:
                continue
            g = MEIA_JUNTA * rnd.uniform(0.8, 1.2)
            dn = math.dist(q, pt)
            luz = max(0.0, ((q[0] - pt[0]) * LUZ_DIR[0] + (q[1] - pt[1]) * LUZ_DIR[1]) / dn)
            laje = cortar(laje, pt, q, g)
            miolo = cortar(miolo, pt, q, g + BORDA * luz)
        formas += [(LUZ, laje), (rnd.choice(LAJES), miolo)]
        if rnd.random() < 0.6:  # rachadura: sai da borda da laje (de dentro da junta) e afina para dentro
            cx = sum(v[0] for v in miolo) / len(miolo); cy = sum(v[1] for v in miolo) / len(miolo)
            lados = [(laje[i], laje[(i + 1) % len(laje)]) for i in range(len(laje))]
            u, v = rnd.choices(lados, weights=[math.dist(a, b) ** 2 for a, b in lados])[0]
            t = rnd.uniform(0.3, 0.7)
            p0 = (u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t)
            dx, dy = cx - p0[0], cy - p0[1]; dd = math.hypot(dx, dy)
            comp = dd * rnd.uniform(0.6, 0.9)
            ang = math.atan2(dy, dx) + rnd.uniform(-0.45, 0.45)
            ini = (p0[0] - dx / dd * 1.5, p0[1] - dy / dd * 1.5)  # comeca dentro da junta: fica ligada a ela
            pts = [ini]
            for s in (0.4, 0.75, 1.0):
                ang += rnd.uniform(-0.35, 0.35)
                pts.append((p0[0] + math.cos(ang) * comp * s, p0[1] + math.sin(ang) * comp * s))
            formas.append((JUNTA, membro(pts, [3.2, 2.0, 1.0, 0])))
            if rnd.random() < 0.5:  # galho curto
                b0 = pts[1]; a2 = ang + rnd.choice([-1, 1]) * rnd.uniform(0.6, 1.0)
                formas.append((JUNTA, membro([b0, (b0[0] + math.cos(a2) * comp * 0.3, b0[1] + math.sin(a2) * comp * 0.3)], [1.6, 0])))
    corpo = '\n'.join(f'    <path fill="{c}" d="{path(p)}"/>' for c, p in formas)
    usos = '\n'.join(f'  <use href="#t" x="{dx}" y="{dy}"/>' for dx in (-L, 0, L) for dy in (-L, 0, L) if dx or dy)
    txt = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {L} {L}" width="{L}" height="{L}">\n'
           f'  <rect width="{L}" height="{L}" fill="{JUNTA}"/>\n'
           f'  <g id="t">\n{corpo}\n  </g>\n{usos}\n</svg>\n')
    (OUT / 'floor.svg').write_text(txt, encoding='utf-8')
    print(f'floor.svg: {L} x {L}, {n} lajes, junta {2 * MEIA_JUNTA:.1f} (+-20%), {len(formas)} formas')


# ---------------------------------------------------------------- conceitos do heroi (originais)
# Tons do heroi: cabeca = destaque, membros = base, tronco/partes de tras = sombra. So o heroi e azul-petroleo.
HEROI = dict(dest='#078095', base='#085a6c', somb='#0d315a')


def heroi_a(k, d, T=HEROI, seed=41):
    """'Lula-olho': olho grande e nu com coroa de placas de osso pontudas, flutuando sobre um manto curto
    de lula; 2 bracos-tentaculo longos, cada um com UMA foice de osso; 6 tentaculos pendurados."""
    A = Arte(seed, k, d); r = A.rnd
    # tentaculos pendurados num feixe que afina para baixo (a ponta da gota), comprimentos diferentes;
    # os de tras na sombra, ponta cortada
    for c, w, cor in (([(37, 58), (35, 70), (39, 82), (36, 93)], 6.5, T['somb']),
                      ([(46, 58), (48, 69), (45, 80), (48, 88)], 6.5, T['somb']),
                      ([(34, 58), (31, 68), (33, 77), (30, 85)], 7.5, T['base']),
                      ([(40, 60), (40, 73), (37, 86), (39, 99)], 7.5, T['base']),
                      ([(44, 60), (46, 72), (49, 83), (46, 95)], 7.5, T['base']),
                      ([(49, 58), (52, 67), (51, 75), (55, 81)], 7, T['base'])):
        A.grupo([(tremer(tentaculo(c, [w, w * 0.8, w * 0.55, w * 0.3], 7), 0.3, r), cor, 1)])
    # bracos-tentaculo saindo da base do manto, junto dos tentaculos (nada de ombro): se abrem quase na
    # horizontal, ondulando; uma foice de osso grande pendurada em cada um, ponta para dentro (a direita mais alta)
    for braco, ws, foice, wf in (([(35, 57), (25, 60), (15, 56), (7, 58), (3, 65)], [8, 7, 6, 5.5, 5],
                                  [(4, 62), (-1, 72), (1, 84), (9, 92), (20, 94)], [7, 9.5, 8, 4, 0]),
                                 ([(47, 56), (57, 56), (67, 50), (76, 51), (80, 58)], [7.5, 6.5, 5.5, 5, 5],
                                  [(79, 55), (85, 64), (84, 76), (77, 84), (67, 87)], [6.5, 8.5, 7, 3.5, 0])):
        A.grupo([(tentaculo(foice, wf, 8), OSSO, 1)], [A.lasca(foice[:3], 0.45)])
        A.grupo([(tremer(tentaculo(braco, ws, 9), 0.3, r), T['base'], 1)])
    # manto curto de lula em sino: largo em cima (sob o olho), fecha embaixo; a saia de baixo na sombra
    manto = [(29, 44), (33, 38), (41, 36), (50, 38), (54, 44), (53, 52), (49, 60), (41, 62), (33, 59), (29, 52)]
    saia = [(30, 54), (36, 56), (42, 54), (53, 55), (49, 60), (41, 62), (33, 59)]
    A.grupo([(tremer(manto, 0.4, r), T['dest'], 1)], [(T['somb'], saia)])
    # coroa de placas de osso pontudas coladas no olho (palpebras), separadas, maiores em cima; nenhuma embaixo
    cx, cy, ro = 41, 22, 15
    for ang, comp, w, giro in ((-170, 7, 8, 0.25), (-132, 11, 9, 0.2), (-95, 15, 9.5, 0.15), (-58, 12, 9, 0.2),
                               (-22, 8, 8.5, 0.25), (155, 4, 7, -0.3)):
        a = math.radians(ang)
        pts = [(cx + math.cos(a + giro * t) * (0.85 * ro + (ro * 0.15 + comp) * t),
                cy + math.sin(a + giro * t) * (0.85 * ro + (ro * 0.15 + comp) * t)) for t in (0, 0.5, 1)]
        A.grupo([(tentaculo(pts, [w, w * 0.6, 0], 5), OSSO, 0.9)])
    A.olho(cx, cy, ro)
    return A


def heroi_b(k, d, T=HEROI, seed=53):
    """'Vigia encapuzado': manto esfarrapado (barra em pontas), capuz pontudo, mascara de osso rachada que
    cobre o rosto menos o olho, 2 bracos longos e finos com garras de osso compridas, pontas de tentaculo sob a barra."""
    A = Arte(seed, k, d); r = A.rnd
    # pontas de tentaculo aparecendo sob a barra (atras do manto)
    for c, w in (([(30, 76), (27, 88), (21, 96), (15, 96)], 7.5), ([(44, 78), (45, 91), (51, 99), (57, 98)], 8),
                 ([(60, 76), (61, 88), (68, 94), (73, 92)], 7)):
        A.grupo([(tremer(tentaculo(c, [w, w * 0.8, w * 0.55, w * 0.35], 6), 0.3, r), T['base'], 1)])
    # bracos longos e finos (atras do manto), o direito mais alto e dobrado para frente; 2 garras compridas cada
    for braco, mao, garras in (([(32, 48), (18, 55), (9, 66), (6, 77)], (6, 77),
                                [[(4, 75), (0, 85), (0, 95), (4, 101)], [(8, 76), (10, 87), (9, 96), (13, 101)]]),
                               ([(56, 46), (70, 49), (79, 57), (82, 66)], (82, 66),
                                [[(80, 64), (86, 72), (89, 81), (87, 90)], [(83, 66), (81, 76), (78, 84), (73, 90)]])):
        for g in garras:
            A.grupo([(tentaculo(g, [5, 4, 2.5, 0], 6), OSSO, 0.85)])
        A.grupo([(tremer(tentaculo(braco, [7, 6, 5, 5], 7), 0.3, r), T['base'], 1)])
    # manto esfarrapado: barra recortada em pontas desiguais; a abertura da frente na sombra
    manto = [(34, 30), (56, 29), (63, 37), (68, 50), (73, 64), (77, 77), (80, 91), (70, 82), (64, 94), (56, 81), (47, 90),
             (40, 80), (31, 93), (24, 81), (13, 88), (17, 74), (21, 60), (25, 46), (28, 37)]
    abertura = [(43, 40), (47, 40), (53, 60), (56, 81), (47, 90), (40, 80), (39, 60)]
    A.grupo([(tremer(manto, 0.6, r), T['base'], 1)],
            [(T['somb'], abertura), A.lasca([(30, 50), (26, 66), (24, 79)], 0.5), A.lasca([(63, 50), (68, 66), (70, 78)], 0.5)])
    # capuz pontudo (a ponta tomba para a esquerda), caindo sobre os ombros; o fundo do capuz na sombra
    capuz = [(33, 0), (44, 6), (54, 14), (61, 25), (65, 36), (60, 44), (51, 48), (43, 49), (34, 47), (26, 43), (23, 33),
             (25, 20), (28, 9)]
    rosto = [(35, 13), (45, 12), (54, 19), (57, 31), (54, 42), (44, 47), (35, 43), (31, 32), (31, 20)]
    A.grupo([(tremer(capuz, 0.4, r), T['dest'], 1)], [(T['somb'], rosto)])
    # mascara de osso rachada: cobre o rosto todo, so o olho fica de fora; queixo em ponta
    mascara = [(36, 16), (45, 15), (52, 21), (54, 30), (51, 38), (44, 45), (37, 40), (34, 31), (34, 21)]
    A.grupo([(mascara, OSSO, 0.55)], [A.lasca([(53, 23), (49, 30), (50, 35), (46, 40)], 0.55),
                                      A.lasca([(36, 39), (39, 35), (37, 32)], 0.5)])
    A.olho(42.5, 26, 7)
    return A


def heroi_c(k, d, T=HEROI, seed=67):
    """'Caranguejo-olho': carapaca facetada larga e baixa, olho no alto de uma haste grossa, 2 pincas de osso
    grandes erguidas (a direita maior) e tentaculos curtos por baixo no lugar das patas."""
    A = Arte(seed, k, d); r = A.rnd
    # tentaculos curtos por baixo (atras da carapaca), abertos para fora, ponta cortada
    for c, w, cor in (([(30, 72), (24, 80), (17, 84), (12, 82)], 8, T['base']), ([(42, 76), (39, 85), (33, 91)], 8, T['somb']),
                      ([(54, 77), (55, 87), (51, 93)], 8, T['base']), ([(66, 77), (69, 86), (75, 91)], 8, T['somb']),
                      ([(78, 75), (84, 83), (91, 86)], 8, T['base']), ([(90, 71), (98, 78), (105, 80), (110, 77)], 8, T['base'])):
        A.grupo([(tremer(tentaculo(c, [w, w * 0.75, w * 0.5, w * 0.3], 6), 0.3, r), cor, 1)])
    # pincas: braco (base) erguido para cima e para fora; pinca de osso = palma facetada + 2 dedos curvos
    # abertos em V (o de fora maior, fecha para dentro). o = lado de fora (-1 esquerda), s = tamanho (direita maior)
    for braco, wb, (px, py), o, s in (([(26, 60), (14, 56), (8, 47), (9, 38)], [10, 9, 8, 8], (9, 31), -1, 1),
                                      ([(94, 58), (107, 53), (114, 43), (113, 33)], [11, 10, 9, 9], (112, 25), 1, 1.2)):
        P = lambda dx, dy: (px + o * dx * s, py + dy * s)
        A.grupo([(tentaculo([P(4, -4), P(8, -14), P(5, -23), P(-2, -28)], [9 * s, 8 * s, 5 * s, 0], 7), OSSO, 0.9)])
        A.grupo([(tentaculo([P(-3, -4), P(-8, -11), P(-9, -19)], [8 * s, 5.5 * s, 0], 5), OSSO, 0.9)])
        A.grupo([(blob(px, py, 7.5 * s, 8 * s, 9, r, 0.08), OSSO, 0.9)])
        A.grupo([(tremer(tentaculo(braco, wb, 7), 0.3, r), T['base'], 1)])
    # haste grossa saindo do meio da carapaca, levemente torta
    A.grupo([(tremer(tentaculo([(59, 50), (56, 38), (60, 28), (58, 20)], [15, 12, 11, 12], 7), 0.3, r), T['base'], 1)])
    # carapaca facetada larga e baixa, com 2 espinhos de lado (o direito maior); borda da frente na sombra,
    # 2 cristas de placa saindo do meio
    carapaca = [(20, 58), (11, 55), (21, 50), (36, 45), (58, 42), (82, 46), (99, 50), (111, 51), (102, 58), (104, 66),
                (96, 75), (76, 81), (48, 82), (27, 77), (17, 68)]
    frente = [(18, 67), (34, 70), (58, 74), (82, 71), (103, 65), (96, 75), (76, 81), (48, 82), (27, 77)]
    A.grupo([(tremer(carapaca, 0.6, r), T['dest'], 1)],
            [(T['somb'], frente), A.lasca([(56, 56), (44, 58), (32, 56), (24, 60)], 0.6),
             A.lasca([(64, 56), (76, 60), (88, 57), (97, 61)], 0.6)])
    A.olho(58, 13, 10.5)
    return A


# ---------------------------------------------------------------- heroi B, versao 2 (memoria/ficha-heroi.md)
# Papeis novos, so do heroi: o vazio do capuz (L ~25, distinto do contorno L 1) e o brilho do abismo,
# halo chapado ciano-menta (L ~168) em volta do olho. Nenhum inimigo usa ciano.
# Coordenadas em unidades de r (raio do branco do olho) a partir do centro do olho: P(dx, dy).
VAZIO, BRILHO = '#0a1b2c', '#3fc4c0'
# capuz em triangulo alto (a ponta inclina para tras, a esquerda) que cai sobre os ombros
CAPUZ = [(-2.2, 1.75), (-2.05, 1.0), (-2.0, 0.15), (-1.85, -0.65), (-1.5, -1.35), (-1.0, -1.95), (-0.35, -2.45),
         (0.35, -2.15), (1.05, -1.7), (1.6, -1.05), (1.9, -0.3), (2.0, 0.5), (2.05, 1.2), (2.3, 1.85), (1.55, 1.95),
         (0.8, 1.72), (0.0, 1.85), (-0.85, 1.72), (-1.55, 1.95)]
SOMBRA_CAPUZ = [(0.35, -2.15), (1.05, -1.7), (1.6, -1.05), (1.9, -0.3), (2.0, 0.5), (2.05, 1.2), (2.3, 1.85),
                (1.95, 1.85), (1.82, 1.1), (1.8, 0.3), (1.65, -0.45), (1.25, -1.15), (0.45, -1.85)]
OMBROS = [(-1.95, 1.1), (-2.3, 1.85), (-2.65, 2.7)], [(2.95, 3.35), (2.6, 2.5), (2.3, 1.8), (1.95, 1.1)]
SOMBRA_MANTO = [(1.95, 1.2), (2.3, 1.9), (2.6, 2.55), (2.95, 3.35), (2.3, 3.7), (2.15, 2.8), (1.9, 2.0), (1.6, 1.4)]
FORRO = [(-2.6, 2.5), (2.6, 2.5), (2.75, 3.6), (1.5, 3.7), (0.4, 3.75), (-0.9, 3.75), (-2.6, 3.7)]
# Variantes de silhueta (miniaturas): v escolhe a ponta do capuz, a garra e a barra. O padrao e a escolhida.
GARRAS = [  # (braco, larguras, no da mao, dedos); a garra fica a direita; o 1o dedo e a foice grande
    ([(1.75, 1.35), (2.4, 1.65), (2.9, 2.05)], [0.6, 0.5, 0.45], (3.0, 2.15),            # 0: pendurada do lado
     [([(3.05, 2.0), (3.85, 2.0), (4.4, 2.5), (4.5, 3.2), (4.15, 3.75)], 0.62),
      ([(3.05, 2.35), (3.45, 2.85), (3.45, 3.35), (3.2, 3.65)], 0.4),
      ([(2.8, 2.4), (2.7, 2.85), (2.45, 3.1)], 0.32)]),
    ([(1.8, 1.25), (2.5, 0.9), (2.9, 0.25)], [0.6, 0.5, 0.45], (3.0, 0.05),               # 1: erguida ao lado do capuz
     [([(3.05, -0.05), (3.65, -0.6), (3.85, -1.4), (3.6, -2.1), (3.05, -2.45)], 0.62),
      ([(2.9, -0.15), (3.0, -0.75), (2.8, -1.2), (2.5, -1.4)], 0.4),
      ([(2.75, 0.0), (2.5, -0.35), (2.25, -0.5)], 0.32)]),
    ([(1.8, 1.45), (2.5, 1.4), (3.05, 1.2)], [0.6, 0.5, 0.45], (3.15, 1.2),               # 2: para a frente, em foice
     [([(3.2, 1.05), (4.0, 1.05), (4.6, 1.5), (4.75, 2.2), (4.45, 2.75)], 0.62),
      ([(3.2, 1.4), (3.65, 1.85), (3.7, 2.35), (3.5, 2.7)], 0.4),
      ([(3.0, 1.5), (3.0, 1.9), (2.8, 2.2)], 0.32)]),
]


def capuz_com_olho(A, T, P, r, ponta=None, capuz=CAPUZ, sombra=SOMBRA_CAPUZ):
    """capuz (destaque) com a ponta fundida, lasca de sombra do lado direito (luz de cima-esquerda),
    vazio do rosto, halo chapado e o olho do heroi (o mesmo Arte.olho dos inimigos)."""
    rnd = A.rnd
    cx, cy = P(0, 0)
    ro = 1.14 * r   # raio do olho: um pouco maior que a unidade do desenho (mais olho, capuz mais fino em volta)
    vazio = [(x + (cy - y) * 0.12 * (y < cy - 0.7 * ro), y - (cy - 0.7 * ro - y) * 0.75 * (y < cy - 0.7 * ro))
             for x, y in blob(cx, cy + 0.02 * ro, 1.5 * ro, 1.5 * ro, 12, rnd, 0.03)]   # topo esticado em ponta
    halo = []
    for i in range(14):   # poligono facetado: raio alterna 1,37 / 1,46 r, um pouco mais baixo (a luz cai)
        a = 2 * math.pi * (i + rnd.uniform(-0.2, 0.2)) / 14
        kk = (1.46 if i % 2 else 1.37) * ro
        halo.append((cx + math.cos(a) * kk, cy + 0.1 * ro + math.sin(a) * kk))
    partes = [(tremer([P(*q) for q in capuz], 0.3, rnd), T['dest'], 1)]
    if ponta:
        partes.append((tentaculo([P(*q) for q in ponta[0]], [w * r for w in ponta[1]], 9), T['dest'], 1))
    A.grupo(partes, [(T['base'], [P(*q) for q in sombra]), (VAZIO, vazio), (BRILHO, halo)])
    A.olho(cx, cy, ro)


def garra(A, T, P, r, braco, wb, mao, dedos, manga=False):
    """braco (base) saindo do manto e a garra de osso grande: no de osso + 3 dedos em foice, o 1o bem maior.
    manga=True: a ponta do braco ganha a boca da manga na sombra, de onde a mao de osso sai."""
    det = []
    if manga:
        c, ws = curva([P(*q) for q in braco], 6), larguras([w * r for w in wb], 6)
        a = (c[-2][0] + (c[-1][0] - c[-2][0]) * 0.3, c[-2][1] + (c[-1][1] - c[-2][1]) * 0.3)
        det = [(T['somb'], membro([a, c[-1]], [0.7 * (ws[-2] * 0.7 + ws[-1] * 0.3), 0.75 * ws[-1]]))]
    A.grupo([(tremer(tentaculo([P(*q) for q in braco], [w * r for w in wb], 6), 0.3, A.rnd), T['base'], 1)], det)
    ossos = [(blob(*P(*mao), 0.3 * r, 0.27 * r, 8, A.rnd, 0.08), OSSO, 0.9)]
    for c, w in dedos:
        ossos.append((tentaculo([P(*q) for q in c], [w * r, w * r * 0.85, w * r * 0.55, w * r * 0.25, 0], 9), OSSO, 0.9))
    A.grupo(ossos, [A.lasca([P(*q) for q in dedos[0][0][1:4]], 0.4)])


def barra(A, T, P, r, manto, tentaculos, forro=FORRO, sombra=SOMBRA_MANTO, detalhes=()):
    """forro do manto (sombra) atras, aparecendo entre as pontas da barra; pontas de tentaculo (base)
    na frente do forro; manto em sino (base) com lasca de sombra do lado direito."""
    A.grupo([(tremer([P(*q) for q in forro], 0.3, A.rnd), T['somb'], 1)])
    for c, w in tentaculos:
        A.grupo([(tremer(tentaculo([P(*q) for q in c], [w * r, w * r * 0.8, w * r * 0.55, w * r * 0.4], 6), 0.2, A.rnd),
                  T['base'], 1)])
    A.grupo([(tremer([P(*q) for q in manto], 0.4, A.rnd), T['base'], 1)],
            [(T['somb'], [P(*q) for q in sombra])] + list(detalhes))


def fecho(A, P, r, rx=0.24, runa=False):
    """fecho de osso do manto, na ponta de baixo do capuz, com um toque do brilho (ou uma runa)."""
    f = blob(*P(0, 1.85), rx * r, 0.85 * rx * r, 8, A.rnd, 0.08)
    if runa:
        det = [(BRILHO, membro([P(-0.12, 1.72), P(0.02, 1.86), P(-0.08, 2.0)], [0, 0.12 * r, 0])),
               (BRILHO, membro([P(0.1, 1.72), P(0.14, 2.0)], [0.09 * r, 0]))]
    else:
        det = [(BRILHO, blob(*P(0, 1.85), 0.08 * r, 0.08 * r, 5, A.rnd, 0.1))]
    A.grupo([(f, OSSO, 0.6)], det)


def heroi_b1(k, d, T=HEROI, seed=71, v=0):
    """'Olho no escuro': a versao mais limpa. Capuz em triangulo com a ponta em gancho caindo para tras,
    vazio com o olho enorme e o halo, manto em sino com a barra rasgada, uma garra de osso grande a direita."""
    A = Arte(seed, k, d); r = 16
    P = lambda dx, dy: (50 + dx * r, 45 + dy * r)
    vb, vp, vg = (v, v, v) if isinstance(v, int) else v
    barras = [  # 0: 5 pontas desiguais; 1: 4 pontas grandes; 2: 6 pontas curtas
        [(-3.05, 3.65), (-2.55, 3.25), (-2.38, 3.42), (-2.15, 3.1), (-1.75, 3.9), (-1.25, 3.15), (-0.45, 4.05), (0.05, 3.25),
         (0.32, 3.45), (0.55, 3.15), (1.0, 3.75), (1.5, 3.1), (2.25, 3.72)],
        [(-3.1, 3.8), (-2.15, 3.15), (-1.35, 4.0), (-0.55, 3.2), (0.45, 3.95), (1.2, 3.2), (2.3, 3.85)],
        [(-2.95, 3.6), (-2.5, 3.25), (-2.0, 3.7), (-1.45, 3.3), (-0.9, 3.75), (-0.3, 3.3), (0.3, 3.8), (0.85, 3.3),
         (1.4, 3.65), (1.85, 3.3), (2.35, 3.6)],
    ]
    pontas = [  # 0: gancho para tras e para baixo; 1: ponta alta em cajado; 2: cone dobrado em angulo, sem curva
        ([(-0.3, -2.35), (-0.95, -2.6), (-1.65, -2.5), (-2.15, -2.05), (-2.35, -1.5), (-2.15, -1.1)], [0.62, 0.5, 0.4, 0.3, 0.18, 0]),
        ([(-0.3, -2.35), (-0.5, -3.0), (-1.05, -3.35), (-1.65, -3.2), (-1.85, -2.75), (-1.65, -2.45)], [0.62, 0.5, 0.4, 0.3, 0.18, 0]),
        ([(-0.3, -2.35), (-1.0, -2.55), (-1.8, -2.45), (-2.45, -2.2), (-2.95, -2.15)], [0.62, 0.48, 0.36, 0.22, 0]),
    ]
    barra(A, T, P, r, OMBROS[0] + barras[vb] + OMBROS[1],
          [([(-1.25, 2.95), (-1.35, 3.6), (-1.65, 3.95), (-2.0, 4.0)], 0.38),
           ([(0.55, 2.95), (0.6, 3.6), (0.85, 3.95), (1.15, 3.95)], 0.36)])
    capuz_com_olho(A, T, P, r, pontas[vp])
    fecho(A, P, r)
    garra(A, T, P, r, *GARRAS[vg])
    return A


def heroi_b2(k, d, T=HEROI, seed=73, v=0):
    """'Monge de osso': mais pesado e "armadura". Ombreiras de placas de osso largas (a da garra maior),
    osso no capuz (mitra, esporoes ou anel na ponta), fecho grande com runa brilhando, 4 pontas largas, garra grande."""
    A = Arte(seed, k, d); r = 16
    P = lambda dx, dy: (50 + dx * r, 45 + dy * r)
    vc, vg = ((0, 0), (1, 2), (2, 1))[v] if isinstance(v, int) else v
    hem = [(-3.2, 3.7), (-2.3, 3.15), (-1.45, 3.9), (-0.5, 3.2), (0.5, 3.85), (1.35, 3.15), (2.4, 3.75)]
    manto = [(-2.05, 1.1), (-2.5, 1.85), (-2.85, 2.7)] + hem + [(3.05, 3.3), (2.75, 2.45), (2.4, 1.75), (2.05, 1.1)]
    barra(A, T, P, r, manto, [([(-1.0, 3.0), (-1.0, 3.5), (-1.25, 3.8), (-1.55, 3.85)], 0.38)],
          forro=[(-2.7, 2.5), (2.7, 2.5), (2.85, 3.55), (1.4, 3.6), (0.0, 3.65), (-1.4, 3.65), (-2.8, 3.6)])
    ossos = [  # 0: mitra de osso na ponta do capuz; 1: 2 esporoes para tras (o de tras maior); 2: anel de osso na ponta em gancho
        [([(-0.35, -2.0), (-0.45, -2.75), (-0.75, -3.25), (-1.15, -3.45)], 0.85)],
        [([(-0.9, -1.75), (-1.45, -2.3), (-2.1, -2.5), (-2.6, -2.35)], 0.55), ([(-0.1, -2.15), (-0.45, -2.75), (-1.0, -3.05)], 0.48)],
        [],
    ]
    for c, w in ossos[vc]:   # atras do capuz: o contorno dele corta a base
        A.grupo([(tentaculo([P(*q) for q in c], [w * r, w * r * 0.65, w * r * 0.3, 0], 6), OSSO, 0.9)])
    ponta = ([(-0.3, -2.35), (-0.95, -2.6), (-1.65, -2.5), (-2.15, -2.05), (-2.35, -1.5), (-2.15, -1.1)],
             [0.62, 0.5, 0.4, 0.3, 0.18, 0]) if vc == 2 else None
    capuz_com_olho(A, T, P, r, ponta)
    if vc == 2:
        A.grupo([(blob(*P(-1.85, -2.25), 0.3 * r, 0.22 * r, 7, A.rnd, 0.08, rot=0.7), OSSO, 0.7)])
    # ombreiras: 2 placas de osso por ombro, saindo para fora e para cima (a direita, lado da garra, maior)
    for lado, esc in ((-1, 1.0), (1, 1.2)):
        for ax, ay, comp in ((1.55, 1.2, 1.0), (2.05, 1.7, 0.85)):
            c = [P(lado * ax, ay - 0.1), P(lado * (ax + 0.45 * comp * esc), ay - 0.12 * esc), P(lado * (ax + 0.85 * comp * esc), ay + 0.25 * esc)]
            A.grupo([(tentaculo(c, [0.55 * r * esc, 0.62 * r * esc, 0.4 * r * esc, 0], 6), OSSO, 0.8)],
                    [A.lasca([P(lado * (ax + 0.1), ay + 0.08), P(lado * (ax + 0.45 * comp * esc), ay + 0.05), P(lado * (ax + 0.7 * comp * esc), ay + 0.25 * esc)], 0.4)])
    fecho(A, P, r, 0.36, runa=True)
    garra(A, T, P, r, *GARRAS[vg])
    return A


def heroi_b3(k, d, T=HEROI, seed=79, v=0):
    """'Peregrino do abismo': mais agil. A ponta do capuz e longa e cai para tras como cachecol/tentaculo,
    o manto abre na frente e mostra o forro e os tentaculos, barra varrida para tras, garra grande para a frente."""
    A = Arte(seed, k, d); r = 16
    P = lambda dx, dy: (70 + dx * r, 45 + dy * r)
    vc, vg = ((0, 2), (1, 0), (2, 1))[v] if isinstance(v, int) else v
    caudas = [  # 0: cachecol para tras, quase na horizontal, em S; 1: cai pelas costas ate a barra; 2: sobe como chama
        ([(-0.3, -2.35), (-1.0, -2.65), (-1.7, -2.3), (-2.35, -2.55), (-2.95, -2.3), (-3.35, -1.9), (-3.2, -1.5)], [0.62, 0.5, 0.4, 0.3, 0.22, 0.12, 0]),
        ([(-0.3, -2.35), (-1.3, -2.3), (-2.35, -1.6), (-2.7, -0.4), (-3.15, 0.8), (-3.6, 1.6)], [0.62, 0.52, 0.44, 0.36, 0.28, 0.16]),
        ([(-0.3, -2.35), (-0.75, -2.95), (-0.55, -3.5), (-1.0, -4.0), (-1.6, -4.2)], [0.62, 0.5, 0.4, 0.28, 0.14]),
    ]
    forro = [(-1.0, 1.6), (1.0, 1.6), (1.4, 3.45), (0.6, 3.55), (-0.3, 3.5), (-1.3, 3.55)]
    aba_e = [(-1.95, 1.1), (-2.4, 1.9), (-2.95, 2.75), (-3.55, 3.55), (-2.75, 3.3), (-2.25, 3.9), (-1.65, 3.3), (-1.05, 3.75),
             (-0.7, 2.6), (-0.45, 1.6)]
    aba_d = [(0.4, 1.6), (0.75, 2.5), (1.0, 3.75), (1.55, 3.3), (2.2, 3.7), (2.45, 2.6), (2.25, 1.8), (1.95, 1.1)]
    A.grupo([(tremer([P(*q) for q in forro], 0.3, A.rnd), T['somb'], 1)])
    for c, w in (([(-0.5, 2.6), (-0.45, 3.35), (-0.75, 3.8), (-1.05, 3.9)], 0.36), ([(0.1, 2.5), (0.25, 3.4), (0.55, 3.85), (0.85, 3.9)], 0.4)):
        A.grupo([(tremer(tentaculo([P(*q) for q in c], [w * r, w * r * 0.8, w * r * 0.55, w * r * 0.4], 6), 0.2, A.rnd), T['base'], 1)])
    A.grupo([(tremer([P(*q) for q in aba_e], 0.4, A.rnd), T['base'], 1), (tremer([P(*q) for q in aba_d], 0.4, A.rnd), T['base'], 1)],
            [(T['somb'], [P(*q) for q in [(1.95, 1.2), (2.25, 1.9), (2.45, 2.6), (2.2, 3.7), (2.0, 2.7), (1.6, 1.5)]])])
    capuz_com_olho(A, T, P, r, caudas[vc])
    fecho(A, P, r, 0.22)
    garra(A, T, P, r, *GARRAS[vg])
    return A


# ---------------------------------------------------------------- "O Vigia" (B1 escolhido, acabamento v3)
# O olho espia do escuro: o vazio aparece em volta dele e a luz sai do olho para baixo. FRACO e o brilho fraco
# (ciano escuro, L 65), so embaixo: meia-lua sob o olho e reflexo na borda de baixo da abertura. Em cima, escuro.
FRACO = '#0f4f4d'
GANCHO = ([(-0.3, -2.35), (-0.95, -2.6), (-1.65, -2.5), (-2.15, -2.05), (-2.35, -1.5), (-2.15, -1.1)],
          [0.62, 0.5, 0.4, 0.3, 0.18, 0])   # a ponta do capuz em gancho do B1
# capuz do B1 5% mais largo (o vazio cresceu 5%) e com a frente mais baixa (gola): a abertura fica fechada embaixo
# e o reflexo tem onde bater
CAPUZ_VIGIA = [(x * 1.05, y) for x, y in CAPUZ[:14]] + [(1.55, 2.0), (0.8, 2.12), (0.0, 2.3), (-0.85, 2.12), (-1.55, 2.0)]
SOMBRA_CAPUZ_VIGIA = [(x * 1.05, y) for x, y in SOMBRA_CAPUZ]
# barra mais curta que a do B1, para os pes aparecerem; os vales ficam onde saem os pes e as dobras
BARRA_VIGIA = [(-3.0, 3.5), (-2.45, 3.05), (-1.85, 3.6), (-1.15, 3.0), (-0.45, 3.65), (0.3, 3.05), (1.05, 3.5),
               (1.65, 3.0), (2.3, 3.5)]
FORRO_VIGIA = [(-2.6, 2.5), (2.6, 2.5), (2.7, 3.35), (1.5, 3.4), (0.4, 3.45), (-0.9, 3.45), (-2.6, 3.4)]
PES_VIGIA = [([(-1.1, 2.85), (-1.2, 3.55), (-1.5, 4.0), (-1.95, 4.15)], 0.46),   # 3 pes saindo dos vales, curvando para fora
             ([(0.3, 2.9), (0.3, 3.6), (0.5, 4.05), (0.85, 4.2)], 0.48),
             ([(1.65, 2.85), (1.85, 3.5), (2.2, 3.9), (2.6, 3.95)], 0.42)]
DOBRAS_VIGIA = [([(-1.4, 1.95), (-1.3, 2.4), (-1.18, 2.7), (-1.15, 2.92)], [0, 0.2, 0.3, 0]),   # lascas de sombra dos ombros
                ([(0.15, 2.0), (0.25, 2.45), (0.3, 2.7), (0.3, 2.97)], [0, 0.18, 0.26, 0]),     # descendo ate os vales
                ([(-2.0, 2.1), (-2.2, 2.55), (-2.42, 2.97)], [0, 0.18, 0])]
GARRAS_VIGIA = [  # (manga, larguras, no da mao, dedos), garra na altura do peito; o 1o dedo e a foice grande
    ([(1.9, 1.95), (2.6, 1.72), (3.1, 1.35)], [0.5, 0.6, 0.78], (3.2, 1.25),                       # 0: pata armada
     [([(3.3, 1.1), (3.95, 0.88), (4.5, 1.15), (4.75, 1.75), (4.55, 2.35)], 0.62),
      ([(3.45, 1.4), (3.9, 1.65), (4.1, 2.1), (3.95, 2.5)], 0.42),
      ([(3.15, 1.5), (3.25, 1.9), (3.1, 2.25)], 0.32)]),
    ([(1.6, 1.8), (2.45, 1.7), (3.0, 1.3)], [0.5, 0.58, 0.74], (3.05, 1.2),                       # 1: dedos erguidos
     [([(3.1, 1.05), (3.55, 0.55), (3.7, -0.15), (3.5, -0.75), (3.05, -1.05)], 0.62),
      ([(3.3, 1.15), (3.75, 0.95), (3.95, 0.6), (3.9, 0.25)], 0.42),
      ([(2.9, 1.0), (2.95, 0.6), (2.8, 0.3)], 0.32)]),
    ([(1.6, 1.85), (2.5, 1.95), (3.15, 1.8)], [0.5, 0.58, 0.74], (3.25, 1.75),                    # 2: estendida
     [([(3.35, 1.6), (4.15, 1.55), (4.8, 1.9), (5.0, 2.55), (4.75, 3.1)], 0.62),
      ([(3.45, 1.95), (3.9, 2.3), (3.95, 2.8), (3.75, 3.15)], 0.42),
      ([(3.2, 2.05), (3.2, 2.45), (3.0, 2.75)], 0.32)]),
]


def olho_no_escuro(A, T, P, r, aberto=True):
    """capuz com o gancho e o vazio; o olho (o mesmo Arte.olho) menor que o do B1, para o escuro aparecer em volta.
    Luz do olho so para baixo: borda de BRILHO colada ao anel e meia-lua de FRACO (atras do olho), reflexo FRACO
    na borda de baixo da abertura. Em cima, a sombra do capuz (o proprio vazio) cobre ~13% do topo do branco.
    aberto=False: o olho some no escuro e fica um risco de brilho (as mesmas chamadas ao rnd: o corpo nao muda)."""
    rnd = A.rnd
    cx, cy = P(0, 0)
    rv, ro, topo = 1.8 * r, 0.9 * r, cy - 0.8 * r   # vazio do B1 + 5%; branco ~0,8 do B1 (1,14 r)
    # topo em ponta mais baixa que a do B1 (sobra capuz em cima: a aba que faz a sombra) e o fundo um pouco mais
    # fundo (lugar para a luz embaixo)
    vazio = [(x + (cy - y) * 0.12 * (y < topo), y - (topo - y) * 0.15 * (y < topo) + (y - cy) * 0.06 * (y > cy))
             for x, y in blob(cx, cy + 0.02 * r, rv, rv, 12, rnd, 0.03)]

    def empurrar(p, c, t):   # move p para longe de c (t < 0: para perto)
        dx, dy = p[0] - c[0], p[1] - c[1]
        L = math.hypot(dx, dy)
        return p[0] + dx / L * t, p[1] + dy / L * t

    baixo = []   # arco de baixo do vazio, subdividido, com o seno do angulo (1 = bem embaixo)
    for i in range(len(vazio)):
        p, q = vazio[i], vazio[(i + 1) % len(vazio)]
        for j in range(3):
            s = (p[0] + (q[0] - p[0]) * j / 3, p[1] + (q[1] - p[1]) * j / 3)
            sen = (s[1] - cy) / math.hypot(s[0] - cx, s[1] - cy)
            if sen > 0.65:
                baixo.append((s, sen))
    baixo.sort(key=lambda e: e[0][0])
    reflexo = [s for s, _ in baixo] + [empurrar(s, (cx, cy), -0.13 * r * ((sen - 0.65) / 0.35) ** 0.7) for s, sen in baixo[::-1]]
    A.grupo([(tremer([P(*q) for q in CAPUZ_VIGIA], 0.3, rnd), T['dest'], 1),
             (tentaculo([P(*q) for q in GANCHO[0]], [w * r for w in GANCHO[1]], 9), T['dest'], 1)],
            [(T['base'], [P(*q) for q in SOMBRA_CAPUZ_VIGIA]), (VAZIO, vazio), (FRACO, reflexo)])

    i0, cy = len(A.camadas), cy - 0.08 * r   # o olho um pouco acima do meio: sobra lugar para a luz embaixo
    A.olho(cx, cy, ro)
    anel, c, u = A.camadas[i0][1], (cx * A.k, cy * A.k), r * A.k   # ja em unidades finais

    def faixa(t):   # o anel empurrado para fora t(seno do angulo)
        return [empurrar(p, c, t((p[1] - c[1]) / math.dist(p, c))) for p in anel]
    luz = [(FRACO, faixa(lambda s: 0.3 * u * max(0, (s - 0.3) / 0.7) ** 1.3)),   # so embaixo: os lados ficam escuros
           (BRILHO, faixa(lambda s: 0.17 * u * min(1, max(0, (s - 0.1) / 0.6))))]
    branco = A.camadas[i0 + 1][1]
    ys = [y for _, y in branco]
    y0, H = min(ys), max(ys) - min(ys)
    beira = lambda x: y0 + 0.13 * H - 0.5 * H * ((x - c[0]) / H) ** 2   # arco suave: cobre ~13% no meio
    cima = []
    for i in range(41):
        a = math.pi * (1 + i / 40)
        t = raio(anel, c[0], c[1], a) * 1.04
        q = (c[0] + math.cos(a) * t, c[1] + math.sin(a) * t)
        if q[1] < beira(q[0]):
            cima.append(q)
    xa, xb = cima[-1][0], cima[0][0]
    sombra = cima + [(xa + (xb - xa) * j / 8, beira(xa + (xb - xa) * j / 8)) for j in range(1, 8)]
    if aberto:
        A.camadas[i0:i0] = luz
        A.camadas.append((VAZIO, sombra))
    else:
        del A.camadas[i0:]
        ro_ = ro * A.k
        risco = [(c[0] + x * ro_, c[1] + (0.1 + 0.08 * (1 - x * x)) * ro_) for x in (-0.7, -0.35, 0, 0.35, 0.7)]   # na altura do olho, nao embaixo (viraria boca)
        A.camadas.append((BRILHO, membro(risco, [0, 0.1 * ro_, 0.13 * ro_, 0.1 * ro_, 0])))


def heroi_vigia(k, d, T=HEROI, seed=83, olho='aberto', v=0):
    """'O Vigia' (B1 escolhido, acabamento v3, memoria/ficha-heroi.md): o olho espia do escuro do capuz, a garra
    sai de uma manga na altura do peito, o manto tem dobras e 3 pes de tentaculo saem de baixo da barra.
    Sem fecho no meio (parecia boca). olho='fechado' e o quadro de piscar. v escolhe a pose da garra (miniaturas)."""
    A = Arte(seed, k, d); r = 16
    P = lambda dx, dy: (50 + dx * r, 45 + dy * r)
    dobras = [(T['somb'], membro([P(*q) for q in c], [w * r for w in ws])) for c, ws in DOBRAS_VIGIA]
    barra(A, T, P, r, OMBROS[0] + BARRA_VIGIA + OMBROS[1], PES_VIGIA, forro=FORRO_VIGIA,
          sombra=SOMBRA_MANTO[:4] + [(2.3, 3.55)] + SOMBRA_MANTO[5:], detalhes=dobras)
    garra(A, T, P, r, *GARRAS_VIGIA[v], manga=True)   # antes do capuz: a manga sai de baixo dele
    olho_no_escuro(A, T, P, r, olho == 'aberto')
    return A


if __name__ == '__main__':
    # contorno do heroi = 2,7% da altura do DESENHO (viewBox sem a folga), regra da skill arte-jogo v6; os inimigos
    # ainda usam o viewBox inteiro (2,9-3,2% medidos) e nao mudam para os assets aprovados ficarem identicos
    d_heroi = CONTORNO_PCT * 100 / (1 + 2 * FOLGA)
    piscando = lambda k, dd: heroi_vigia(k, dd, olho='fechado')
    if CONCEITOS:
        for desenho, nome in ((heroi_a, 'hero-a.svg'), (heroi_b, 'hero-b.svg'), (heroi_c, 'hero-c.svg'),
                              (heroi_b1, 'hero-b1.svg'), (heroi_b2, 'hero-b2.svg'), (heroi_b3, 'hero-b3.svg')):
            gerar(desenho, 100, nome, d_heroi)
        gerar(heroi_vigia, 100, 'hero-vigia.svg', d_heroi)
        gerar(piscando, 100, 'hero-vigia-piscando.svg', d_heroi)
    else:
        gerar(heroi_vigia, 100, 'hero.svg', d_heroi)
        gerar(piscando, 100, 'hero-blink.svg', d_heroi)
        gerar(crawler, 55, 'enemy-crawler.svg')
        gerar(flyer, 60, 'enemy-flyer.svg')
        gerar(brute, 180, 'enemy-brute.svg')
        chao()
        gerar(gema_p, 27, 'gem-small.svg')    # cristais de XP: 0,27 / 0,33 / 0,42 do heroi (1,5x a spec original)
        gerar(gema_m, 33, 'gem-medium.svg')
        gerar(gema_g, 42, 'gem-large.svg')
