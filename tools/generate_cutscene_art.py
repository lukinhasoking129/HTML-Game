# Generates the cutscene layers in the shadow-puppet / cut-paper style: one SVG per layer in assets/cutscenes/,
# so the game can move each one with its own parallax. Every layer is drawn in stage units (1280 x 720, the 16:9
# screen); its viewBox is its own bounding box, so the viewBox x/y says where it sits on the stage.
# usage: generate_cutscene_art.py            -> the layers
#        generate_cutscene_art.py --frames   -> the layers plus the still frames (SVG + PNG 1280 x 720) in memoria/arte/cutscenes/
#                                               (a frame whose SVG did not change is not rendered again)
import math, os, random, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_argv, sys.argv = sys.argv, sys.argv[:1]   # generate_art reads its output folder from argv at import time
import generate_art as G                   # noqa: E402  (shapes, the cut outline, the eye, the Watcher and the Matriarch)
sys.argv = _argv

OUT = ROOT / 'assets' / 'cutscenes'
FRAMES = ROOT / 'memoria' / 'arte' / 'cutscenes'
W, H, BAR = 1280, 720, 88                  # stage and letterbox bar (2.35:1 inside a 16:9 screen)
FONT = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts' / 'ariblk.ttf'   # Arial Black, the game's --ag-title

BLACK, BONE, VEIN = G.BLACK, G.BONE, G.VEIN
VOID, GLOW, DIM = G.VOID, G.GLOW, G.DIM_GLOW
TRIM, BASE, SHADE = G.HERO['light'], G.HERO['base'], G.HERO['shadow']
MAG = G.MAGENTA
PALE = '#bdf3ec'                           # the pale cyan of the crack's light (GLOW pulled towards BONE)
WINE = dict(core='#e8838f', hot='#c24a5c', light='#b0213a', base='#85132a', shadow='#5c1036', deep='#2a0814')


def mix(a, b, t):
    """colour between a and b (t = 0..1), so every depth tone stays on the palette's hue line."""
    ca = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(x + (y - x) * t):02x}' for x, y in zip(ca, cb))


def alpha(c, a):
    return c + f'{round(a * 255):02x}'


# ---------------------------------------------------------------- layers
# A layer is a list of items (fill, shape[, attrs]): fill = '#rrggbb[aa]', 'none' or a gradient 'url(#id)'; shape = one
# polygon or a list of them (nonzero winding, so a reversed inner contour is a hole); attrs = extra SVG attributes
# (a blur filter, an opacity). Gradients and filters live in DEFS and each file carries the ones it uses.
DEFS = {}


def contours(shape):
    return shape if isinstance(shape[0][0], (tuple, list)) else [shape]


def blur(sd):
    i = f'blur{sd:.1f}'.replace('.', '_')
    DEFS[i] = (f'<filter id="{i}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">'
               f'<feGaussianBlur stdDeviation="{sd:.1f}"/></filter>')
    return f'filter="url(#{i})"'


def grad(gid, kind, stops, **geo):
    """a gradient in stage units; stops = (offset, colour, opacity)."""
    st = ''.join(f'<stop offset="{o:.3f}" stop-color="{c[:7]}" stop-opacity="{a:.2f}"/>' for o, c, a in stops)
    at = ' '.join(f'{k}="{v}"' if isinstance(v, str) else f'{k}="{v:.1f}"' for k, v in geo.items())
    DEFS[gid] = f'<{kind}Gradient id="{gid}" gradientUnits="userSpaceOnUse" {at}>{st}</{kind}Gradient>'
    return f'url(#{gid})'


def oval(gid, cx, cy, rx, ry, stops):
    """radial gradient stretched to an ellipse."""
    return grad(gid, 'radial', stops, cx=cx, cy=cy, r=rx,
                gradientTransform=f'translate({cx:.1f} {cy:.1f}) scale(1 {ry / rx:.3f}) translate({-cx:.1f} {-cy:.1f})')


def dither(shape, op=0.07):
    """fine grey noise over a dark gradient, so its 8-bit steps don't show as bands."""
    DEFS['dither'] = ('<filter id="dither" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" '
                      'baseFrequency="1.3" numOctaves="1" seed="3"/><feColorMatrix type="saturate" values="0"/></filter>')
    return ('#808080', shape, f'opacity="{op:.2f}" filter="url(#dither)"')


def move(shape, dx, dy):
    return [[(x + dx, y + dy) for x, y in c] for c in contours(shape)]


def drop(shape, sd, dx=0.0, dy=0.0, op=0.6, color=BLACK):
    """the soft shadow a paper layer casts on the layers behind it."""
    return (color, move(shape, dx, dy), f'fill-opacity="{op:.2f}" {blur(sd)}')


def markup(items, vb=None):
    pts = [q for it in items for c in contours(it[1]) for q in c]
    if vb is None:
        x0, x1 = min(x for x, _ in pts), max(x for x, _ in pts)
        y0, y1 = min(y for _, y in pts), max(y for _, y in pts)
        vb = (x0, y0, x1 - x0, y1 - y0)
    lines = []
    for c, shape, *extra in items:
        f = G.fill(c) if c.startswith('#') else f'fill="{c}"'
        lines.append(f'  <path {f} {extra[0] if extra else ""} d="{"".join(G.path(p) for p in contours(shape))}"/>')
    body = '\n'.join(lines)
    used = sorted(set(re.findall(r'url\(#([^)]+)\)', body)))
    if used:
        body = '  <defs>' + ''.join(DEFS[i] for i in used) + '</defs>\n' + body
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}" '
            f'width="{vb[2]:.0f}" height="{vb[3]:.0f}">')
    return head, body


def write_layer(name, items):
    head, body = markup(items)
    (OUT / name).write_text(f'{head}\n{body}\n</svg>\n', encoding='utf-8', newline='\n')
    print(f'{name}: {head.split(chr(34))[3]}, {len(items)} shapes')


def write_fitted(name, items, cx, cy, height):
    """a layer drawn big and placed small: its points are scaled to `height` stage units and centred on (cx, cy). The whole
    drawing goes in one transformed group, so gradients and blurs shrink with it."""
    pts = [q for it in items for c in contours(it[1]) for q in c]
    x0, x1 = min(x for x, _ in pts), max(x for x, _ in pts)
    y0, y1 = min(y for _, y in pts), max(y for _, y in pts)
    k = height / (y1 - y0)
    vb = (cx - (x1 - x0) * k / 2, cy - height / 2, (x1 - x0) * k, height)
    head, body = markup(items, vb)
    tx, ty = vb[0] - x0 * k, vb[1] - y0 * k
    (OUT / name).write_text(f'{head}\n<g transform="translate({tx:.2f} {ty:.2f}) scale({k:.5f})">\n{body}\n</g>\n</svg>\n',
                            encoding='utf-8', newline='\n')
    print(f'{name}: {head.split(chr(34))[3]}, {len(items)} shapes')


def write_placed(name, source, cx, cy, height):
    """a layer that is an existing sprite (assets/<source>), nested whole, `height` stage units tall and centred on (cx, cy)."""
    svg = (ROOT / 'assets' / source).read_text(encoding='utf-8')
    box = re.search(r'viewBox="([^"]+)"', svg).group(1)
    w = height * float(box.split()[2]) / float(box.split()[3])
    x, y = cx - w / 2, cy - height / 2
    inner = svg[svg.index('>', svg.index('<svg')) + 1:svg.rindex('</svg>')].strip()
    (OUT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:.1f} {y:.1f} {w:.1f} {height:.1f}" width="{w:.0f}" height="{height:.0f}">\n'
        f'<svg x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{height:.1f}" viewBox="{box}">\n{inner}\n</svg>\n</svg>\n',
        encoding='utf-8', newline='\n')
    print(f'{name}: {x:.1f} {y:.1f} {w:.1f} {height:.1f}, from {source}')


def cut(p, rnd, step=26, amt=2.2, jit=1.2):
    """scissor edge: long sides get crooked points in between, and every corner moves a little."""
    return G.jitter(G.wobble(p, rnd, step, amt), jit, rnd)


def ellipse(cx, cy, rx, ry, n, rnd, var=0.08, a0=0.0, a1=2 * math.pi):
    k = n if a1 - a0 >= 2 * math.pi - 1e-9 else n - 1
    return [(cx + math.cos(a0 + (a1 - a0) * i / k) * rx * (1 + rnd.uniform(-var, var)),
             cy + math.sin(a0 + (a1 - a0) * i / k) * ry * (1 + rnd.uniform(-var, var))) for i in range(n)]


def rim(p, color, d, rnd, shift=(0, 0)):
    """the lit edge of a paper piece: the piece pushed out by d and shifted towards the light, painted behind it."""
    return (color, [(x + shift[0], y + shift[1]) for x, y in G.outline(p, d, rnd, var=(0.6, 1.4))])


def wall(side, edge, top, bottom, rnd, step=(16, 44), amp=26, ledges=()):
    """a cliff of the abyss: from the screen edge to a crooked inner edge x = edge(t), t = 0 at the top.
    side = +1 for a left wall (its inner edge faces right), -1 for a right one. ledges = (t, reach, thickness)."""
    out_x = -80 if side > 0 else W + 80
    pts, y = [], top
    ledges = sorted(ledges)
    while y < bottom:
        t = (y - top) / (bottom - top)
        if ledges and t >= ledges[0][0]:
            _, reach, th = ledges.pop(0)
            x = edge(t)
            pts += [(x, y), (x + side * reach * 0.55, y + 2), (x + side * reach, y + rnd.uniform(-3, 3)),
                    (x + side * reach * 0.97, y + th * 0.35), (x + side * reach * 0.6, y + th * 0.6), (x + side * 8, y + th)]
            y += th + 6
            continue
        pts.append((edge(t) + side * rnd.uniform(-amp, amp), y))
        y += rnd.uniform(*step)
    pts.append((edge(1) + side * rnd.uniform(-amp, amp), bottom))
    poly = [(out_x, top)] + pts + [(out_x, bottom)]
    return poly if side < 0 else poly[::-1]


# ---------------------------------------------------------------- cut letters from the title font
def glyphs(text, size, rnd, tilt=0.05, lift=0.03, seg=3):
    """text as cut-paper letters: Arial Black outlines with their curves cut in a few straight snips, each letter
    tilted and lifted a little. Returns (letters, width); a letter = its contours (outer and counters, nonzero winding)."""
    from fontTools.ttLib import TTFont
    from fontTools.pens.basePen import BasePen

    class Flat(BasePen):
        def __init__(self, gs):
            super().__init__(gs); self.done, self.cur = [], []
        def _moveTo(self, p): self.cur = [p]
        def _lineTo(self, p): self.cur.append(p)
        def _qCurveToOne(self, a, b):
            p0 = self.cur[-1]
            self.cur += [tuple((1 - t) ** 2 * p0[j] + 2 * (1 - t) * t * a[j] + t * t * b[j] for j in (0, 1))
                         for t in (i / seg for i in range(1, seg + 1))]
        def _curveToOne(self, a, b, c):
            p0 = self.cur[-1]
            self.cur += [tuple((1 - t) ** 3 * p0[j] + 3 * (1 - t) ** 2 * t * a[j] + 3 * (1 - t) * t * t * b[j] + t ** 3 * c[j]
                               for j in (0, 1)) for t in (i / seg for i in range(1, seg + 1))]
        def _closePath(self):
            if len(self.cur) > 2: self.done.append(self.cur)
            self.cur = []
        _endPath = _closePath

    if not FONT.exists():
        sys.exit(f'missing font {FONT} (Arial Black, the title font of the game)')
    font = TTFont(str(FONT))
    gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font['hmtx']
    k = size / font['head'].unitsPerEm
    letters, x = [], 0.0
    for ch in text:
        name = cmap[ord(ch)]
        adv = hmtx[name][0] * k
        pen = Flat(gs); gs[name].draw(pen)
        if pen.done:
            a, dy = rnd.uniform(-tilt, tilt), rnd.uniform(-lift, lift) * size
            c = (x + adv / 2, -0.36 * size)
            letters.append([G.turn(cut([(x + px * k, -py * k + dy) for px, py in cnt], rnd, size * 0.35, size * 0.012, size * 0.006), c, a)
                            for cnt in pen.done])
        x += adv
    return letters, x


def offset(cnts, t, rnd, var=(0.7, 1.3)):
    """every outer contour pushed out by t and every counter pulled in (t < 0: the other way)."""
    big = max(cnts, key=lambda c: abs(G.area(c)))
    sign = 1 if G.area(big) > 0 else -1
    return [G.outline(c, t if (G.area(c) > 0) == (sign > 0) else -t, rnd, var) for c in cnts]


def words(text, x, y, size, rnd, face, edge=None, bevel=None, align='left', **kw):
    """a line of cut letters with its baseline at y. edge = black cut outline (fraction of the size), bevel = darker
    tone showing on the bottom-right of each letter (light from the top-left)."""
    letters, width = glyphs(text, size, rnd, **kw)
    dx = x - {'left': 0, 'center': width / 2, 'right': width}[align]
    letters = [[[(px + dx, py + y) for px, py in c] for c in L] for L in letters]
    items = []
    if edge:
        items += [(BLACK, offset(L, edge * size, rnd)) for L in letters]
    for L in letters:
        if bevel:
            items.append((bevel, L))
            t = 0.035 * size
            items.append((face, [[(px - 0.6 * t, py - 0.7 * t) for px, py in c] for c in offset(L, -t, rnd, (0.9, 1.1))]))
        else:
            items.append((face, L))
    return items


# ---------------------------------------------------------------- light-box pieces shared by the scenes
def circle(cx, cy, r, rnd, n=72, var=0.006):
    return [(cx + math.cos(2 * math.pi * i / n) * r * (1 + rnd.uniform(-var, var)),
             cy + math.sin(2 * math.pi * i / n) * r * (1 + rnd.uniform(-var, var))) for i in range(n)]


def pos(p):   # counter-clockwise, so overlapping pieces merge under nonzero winding
    return p if G.area(p) > 0 else p[::-1]


HERO_IRIS = [(DIM, TRIM), (TRIM, GLOW), (GLOW, PALE), (mix(GLOW, PALE, 0.5), BONE)]   # outer ring -> inner: (edge, lit)
MOTHER_IRIS = [(MAG['shadow'], MAG['base']), (MAG['base'], MAG['light']), (MAG['light'], G.MOTHER_VEIN),
               (G.MOTHER_VEIN, mix(G.MOTHER_VEIN, BONE, 0.6))]


def paper_eye(tag, cx, cy, R, iris, rnd, reflect=False, brim=False):
    """an eye drawn for the big screen in stacked paper: a shaded white ball, veins as overlapping paper strips, an iris
    of cut rings with radial fibres, a deep wine slit and a wet highlight. reflect: a tiny curved magenta eye mirrored
    on the iris; brim: the hood's shadow over the top third."""
    items = [drop(circle(cx, cy, R * 1.05, rnd), R * 0.07, 0, R * 0.05, 0.85)]
    ball = circle(cx, cy, R, rnd)
    items.append((grad(f'{tag}-ball', 'radial', [(0, BONE, 1), (0.5, mix(BONE, '#c7cc9b', 0.45), 1), (0.82, '#a5aa84', 1),
                                                  (1, '#4e5240', 1)], cx=cx, cy=cy, r=R * 1.1, fx=cx - 0.3 * R, fy=cy - 0.25 * R), ball))
    ri = 0.6 * R
    def bez(p0, p1, p2, p3, n=14):
        return [tuple((1 - t) ** 3 * p0[j] + 3 * (1 - t) ** 2 * t * p1[j] + 3 * (1 - t) * t * t * p2[j] + t ** 3 * p3[j] for j in (0, 1))
                for t in (i / (n - 1) for i in range(n))]
    at = lambda a, r: (cx + math.cos(a) * r, cy + math.sin(a) * r)
    for i in range(11):   # veins: soft curves from the rim towards the iris, tapering, with 1 or 2 thin branches
        a = 2 * math.pi * (i + rnd.uniform(-0.35, 0.35)) / 11
        bend = rnd.choice([-1, 1]) * rnd.uniform(0.08, 0.22)
        pts = bez(at(a, R * 0.99), at(a + bend, R * 0.86), at(a - bend * 0.6, R * 0.74), at(a + bend * 0.4, rnd.uniform(1.04, 1.3) * ri))
        w = rnd.uniform(0.032, 0.048) * R
        ws = [w * (1 - j / (len(pts) - 1)) ** 0.8 for j in range(len(pts))]
        strip = G.limb(pts, ws)
        items += [drop(strip, R * 0.008, R * 0.004, R * 0.01, 0.4, '#3a0a1a'), (VEIN, strip),
                  ('#c2707a80', G.limb(pts[:9], [w * 0.28 * (1 - j / 8) for j in range(9)]))]
        for _ in range(rnd.choice([1, 1, 2])):
            j = rnd.randrange(3, 8)
            (x0, y0), (x1, y1) = pts[j], pts[j + 1]
            d = math.atan2(y1 - y0, x1 - x0) + rnd.choice([-1, 1]) * rnd.uniform(0.5, 0.9)
            ln, tw = rnd.uniform(0.1, 0.2) * R, rnd.choice([-1, 1]) * 0.4
            br = bez((x0, y0), (x0 + math.cos(d) * ln * 0.4, y0 + math.sin(d) * ln * 0.4),
                     (x0 + math.cos(d + tw) * ln * 0.75, y0 + math.sin(d + tw) * ln * 0.75), (x0 + math.cos(d + tw * 1.3) * ln, y0 + math.sin(d + tw * 1.3) * ln), 8)
            items.append((VEIN, G.limb(br, [ws[j] * 0.6 * (1 - k / 7) for k in range(8)])))
    radii = [ri, 0.49 * R, 0.38 * R, 0.28 * R, 0.17 * R]
    for k, (edge_c, lit_c) in enumerate(iris):
        r0, r1 = radii[k], radii[k + 1]
        ring = [(cx + math.cos(t) * r0 * f, cy + math.sin(t) * r0 * f) for t, f in
                ((2 * math.pi * j / 64, 1 + 0.025 * math.sin(7 * 2 * math.pi * j / 64 + k) + rnd.uniform(-0.012, 0.012)) for j in range(64))]
        items += [drop(ring, R * 0.02, R * 0.006, R * 0.016, 0.6),
                  (grad(f'{tag}-iris{k}', 'radial', [(r1 / r0, lit_c, 1), (1, edge_c, 1)], cx=cx, cy=cy, r=r0), ring)]
        for j in range(44):   # radial fibres
            t = 2 * math.pi * (j + rnd.uniform(-0.3, 0.3)) / 44
            a0, a1 = r1 * 1.02, r0 * rnd.uniform(0.85, 0.98)
            m = (a0 + a1) / 2
            fib = G.limb([(cx + math.cos(t) * a0, cy + math.sin(t) * a0), (cx + math.cos(t + 0.03) * m, cy + math.sin(t + 0.03) * m),
                          (cx + math.cos(t) * a1, cy + math.sin(t) * a1)], [0, R * 0.011, 0])
            items.append((alpha(lit_c if j % 2 else edge_c, 0.5), fib))
    h, wm = 0.5 * R, 0.085 * R
    ys, ws = [-1, -0.7, -0.35, 0, 0.35, 0.7, 1], [0, 0.55, 0.9, 1, 0.9, 0.55, 0]
    slit = G.limb([(cx + 0.012 * R * y * y, cy + y * h) for y in ys], [2 * wm * w for w in ws])
    items += [drop(slit, R * 0.025, 0, R * 0.012, 0.7), (BLACK, G.outline(slit, R * 0.014, rnd, (0.8, 1.2))),
              (grad(f'{tag}-slit', 'linear', [(0, VEIN, 1), (0.5, '#16040a', 1), (1, VEIN, 1)], x1=cx - wm, y1=cy, x2=cx + wm, y2=cy), slit)]
    if reflect:   # the Matriarch's eye far below, curved by the ball
        rx0, ry0, s = cx + 0.2 * R, cy + 0.13 * R, 0.065 * R
        bend = lambda p: [(x, y - 0.8 * (x - rx0) ** 2 / R) for x, y in p]
        alm = bend([(rx0 + 1.6 * s * math.cos(t), ry0 + 0.75 * s * math.sin(t)) for t in (2 * math.pi * j / 24 for j in range(24))])
        items += [(oval(f'{tag}-refl-glow', rx0, ry0, 4 * s, 2.4 * s, [(0, MAG['light'], 0.7), (1, MAG['light'], 0)]),
                   [(rx0 + 4 * s * math.cos(t), ry0 + 2.4 * s * math.sin(t)) for t in (2 * math.pi * j / 24 for j in range(24))]),
                  (oval(f'{tag}-refl', rx0, ry0, 1.6 * s, 0.75 * s, [(0, G.MOTHER_VEIN, 1), (1, MAG['base'], 1)]), alm),
                  (mix(BONE, G.MOTHER_VEIN, 0.3), bend(circle(rx0, ry0, 0.42 * s, rnd, 12))),
                  (VEIN, G.limb([(rx0, ry0 - 0.38 * s), (rx0, ry0 + 0.38 * s)], [0, 0.14 * s]))]
    items.append((grad(f'{tag}-edge', 'radial', [(0, BLACK, 0), (0.72, BLACK, 0), (1, BLACK, 0.6)], cx=cx, cy=cy, r=R), ball))
    shine = [(cx + math.cos(t) * 0.88 * R, cy + math.sin(t) * 0.88 * R) for t in (2.5 + 1.1 * j / 12 for j in range(13))]
    shine += [(cx + math.cos(t) * 0.72 * R, cy + math.sin(t) * 0.72 * R) for t in (2.55 + 1.0 * j / 12 for j in range(12, -1, -1))]
    items += [(grad(f'{tag}-shine', 'linear', [(0, '#ffffff', 0.75), (1, '#ffffff', 0.08)], x1=cx - 0.88 * R, y1=cy, x2=cx - 0.7 * R, y2=cy),
               shine, blur(R * 0.006)),
              ('#ffffffd9', circle(cx - 0.2 * R, cy - 0.16 * R, 0.045 * R, rnd, 12, 0.08))]
    if brim:
        b = ellipse(cx, cy - 0.98 * R, 2.4 * R, 0.78 * R, 40, rnd, 0.02)
        items.append((grad(f'{tag}-brim', 'linear', [(t / 10, VOID, 1 - (t / 10) ** 2.2) for t in range(11)], x1=cx, y1=cy - 1.74 * R, x2=cx, y2=cy - 0.2 * R),
                      b, blur(R * 0.1)))
    return items


def petal_rings(tag, cx, cy, base, outer, n, lit, dark, seed, half=None, lobes=7, gap=0.18):
    """lids of flesh around an eye as stacked paper petals. base(a) = radius of the eye's opening in direction a,
    outer(a) = how far the flesh reaches. Ring 0, at the back, has the real opening; each ring in front opens wider,
    has bigger petals, is darker and casts a soft shadow on the ones behind. half = 'top' / 'bottom' keeps that half
    (so the two lids can move apart; both halves take the same seed, so their petals meet)."""
    rnd = random.Random(seed)
    clip = ''
    if half:   # each half is clipped to its side, so the shadows of one never smear over the other
        DEFS[f'{tag}-clip'] = (f'<clipPath id="{tag}-clip" clipPathUnits="userSpaceOnUse"><rect x="{cx - 2000:.1f}" '
                               f'y="{cy - 2000 if half == "top" else cy:.1f}" width="4000" height="2000"/></clipPath>')
        clip = f'clip-path="url(#{tag}-clip)"'
    N = 96 if half is None else 48
    a0, a1 = {'top': (math.pi, 2 * math.pi), 'bottom': (0, math.pi), None: (0, 2 * math.pi)}[half]
    angs = [a0 + (a1 - a0) * i / N for i in range(N + (half is not None))]
    rx, ry = outer(0), outer(math.pi / 2)
    items = []
    for k in range(n):
        g, lobe, nl, ph = 1 + gap * k, 0.02 if k == 0 else 0.06 + 0.025 * k, lobes + 2 * k, rnd.random()
        hr = lambda a: base(a) * g * (1 + lobe * (1 - math.sin(math.pi * ((a / (2 * math.pi) * nl + ph) % 1))))
        hole = [(cx + math.cos(a) * hr(a), cy + math.sin(a) * hr(a)) for a in angs]
        po = lambda a: outer(a) * (1 - 0.07 * k) * (1 + 0.07 * (math.sin(math.pi * ((a / (2 * math.pi) * nl + ph + 0.5) % 1)) - 0.5))
        o = [(cx + math.cos(a) * po(a), cy + math.sin(a) * po(a)) for a in angs]   # the outer edge is petals too
        shape = [o, hole[::-1]] if half is None else o + hole[::-1]
        if k:
            items.append(drop(shape, 2.5 + 2 * k, 0, 1.5 + k, 0.8))

        inner = base(0) * g / rx
        lit_k = mix(lit, dark, 0.3 * k)   # only the lid nearest the eye catches its full light
        items.append((oval(f'{tag}-ring{k}', cx, cy, rx, ry, [(inner * 0.97, lit_k, 1), (min(0.97, inner + 0.13), mix(lit_k, dark, 0.6), 1),
                                                              (1, dark, 1)]), shape))
        lip = hole + ([hole[0]] if half is None else [])
        items.append((alpha(mix(lit_k, '#ffffff', 0.3), 0.85 - 0.2 * k), G.limb(lip, [0] + [max(0.8, 2.4 - 0.4 * k)] * (len(lip) - 2) + [0]), blur(0.5)))
    return [(c, sh, f'{at[0] if at else ""} {clip}'.strip()) for c, sh, *at in items]


def watcher_back(tag, x, y, h, rnd, tilt=0.0, rims=(), mirror=True, dim=0.0, bone_dim=None, sil=None):
    """the Watcher seen from behind: the game's puppet without the eye, the hood closed (we see its back, with a seam),
    in the dark tones of a back lit from the front. mirror puts the claw on the left. rims = (colour, (dx, dy), width):
    lit edges painted behind the whole figure, so only the outer silhouette glows. sil = (top, bottom) colours: the cloth
    becomes one near-black silhouette with that faint gradient. Returns (items, head centre)."""
    A = G.watcher(G.SCALE, G.HERO_OUTLINE, seed=83, pose=2)
    k = A.k
    P = lambda dx, dy: ((50 + 16 * dx) * k, (45 + 16 * dy) * k)
    hood, cloak, dark, bone = mix(BLACK, BASE, 0.55), mix(BLACK, SHADE, 0.75), mix(BLACK, SHADE, 0.4), mix(BONE, VOID, 0.45)
    tone = {c: mix(t, BLACK, dim) for c, t in {TRIM: hood, BASE: cloak, SHADE: dark, VOID: hood, DIM: hood}.items()}
    tone[BONE] = mix(bone, BLACK, dim if bone_dim is None else bone_dim)   # the claw can stay lighter than the cloak
    layers = [(tone.get(c, c), p) for c, p in A.layers[:A.marks[-1][0]]]
    layers += [(BLACK, G.limb([P(0.15, -2.2), P(0.3, -1.0), P(0.15, 0.6), P(0.0, 1.85)], [0, 2.2 * k, 1.8 * k, 0])),   # back seam
               (dark, G.limb([P(-2.0, 1.95), P(0.0, 2.2), P(2.1, 1.98)], [0, 3 * k, 0]))]                            # under the hood
    xs = [q[0] for _, p in layers for q in p]
    ys = [q[1] for _, p in layers for q in p]
    xm, y1 = (min(xs) + max(xs)) / 2, max(ys)
    s, ca, sa, m = h / (y1 - min(ys)), math.cos(tilt), math.sin(tilt), -1 if mirror else 1
    T = lambda p: [(x + u * ca - v * sa, y + u * sa + v * ca) for u, v in (((px - xm) * s * m, (py - y1) * s) for px, py in p)]
    shell = [T(p) for c, p in layers if c == BLACK]
    items = [(c, [(qx + dx, qy + dy) for qx, qy in G.outline(p, wd, rnd)], blur(0.5)) for c, (dx, dy), wd in rims for p in shell]
    if sil:
        pts = [q for _, p in layers for q in T(p)]
        cloth = grad(f'{tag}-sil', 'linear', [(0, sil[0], 1), (1, sil[1], 1)], x1=0, y1=min(y for _, y in pts), x2=0, y2=max(y for _, y in pts))
        layers = [(c if c in (BLACK, tone[BONE]) else cloth, p) for c, p in layers]
    items += [(c, T(p)) for c, p in layers]
    return items, T([P(0, 0)])[0]


# ---------------------------------------------------------------- scene 1: the abyss (cold light from a crack above)
AIR = [mix(VOID, TRIM, t) for t in (0.0, 0.14, 0.28, 0.45)]
FAR, MID, NEAR = mix(VOID, SHADE, 0.55), mix(BLACK, VOID, 0.7), mix(BLACK, VOID, 0.18)
FLESH = mix(BLACK, MAG['shadow'], 0.5)


def paper_wall(tag, p, side, x_in, tone, rnd, b=0.0, rim_c=PALE, rim_a=0.55, light=0.12):
    """a cliff as a lit paper layer: soft shadow on the layer behind (towards the shaft), a gradient that is lighter at
    the edge facing the shaft of light, and a pale rim only on that side and on top."""
    lit = mix(tone, mix(GLOW, PALE, 0.5), light)
    return [drop(p, 14, side * 12, 6, 0.6),
            (alpha(rim_c, rim_a), [(x + side * 2.4, y - 1.6) for x, y in G.outline(p, 2.0, rnd, (0.6, 1.4))], blur(0.6)),
            (grad(f'{tag}-fill', 'linear', [(0, lit, 1), (0.35, tone, 1), (1, mix(tone, BLACK, 0.4), 1)],
                  x1=x_in + side * 40, y1=300, x2=x_in - side * 260, y2=300), p, blur(b) if b else '')]


def stones(tag, side, edge, top, bottom, tone, rnd, n=8):
    """cut stones and cracks inside a near wall, so it isn't one flat sheet."""
    out = []
    for k in range(n):
        y = rnd.uniform(top + 40, bottom - 40)
        x = edge((y - top) / (bottom - top)) - side * rnd.uniform(45, 150)
        rx, ry = rnd.uniform(16, 42), rnd.uniform(12, 30)
        st = cut(G.blob(x, y, rx, ry, rnd.randint(6, 9), rnd, 0.25, rnd.uniform(0, 3)), rnd, 14, 1.5, 0.8)
        face = mix(tone, MID, 0.45)
        out += [drop(st, 4, side * 2, 3, 0.7),
                (alpha(PALE, 0.22), [(qx + side * 1.6, qy - 1.2) for qx, qy in G.outline(st, 1.2, rnd)]),
                (grad(f'{tag}-st{k}', 'linear', [(0, mix(face, PALE, 0.12), 1), (1, tone, 1)], x1=x + side * rx, y1=y - ry, x2=x - side * rx, y2=y + ry), st)]
    for k in range(5):
        y = rnd.uniform(top + 60, bottom - 60)
        x = edge((y - top) / (bottom - top)) - side * rnd.uniform(10, 40)
        c = G.curve([(x, y), (x - side * rnd.uniform(30, 60), y + rnd.uniform(-30, 30)), (x - side * rnd.uniform(70, 130), y + rnd.uniform(-50, 50))], 7)
        out += [(alpha(BLACK, 0.8), G.limb(c, [3.5, 3, 2.5, 2, 1.4, 0.8, 0])),
                (alpha(PALE, 0.18), G.limb([(qx + side * 1.5, qy - 1) for qx, qy in c[:5]], [1, 1, 0.8, 0.5, 0]))]
    return out


def root(x, length, w, sway, side, rnd, b=1.0):
    """a root hanging from the top, curling, with a rootlet; its edge facing the shaft catches the light."""
    c = [(x, 30), (x + sway * 0.3, 30 + length * 0.35), (x + sway, 30 + length * 0.7), (x + sway * 0.5, 30 + length * 0.9),
         (x + sway * 0.2 - side * 8, 30 + length)]
    body = G.jitter(G.tentacle(c, [w, w * 0.75, w * 0.5, w * 0.3, 0], 12), 0.8, rnd)
    j = 30 + length * 0.45
    let = G.tentacle([(x + sway * 0.45, j), (x + sway * 0.45 + side * 18, j + 22), (x + sway * 0.45 + side * 22, j + 50)], [w * 0.35, w * 0.2, 0], 6)
    out = []
    for part in (body, let):
        out += [drop(part, 6, side * 6, 5, 0.55),
                (alpha(PALE, 0.6), [(qx + side * 1.8, qy) for qx, qy in G.outline(part, 1.4, rnd)], blur(0.8)),
                (NEAR, part, blur(b))]
    return out


def intro_layers():
    rnd = random.Random(301)
    L = {}
    cx = 650
    sky = [(VOID, [(-80, -80), (W + 80, -80), (W + 80, H + 80), (-80, H + 80)])]
    for i, (rx, ry) in enumerate([(520, 470), (330, 330), (170, 200)]):   # the air lit from above, in paper steps
        sky.append((AIR[i + 1], cut(ellipse(cx, 110, rx, ry, 16, rnd, 0.1, 0, math.pi) + [(cx - rx, 100), (cx + rx, 100)], rnd, 40, 4)))
    L['intro-sky.svg'] = sky

    far = []
    for side, edge, ledge in ((1, lambda t: 470 + 40 * t, [(0.38, 46, 18)]), (-1, lambda t: 840 - 30 * t, [(0.6, 52, 20)])):
        p = cut(wall(side, edge, 40, 700, rnd, (24, 60), 30, ledge), rnd)
        far += paper_wall(f'far{side}', p, side, edge(0.5), FAR, rnd, 0.8, rim_a=0.4, light=0.22)
    ceiling = cut([(300, 20), (980, 20), (980, 112), (840, 128), (760, 118), (700, 134), (cx + 40, 124), (cx, 138),
                   (cx - 50, 126), (560, 134), (470, 118), (300, 126)], rnd, 30, 3)
    far.append((FAR, ceiling))
    L['intro-wall-far.svg'] = far

    deep = []   # the farthest cliffs, barely darker than the lit air: depth inside the shaft of light
    for side, edge in ((1, lambda t: 545 + 25 * t), (-1, lambda t: 770 - 20 * t)):
        deep.append((mix(AIR[2], FAR, 0.45), cut(wall(side, edge, 150, 700, rnd, (20, 50), 18), rnd, 24, 2.5), blur(1.6)))
    L['intro-wall-deep.svg'] = deep

    crack = [(cx - 110, 124), (cx - 60, 117), (cx - 20, 122), (cx + 15, 111), (cx + 55, 118), (cx + 100, 114),
             (cx + 55, 126), (cx + 10, 122), (cx - 25, 131), (cx - 70, 126)]
    light = []
    for w0, w1, y1, op in ((40, 230, 470, 0.07), (24, 140, 400, 0.08), (10, 70, 320, 0.1)):   # shorter = brighter near the crack
        ray = [(cx - w0, 124), (cx + w0, 124), (cx + w1 * 0.55, y1), (cx - w1 * 0.45, y1)]
        light.append((alpha(PALE, op), cut(ray, rnd, 60, 5, 2)))
    for t, c in ((12, GLOW), (6, PALE)):
        light.append((c, G.outline(crack, t, rnd, var=(0.5, 1.6))))
    light.append((BONE, crack))
    L['intro-light.svg'] = light

    L['intro-fog.svg'] = [(alpha(mix(VOID, GLOW, 0.3), a), cut([(330, y), (500, y - 8), (700, y + 4), (900, y - 6), (980, y),
                                                               (980, y + h), (760, y + h + 6), (560, y + h - 4), (330, y + h)], rnd, 40, 5))
                          for y, h, a in ((400, 22, 0.12), (470, 30, 0.16))]

    mid = []
    for side, edge, ledges in ((1, lambda t: 300 + 40 * math.sin(t * 3), [(0.72, 70, 26)]),
                               (-1, lambda t: 1010 - 30 * t, [(0.42, 190, 30)])):
        p = cut(wall(side, edge, 60, 760, rnd, (20, 50), 30, ledges), rnd)
        mid += paper_wall(f'mid{side}', p, side, edge(0.5), MID, rnd, light=0.1)
    L['intro-wall-mid.svg'] = mid

    near = []
    for side, edge in ((1, lambda t: 140 + 70 * (t - 0.5) ** 2 * 4), (-1, lambda t: 1170 - 40 * math.sin(t * 2.5))):
        near += paper_wall(f'near{side}', cut(wall(side, edge, -40, 760, rnd, (30, 70), 36), rnd, 30, 4), side, edge(0.5), NEAR, rnd, rim_a=0.35, light=0.04)
        near += stones(f'near{side}', side, edge, -40, 760, NEAR, rnd)
    rock = cut([(-80, 606), (180, 596), (300, 622), (420, 616), (500, 640), (500, 760), (-80, 760)], rnd, 30, 4)
    near += paper_wall('nearrock', rock, 1, 440, NEAR, rnd, rim_a=0.3, light=0.04)
    for x, length, w, sway, side in ((330, 190, 20, 26, 1), (372, 120, 13, -14, 1), (205, 250, 30, 34, 1),
                                     (975, 220, 22, -30, -1), (1030, 140, 15, 18, -1), (1110, 280, 32, -26, -1)):   # roots in front
        near += root(x, length, w, sway, side, rnd)
    L['intro-wall-near.svg'] = near

    # the Matriarch's eye at the bottom of the abyss, half open between lids of petals (top and bottom are separate
    # layers, so the eye can open)
    ex, ey, r = cx - 5, 540, 92
    mound = cut(ellipse(ex, ey + 70, 3.4 * r, 1.45 * r, 18, rnd, 0.06), rnd, 30, 3)
    L['matriarch-eye.svg'] = [(oval('mound', ex, ey + 40, 3.4 * r, 1.6 * r, [(0, mix(FLESH, MAG['base'], 0.3), 1), (1, FLESH, 1)]), mound)] \
        + paper_eye('meye', ex, ey, r, MOTHER_IRIS, rnd)
    w = 1.12 * r
    almond = ([(ex + w * math.cos(a), ey - 0.78 * r * math.sin(a)) for a in (i * math.pi / 16 for i in range(17))]
              + [(ex + w * math.cos(a), ey - 0.5 * r * math.sin(a)) for a in (math.pi + i * math.pi / 16 for i in range(1, 16))])
    opening = lambda a: G.radius(almond, ex, ey, a)
    reach = lambda a: 1 / math.hypot(math.cos(a) / (2.2 * r), math.sin(a) / (1.45 * r))
    for half in ('top', 'bottom'):
        L[f'matriarch-lid-{half}.svg'] = petal_rings(f'mlid-{half}', ex, ey, opening, reach, 4, mix(MAG['light'], '#6f6478', 0.38), FLESH, 331, half, lobes=6)
    halo = ellipse(ex, ey, 2.6 * r, 1.5 * r, 40, rnd, 0.03)
    L['matriarch-glow.svg'] = [(oval('mglow', ex, ey, 2.6 * r, 1.5 * r, [(0.3, MAG['light'], 0.16), (1, MAG['light'], 0)]), [halo, almond[::-1]])]

    # the Watcher on the tip of the right ledge, from behind, looking down at the eye; his own eye is hidden but its
    # light spills forward: a cyan beam towards her, a glow around the front of his hood and a pool on the ledge
    x, y, h = 838, 372, 94
    fig, head = watcher_back('w1', x, y, h, rnd, tilt=-0.17, sil=('#05090d', '#030608'), bone_dim=0.45,
                             rims=[(alpha(PALE, 0.7), (0, -1.2), 1.0), (alpha(MAG['light'], 0.9), (0.4, 1.6), 1.3),
                                   (GLOW, (-1.8, 0.6), 1.8)])
    fx, fy = head[0] - 0.3 * h, head[1] + 0.12 * h   # where his eye looks from
    dx, dy = ex - fx, ey - fy
    n = math.hypot(dx, dy); px, py = -dy / n, dx / n
    beam = [(fx + px * 14, fy + py * 14), (ex + px * 150, ey - 30 + py * 150), (ex - px * 150, ey - 30 - py * 150), (fx - px * 14, fy - py * 14)]
    spill = ellipse(fx, fy, 0.55 * h, 0.5 * h, 24, rnd, 0.02)
    pool = ellipse(x - 34, y + 1, 52, 9, 20, rnd, 0.03)
    L['watcher-silhouette.svg'] = [
        (grad('w1-beam', 'linear', [(0, PALE, 0.5), (0.5, GLOW, 0.16), (1, GLOW, 0)], x1=fx, y1=fy, x2=ex, y2=ey), beam, blur(4)),
        (oval('w1-spill', fx, fy, 0.55 * h, 0.5 * h, [(0, PALE, 0.85), (0.35, GLOW, 0.5), (1, GLOW, 0)]), spill),
        (oval('w1-pool', x - 34, y + 1, 52, 9, [(0, PALE, 0.9), (1, GLOW, 0)]), pool, blur(1.5))] + fig
    return L


# ---------------------------------------------------------------- scene 2: the Watcher's eye, a paper light box
def arch(cx, by, s, rnd, lean=0.0, wob=0.0):
    """the hood's opening: a pointed arch, wide at the bottom; s scales it from the middle of its bottom edge (cx, by).
    lean < 0 lets the tip fall to the left (and a little lower), wob makes each sheet's cut its own."""
    ctrl = [(-330, -30), (-360, -180), (-330, -340), (-250, -490), (-130, -600), (-30, -660), (60, -620), (190, -520),
            (290, -380), (345, -220), (330, -30), (150, 0), (0, 12), (-160, 0)]
    pts = []
    for x, y in ctrl:
        u = -y / 660   # 0 at the bottom, 1 at the tip
        pts.append((cx + (x + lean * 260 * u ** 2 + rnd.uniform(-wob, wob)) * s,
                    by + (y - lean * 140 * u ** 3 + rnd.uniform(-wob, wob) * 0.6) * s))
    return cut(G.curve(pts + pts[:1], 60)[:-1], rnd, 30, 4, 1.5)


def crease(p, ux, uy, ln, wd, lit, b, rnd):
    """a fold of cloth: a curved crease with its shadow on one side and the light on the other."""
    bendx, bendy = -uy * rnd.uniform(-0.3, 0.3) * ln, ux * rnd.uniform(-0.3, 0.3) * ln
    c = G.curve([p, (p[0] + ux * ln * 0.45 + bendx, p[1] + uy * ln * 0.45 + bendy), (p[0] + ux * ln, p[1] + uy * ln)], 8)
    side = lambda t: [(x - uy * wd * t, y + ux * wd * t) for x, y in c]
    ws = [wd * math.sin(math.pi * (j + 0.5) / 8) for j in range(8)]
    return [(alpha(BLACK, 0.55), G.limb(side(0.35), ws), blur(2 + b)),
            (alpha(lit, 0.5), G.limb(side(-0.55), [w * 0.55 for w in ws]), blur(1.5 + b))]


def eye_layers():
    """the light comes from the eye, inside and behind: 6 sheets of hood cloth, each darker, blurrier and with a wider
    opening than the one behind it, each casting a soft shadow on it, their inner edges lit cyan from below."""
    rnd = random.Random(401)
    L = {}
    cx, cy, R, by = 640, 352, 182, 598
    back = [(-80, -80), (W + 80, -80), (W + 80, H + 80), (-80, H + 80)]
    L['watcher-eye-close.svg'] = [
        (grad('void', 'radial', [(0, mix(VOID, GLOW, 0.35), 1), (0.45, VOID, 1), (1, mix(BLACK, VOID, 0.5), 1)], cx=cx, cy=cy + 0.3 * R, r=2.6 * R), back),
        (oval('backglow', cx, cy + 0.15 * R, 1.75 * R, 1.6 * R, [(0.5, GLOW, 0.45), (1, GLOW, 0)]),
         ellipse(cx, cy + 0.15 * R, 1.75 * R, 1.6 * R, 48, rnd, 0.01))] + paper_eye('veye', cx, cy, R, HERO_IRIS, rnd, reflect=True, brim=True) \
        + [dither(back)]

    dust = [(oval('beam', cx, cy + 1.25 * R, 1.6 * R, 0.85 * R, [(0, GLOW, 0.22), (1, GLOW, 0)]), ellipse(cx, cy + 1.25 * R, 1.6 * R, 0.85 * R, 40, rnd, 0.02))]
    for i in range(80):   # motes in the light: sharp near, soft and big out of focus
        a, d = rnd.uniform(0, 2 * math.pi), rnd.random() ** 0.6
        mx, my = cx + math.cos(a) * d * 1.9 * R, cy + 0.85 * R + math.sin(a) * d * 1.0 * R
        soft = rnd.random() < 0.3
        rr = rnd.uniform(2.5, 6) if soft else rnd.uniform(0.7, 2.2)
        dust.append((alpha(rnd.choice([PALE, GLOW, BONE]), rnd.uniform(0.2, 0.4) if soft else rnd.uniform(0.45, 0.95)),
                     circle(mx, my, rr, rnd, 8, 0.1), blur(rr * 0.6) if soft else blur(0.3)))
    L['watcher-dust.svg'] = dust

    sheets = [(0.98, 0, -0.1, 14, 0), (1.1, 14, -0.3, 26, 0), (1.24, 34, -0.55, 38, 0.8), None, (1.5, 60, -0.9, 50, 2.6), None]
    for i, spec in enumerate(sheets):   # 1 = the innermost sheet, nearest the light; 4 and 6 are flaps that cut in
        lit, dark = mix(mix(TRIM, GLOW, 0.4), mix(BLACK, SHADE, 0.7), min(1, i / 3.2)), mix(BLACK, SHADE, 0.45 - 0.07 * i)
        if spec:
            s, dy, lean, wob, b = spec
            hole = arch(cx, by + dy, s, rnd, lean, wob)
            shape, edge = [back, hole[::-1]], hole + [hole[0]]
            fill = grad(f'hood{i}', 'radial', [(0.42, lit, 1), (0.56, mix(lit, dark, 0.65), 1), (0.8, dark, 1)], cx=cx, cy=cy + 0.4 * R, r=820 * s)
            lipfill = grad(f'hoodlip{i}', 'linear', [(0, GLOW, 0.12), (1, GLOW, 0.95 - 0.14 * i)], x1=cx, y1=by - 660 * s, x2=cx, y2=by)
            folds = [hole[j] for j in rnd.sample(range(len(hole)), 6)]
        elif i == 3:   # the hood's tip, fallen over the left side: a big diagonal fold
            edge = cut(G.curve([(840, -90), (700, 50), (530, 140), (390, 250), (300, 410), (240, 560), (170, 720)], 30), rnd, 30, 5, 1.5)
            shape, b = edge + [(-100, 760), (-100, -100)], 1.6
            fill = grad('hood3', 'linear', [(0, lit, 1), (0.25, mix(lit, dark, 0.6), 1), (1, dark, 1)], x1=420, y1=250, x2=120, y2=60)
            lipfill = grad('hoodlip3', 'linear', [(0, GLOW, 0.2), (1, GLOW, 0.75)], x1=700, y1=0, x2=200, y2=600)
            folds = [edge[j] for j in (9, 15, 21)]
        else:          # the collar in the foreground, out of focus, coming in from the bottom right
            edge = cut(G.curve([(1380, 470), (1180, 560), (980, 612), (760, 636), (420, 650), (-100, 664)], 30), rnd, 40, 6, 2)
            shape, b = edge + [(-100, 780), (1380, 780)], 5
            fill = grad('hood5', 'linear', [(0, mix(lit, dark, 0.4), 1), (0.3, dark, 1), (1, BLACK, 1)], x1=980, y1=600, x2=1120, y2=760)
            lipfill = alpha(GLOW, 0.6)
            folds = []
        sheet = [drop(shape, 12 + 3 * i, 0, 7, 0.8), (fill, shape, blur(b) if b else '')]
        for p in folds:
            ux, uy = p[0] - cx, p[1] - cy - 0.3 * R
            n = math.hypot(ux, uy)
            sheet += crease(p, ux / n, uy / n, rnd.uniform(90, 200), rnd.uniform(16, 28), lit, b, rnd)
        sheet.append((lipfill, G.limb(edge, [0] + [3.4 - 0.4 * min(i, 4)] * (len(edge) - 2) + [0]), blur(1.0 + 0.6 * i)))
        L[f'watcher-hood-{i + 1}.svg'] = sheet
    return L


# ---------------------------------------------------------------- scene 3: Boss Rush, the Matriarch against a wine light
def rush_layers(dead=False):
    """the Matriarch, bigger than the frame, in 3 depths of paper (back tentacles, crown, body with its front legs), each
    casting a soft shadow on the one behind; the backlight only rims the outer silhouette. dead: only her layer, with the
    eye shut under its lids, no shafts and the veins gone dark (same seed and draws, so she stands exactly where she was)."""
    rnd = random.Random(501)
    p = 'dead-' if dead else ''   # own gradient ids, so the two versions never overwrite each other's defs
    L = {}
    M = G.matriarch(1, 6)
    x0, x1, y0, y1 = M.bbox()
    s = 2.9
    T = lambda p: [(1330 - (x1 - px) * s, 700 - (y1 - py) * s) for px, py in p]
    (ex, ey), re_ = T([(108, 84)])[0], 33 * s
    lx, ly = ex - 20, ey - 40   # the heart of the wine light, behind her eye

    back = [(grad('wine', 'radial', [(0, WINE['core'], 1), (0.12, WINE['hot'], 1), (0.26, WINE['light'], 1), (0.45, WINE['base'], 1),
                                     (0.7, WINE['shadow'], 1), (1, WINE['deep'], 1)], cx=lx, cy=ly, r=900),
             [(-80, -80), (W + 80, -80), (W + 80, H + 80), (-80, H + 80)])]
    L['rush-backlight.svg'] = back

    marks = M.marks
    depths = [(range(marks[0][0], marks[3][1]), mix(BLACK, WINE['shadow'], 0.45), 1.2),               # back tentacles
              (range(marks[4][0], marks[8][1]), mix(BLACK, WINE['deep'], 0.85), 1.0),               # crown
              (range(marks[9][0], marks[17][1]), None, 0)]   # lash, body and front legs: one piece of paper, one fill
    shell = [T(M.layers[i][1]) for rg, _, _ in depths for i in rg if M.layers[i][0] == BLACK]
    rimfill = grad(p + 'rim', 'radial', [(0, WINE['core'], 1), (0.5, WINE['core'], 0.9), (1, WINE['hot'], 0)], cx=lx, cy=ly - 60, r=640)
    haze = grad(p + 'haze', 'radial', [(0, WINE['core'], 0.3), (1, WINE['core'], 0)], cx=lx, cy=ly - 60, r=600)
    items = [(haze, [pos(G.outline(p, 16, rnd)) for p in shell], blur(9)),
             (rimfill, [pos(G.outline(p, 4.5, rnd, (0.6, 1.3))) for p in shell], blur(0.8))]
    bx, by = T([(114, 104)])[0]
    body = oval(p + 'body', bx - 60, by - 20, 330, 330, [(0, mix(BLACK, MAG['shadow'], 0.8), 1), (0.6, mix(BLACK, WINE['shadow'], 0.45), 1),
                                                     (1, mix(BLACK, WINE['deep'], 0.6), 1)])
    for d, (rg, tone, b) in enumerate(depths):
        polys = [pos(T(M.layers[i][1])) for i in rg if M.layers[i][0] != G.MOTHER_VEIN]
        if d:
            items.append(drop(polys, 8, 0, 9, 0.75))
        items.append((tone or body, polys, blur(b) if b else ''))
        if tone is None:   # the body's lit border, where the wine light wraps round its top and sides
            bulb = T(next(p for c, p in M.layers[marks[11][0]:marks[11][1]] if c == MAG['base']))
            top = [q for q in bulb if q[1] < by + 60]
            top.sort(key=lambda q: (math.atan2(q[1] - by, q[0] - bx) - math.pi / 2) % (2 * math.pi))
            items.append((alpha(WINE['hot'], 0.75), G.limb(top, [0] + [9] * (len(top) - 2) + [0]), blur(3)))
        for i in rg:
            if M.layers[i][0] == G.MOTHER_VEIN:
                v = T(M.layers[i][1])
                items += [(DEAD_VEIN, v)] if dead else [(alpha(G.MOTHER_VEIN, 0.8), v, blur(3)), (G.MOTHER_VEIN, v)]
    if dead:
        items += petal_rings('dlid', ex, ey, lambda a: re_ * 0.97, lambda a: re_ / math.hypot(math.cos(a) / 1.6, math.sin(a) / 1.45),
                             4, mix(MAG['shadow'], WINE['shadow'], 0.3), mix(BLACK, WINE['shadow'], 0.5), 502, lobes=8, gap=0.12)
        items += shut_eye('deye', ex, ey, re_, mix(MAG['shadow'], '#6f6478', 0.25), mix(BLACK, WINE['shadow'], 0.6), 503, seam=None, low=0.2)
        return {'rush-matriarch-dead.svg': items}
    items += petal_rings('rlid', ex, ey, lambda a: re_ * 0.97, lambda a: re_ / math.hypot(math.cos(a) / 1.6, math.sin(a) / 1.45),
                         4, MAG['light'], mix(BLACK, WINE['shadow'], 0.5), 502, lobes=8, gap=0.12)
    # three broad shafts of light pour out from the rim of her eyeball towards the camera, over her lids, body and legs,
    # in screen mode; the eyeball itself is laid on top so it stays sharp
    screen = 'style="mix-blend-mode:screen"'
    for k, ((tx, ty), wa) in enumerate((((240, 250), 0.17), ((300, 560), 0.14), ((ex + 420, H + 40), 0.2))):
        a0 = math.atan2(ty - ey, tx - ex)
        side = (math.cos(a0 + math.pi / 2), math.sin(a0 + math.pi / 2))
        mouth = [(ex + side[0] * re_ * f, ey + side[1] * re_ * f) for f in (-0.6, 0.6)]
        far = [(ex + math.cos(a0 + wa * (j / 6 - 0.5)) * 1300, ey + math.sin(a0 + wa * (j / 6 - 0.5)) * 1300) for j in range(7)]
        shaft = grad(f'shaft{k}', 'radial', [(0, mix(WINE['core'], BONE, 0.6), 0.75), (0.12, mix(WINE['core'], BONE, 0.3), 0.5),
                                             (0.45, WINE['core'], 0.26), (0.8, WINE['hot'], 0.1), (1, WINE['hot'], 0)], cx=ex, cy=ey, r=1150)
        items.append((shaft, mouth[:1] + far + mouth[1:], f'{blur(2.5)} {screen}'))
    items.append((oval('mouth', ex, ey, re_ * 2.1, re_ * 1.8, [(0.4, mix(WINE['core'], BONE, 0.5), 0.25), (0.7, WINE['core'], 0.1), (1, WINE['core'], 0)]),
                  ellipse(ex, ey, re_ * 2.1, re_ * 1.8, 40, random.Random(0), 0), f'{blur(4)} {screen}'))
    items += paper_eye('reye', ex, ey, re_, MOTHER_IRIS, rnd)
    L['rush-matriarch.svg'] = items


    floor = cut([(-80, 600), (160, 586), (330, 596), (470, 580), (640, 604), (900, 596), (1100, 610), (W + 80, 598),
                 (W + 80, H + 80), (-80, H + 80)], rnd, 40, 5)
    L['rush-floor.svg'] = [rim(floor, WINE['hot'], 2.5, rnd, (0, -1.5)), (BLACK, floor)]

    fig, _ = watcher_back('rw', 300, 598, 90, rnd, tilt=0.05, mirror=False, sil=('#05090d', '#030608'), bone_dim=0.15,
                          rims=[(WINE['core'], (0, 0), 1.3), (WINE['core'], (0.6, -1.4), 1.8), (alpha(WINE['hot'], 0.7), (0, -0.4), 3.4)])
    L['rush-watcher.svg'] = fig

    L['rush-title.svg'] = (words('THE', 44, 214, 36, rnd, BONE, edge=0.09, bevel=G.GEM_BONE['shadow'], tilt=0.06)
                           + words('MATRIARCH', 40, 296, 70, rnd, BONE, edge=0.08, bevel=G.GEM_BONE['shadow'], tilt=0.07, lift=0.04))
    L['rush-subtitle.svg'] = words('Mother of the Brood', 46, 338, 28, rnd, WINE['core'], edge=0.1, tilt=0.03, lift=0.02, seg=4)
    return L


# ---------------------------------------------------------------- v2 layers for the endings: the brood, the shut eyes, red light
# Each one has its own seed (a new random.Random), so the layers above never change.
BROOD_RED = '#e8553a'    # the brood's eyes, as the canvas draws them (EYE_COLOR in src/render/cutscene.js)
DEAD_VEIN = mix(G.MOTHER_VEIN, BLACK, 0.78)   # her veins once the light has left them
RED_IRIS = [(WINE['shadow'], WINE['base']), (WINE['base'], WINE['light']), (WINE['light'], BROOD_RED),
            (BROOD_RED, mix(BROOD_RED, BONE, 0.55))]
BROOD = {}


def brood_piece(kind):
    """the game's enemy (generate_art), once: its layers, the centre and radius of its eye and its box. The crawler
    leaves its back spines out: with them its small silhouette read as a sea urchin, without them as a tick."""
    if kind not in BROOD:
        A = {'crawler': G.crawler, 'flyer': G.flyer, 'brute': G.brute, 'spitter': G.spitter}[kind](1, 3)
        layers = A.layers[A.marks[4][0]:] if kind == 'crawler' else A.layers
        e = next(m for m, _ in A.marks if m + 2 < len(A.layers) and A.layers[m + 2][0] == G.VEIN)   # eye(): ring, white, veins
        b = A.layers[e + 1][1]
        ex, ey = sum(x for x, _ in b) / len(b), sum(y for _, y in b) / len(b)
        xs, ys = [x for _, q in layers for x, _ in q], [y for _, q in layers for _, y in q]
        BROOD[kind] = (layers, (ex, ey), max(math.hypot(x - ex, y - ey) for x, y in b), (min(xs), max(xs), min(ys), max(ys)))
    return BROOD[kind]


def critter(kind, x, y, h, rnd, flip=False, tilt=0.0, tone=BLACK, rim_c=MAG['light'], rim=0.03, rim_a=0.8, light=(645, 540)):
    """one of the brood as a cut-paper silhouette, its bottom centre at (x, y), h tall: every part in one near-black
    tone (only the outline of the shape reads), a thin rim lit from `light` and a red dot where its eye is.
    Returns (rim, body, eye glow, eye, eye glint)."""
    layers, (ecx, ecy), er, (x0, x1, y0, y1) = brood_piece(kind)
    s, m, xm = h / (y1 - y0), -1 if flip else 1, (x0 + x1) / 2
    ca, sa = math.cos(tilt), math.sin(tilt)
    T = lambda p: [(x + u * ca - v * sa, y + u * sa + v * ca) for u, v in (((px - xm) * s * m, (py - y1) * s) for px, py in p)]
    (ex, ey), = T([(ecx, ecy)])
    lx, ly = light[0] - ex, light[1] - ey
    n = math.hypot(lx, ly) or 1
    w = rim * h
    sh = (lx / n * w * 0.7, ly / n * w * 0.7)   # the rim shows on the side facing the light
    shell = [T(p) for c, p in layers if c == BLACK]
    dot = max(1.2, 0.45 * er * s)
    return [(alpha(rim_c, rim_a), [pos([(qx + sh[0], qy + sh[1]) for qx, qy in G.outline(p, w, rnd)]) for p in shell], blur(max(0.3, w * 0.25))),
            (tone, [pos(T(p)) for _, p in layers]),
            (alpha(BROOD_RED, 0.35), circle(ex, ey, 2.6 * dot, rnd, 10, 0.05), blur(dot)),
            (BROOD_RED, circle(ex, ey, dot, rnd, 8, 0.08)),
            (alpha(mix(BROOD_RED, BONE, 0.6), 0.9), circle(ex - 0.25 * dot, ey - 0.25 * dot, 0.4 * dot, rnd, 6, 0.05))]


# (kind, x, y, height, flip, tilt): few and big enough to read. The far row peeks over the mother's lids against the
# lit air and climbs out beside her mound; the near row rises from under the frame in the bottom corners and up the
# left cliff. The eye itself and the Watcher's ledge stay clear.
HORDE_FAR = [('brute', 520, 462, 56, False, -0.05), ('crawler', 604, 420, 34, False, 0.04), ('spitter', 792, 456, 52, True, 0.05),
             ('crawler', 394, 548, 40, False, 0.55), ('flyer', 438, 470, 40, False, -0.2), ('crawler', 918, 526, 42, True, -0.5),
             ('brute', 964, 590, 60, True, -0.1), ('flyer', 702, 330, 30, True, 0.15)]
HORDE_NEAR = [('brute', 398, 702, 165, False, 0.12), ('crawler', 880, 645, 100, True, -0.15), ('spitter', 1000, 602, 110, True, 0.1),
              ('crawler', 318, 482, 60, False, 1.25)]


def horde_layers():
    """the brood in two rows of depth, crawling up from the bottom of the abyss around the mother's eye (scene 1). The
    far row is smaller and a little lifted by the air; the near row bigger, darker and with a stronger rim."""
    rnd = random.Random(701)
    far = [it for k, x, y, h, f, t in HORDE_FAR for it in critter(k, x, y, h, rnd, f, t, mix(BLACK, VOID, 0.45), MAG['light'], 0.03, 0.6)]
    near = []
    for k, x, y, h, f, t in HORDE_NEAR:
        c = critter(k, x, y, h, rnd, f, t, BLACK, mix(MAG['light'], WINE['hot'], 0.5), 0.02, 0.8)
        near += [drop(c[1][1], 6, 0, 5, 0.6)] + c
    return {'horde-far.svg': far, 'horde-near.svg': near}


def shut_eye(tag, cx, cy, R, lit, dark, seed, seam=MAG['light'], low=0.05):
    """the eyeball of paper_eye with its lids shut over it, drawn to sit in the same petal sockets: an upper lid
    covering most of the ball as a smooth dome (lit from the top-left; no fold line on it), a narrow lower lid, and the
    seam low on the ball, sagging, with lashes of black paper hanging from it. Lids that met in the middle of the socket
    read as a mouth; the dome and the lashes are what say "a closed eye". seam = the light still leaking out under it
    (None: dead, no light). low = how far under the centre the seam's corners are (fraction of R): the half-open
    socket of scene 1 hides the bottom of the ball, so its seam sits higher."""
    rnd = random.Random(seed)
    at = lambda a, r: (cx + math.cos(a) * r, cy + math.sin(a) * r)
    ys = low * R
    xs = math.sqrt(R * R - ys * ys)
    a_l, a_r = math.atan2(ys, -xs), math.atan2(ys, xs)
    us = [i / 10 for i in range(-10, 11)]
    seam_pts = [(cx + xs * u, cy + ys + 0.13 * R * (1 - u * u)) for u in us]
    upper = [at(a_l + (a_r + 2 * math.pi - a_l) * i / 40, R * (1 + rnd.uniform(-0.006, 0.006))) for i in range(41)] + seam_pts[::-1]
    lower = [at(a_r + (a_l - a_r) * i / 16, R) for i in range(17)] + seam_pts
    items = [drop(circle(cx, cy, R * 1.05, rnd), R * 0.07, 0, R * 0.05, 0.85),
             (grad(f'{tag}-low', 'linear', [(0, mix(lit, dark, 0.3), 1), (1, mix(lit, dark, 0.75), 1)], x1=cx, y1=cy + ys, x2=cx, y2=cy + R), lower),
             drop(upper, R * 0.03, 0, R * 0.03, 0.8),
             (grad(f'{tag}-dome', 'radial', [(0, mix(lit, '#ffffff', 0.12), 1), (0.55, lit, 1), (0.85, mix(lit, dark, 0.5), 1), (1, dark, 1)],
                   cx=cx, cy=cy, r=R * 1.05, fx=cx - 0.3 * R, fy=cy - 0.35 * R), upper)]
    items.append((grad(f'{tag}-edge', 'radial', [(0, BLACK, 0), (0.75, BLACK, 0), (1, BLACK, 0.55)], cx=cx, cy=cy, r=R), circle(cx, cy, R, rnd)))
    if seam:   # the light under the lid leaks out along the seam, faint
        items.append((alpha(seam, 0.45), G.limb([(x, y + 0.03 * R) for x, y in seam_pts], [0] + [0.09 * R] * 19 + [0]), blur(0.035 * R)))
    items += [(alpha(mix(lit, '#ffffff', 0.4), 0.6), G.limb([(x, y - 0.02 * R) for x, y in seam_pts], [0] + [0.018 * R] * 19 + [0]), blur(0.5)),
              (BLACK, G.limb(seam_pts, [0] + [0.03 * R] * 19 + [0]))]
    for i in range(9):   # lashes fanning out and curling outwards, uneven (even, straight ones read as teeth)
        u = (i - 4) / 4 * 0.84 + rnd.uniform(-0.06, 0.06)
        x0, y0 = cx + xs * u, cy + ys + 0.13 * R * (1 - u * u)
        a, ln = math.pi / 2 - 1.25 * u, R * (0.1 + 0.08 * abs(u)) * rnd.uniform(0.75, 1.25)
        tip = a - 0.6 * u - (0.25 if u >= 0 else -0.25)
        c = [(x0, y0), (x0 + math.cos(a) * ln * 0.5, y0 + math.sin(a) * ln * 0.5), (x0 + math.cos(tip) * ln, y0 + math.sin(tip) * ln)]
        items.append((BLACK, G.limb(c, [0.04 * R, 0.022 * R, 0])))
    return items


def matriarch_shut(L):
    """the mother's eye of scene 1 shut and sleeping, in the place of matriarch-eye (the same mound; the lid layers go
    on top of it as before, and matriarch-glow stays off)."""
    ex, ey, r = 645, 540, 92
    return [L['matriarch-eye.svg'][0]] + shut_eye('mshut', ex, ey, r, mix(MAG['base'], '#8a7a90', 0.3), FLESH, 333)


def hard_light(L):
    """the crack of scene 1 bleeding red (the Hard ending): the same paper, the cyan swapped for the brood's red."""
    recol = {PALE: WINE['core'], GLOW: BROOD_RED, BONE: mix(BONE, WINE['core'], 0.45)}
    return [(recol.get(c[:7], c[:7]) + c[7:], *rest) for c, *rest in L['intro-light.svg']]


def eye_red():
    """the close-up of scene 2 with the iris gone red: the draws of watcher-eye-close (same ball and veins), no
    reflection of the mother (she is gone), and a red void and back glow."""
    rnd = random.Random(401)
    cx, cy, R = 640, 352, 182
    back = [(-80, -80), (W + 80, -80), (W + 80, H + 80), (-80, H + 80)]
    halo = ellipse(cx, cy + 0.15 * R, 1.75 * R, 1.6 * R, 48, rnd, 0.01)
    return [(grad('void-red', 'radial', [(0, mix(WINE['deep'], WINE['light'], 0.45), 1), (0.45, mix(BLACK, WINE['deep'], 0.8), 1),
                                         (1, mix(BLACK, WINE['deep'], 0.4), 1)], cx=cx, cy=cy + 0.3 * R, r=2.6 * R), back),
            (oval('backglow-red', cx, cy + 0.15 * R, 1.75 * R, 1.6 * R, [(0.5, WINE['light'], 0.5), (1, WINE['light'], 0)]), halo)] \
        + paper_eye('heye', cx, cy, R, RED_IRIS, rnd, brim=True) + [dither(back)]


# ---------------------------------------------------------------- her birth, over the frozen arena (Normal, Hard, Endless)
# Design units around the stage centre, as drawn over a 1920 x 1080 capture: she stands BIRTH_H tall centred on (640, 360),
# the size and place the game draws her next, and the floor breaks open at her feet, on BIRTH_GROUND.
BIRTH_H = 201.3
BIRTH_GROUND = 450


def slab(x, y, w, h, tilt, rnd):
    """one broken piece of floor, seen from above and in front."""
    c, sn = math.cos(tilt), math.sin(tilt)
    q = [(-w / 2, -h * 0.15), (-w * 0.22, -h / 2), (w * 0.3, -h * 0.42), (w / 2, h * 0.05), (w * 0.2, h / 2), (-w * 0.33, h * 0.4)]
    return cut([(x + px * c - py * sn, y + px * sn + py * c) for px, py in q], rnd, 12, 1.6, 0.8)


def birth_layers():
    rnd = random.Random(701)
    cx, gy = 640, BIRTH_GROUND
    L = {}
    # the crack: a torn hole lit from below, with jagged splits running out, flattened to lie on the floor
    glow = oval('birth-glow', cx, gy, 215, 80, [(0, WINE['hot'], 0.75), (0.45, WINE['light'], 0.4), (1, WINE['light'], 0)])
    crack = [(glow, ellipse(cx, gy, 215, 80, 36, rnd, 0.04))]
    splits, veins = [], []
    for i in range(11):
        a = i / 11 * math.tau + rnd.uniform(-0.18, 0.18)
        reach = rnd.uniform(132, 205)
        line = []
        for j in range(6):
            f = j / 5
            aa = a + (rnd.uniform(-0.2, 0.2) if 0 < j < 5 else 0)
            line.append((cx + math.cos(aa) * (40 + (reach - 40) * f), gy + math.sin(aa) * (40 + (reach - 40) * f) * 0.36))
        width = rnd.uniform(9, 14)
        side = [(-math.sin(a) * 0.36, math.cos(a))]
        up = [(x + side[0][0] * width * (1 - j / 5), y + side[0][1] * width * (1 - j / 5)) for j, (x, y) in enumerate(line)]
        down = [(x - side[0][0] * width * (1 - j / 5), y - side[0][1] * width * (1 - j / 5)) for j, (x, y) in enumerate(line)]
        splits.append(pos(up + down[::-1][1:]))
        veins.append(pos([(x * 0.5 + ux * 0.5, y * 0.5 + uy * 0.5) for (x, y), (ux, uy) in zip(line[:4], up[:4])] + line[:4][::-1]))
    hole = cut(ellipse(cx, gy, 112, 36, 18, rnd, 0.16), rnd, 18, 3)
    crack += [(alpha(WINE['core'], 0.9), [pos(G.outline(p, 3.5, rnd)) for p in splits], blur(2)), (BLACK, splits),
              (WINE['hot'], veins), rim(hole, WINE['core'], 3, rnd), (VOID, hole),
              (oval('birth-deep', cx, gy + 14, 86, 24, [(0, WINE['base'], 0.9), (1, WINE['base'], 0)]), ellipse(cx, gy + 14, 86, 24, 24, rnd, 0.02))]
    L['birth-crack.svg'] = crack
    # the lip: slabs thrown up around the near half of the hole, in front of her base
    lip = []
    for i, (dx, dy, w, h, tilt) in enumerate([(-122, -2, 62, 30, -0.5), (122, -4, 66, 32, 0.55), (-82, 24, 70, 34, -0.28),
                                              (84, 22, 74, 36, 0.3), (-30, 38, 78, 34, -0.1), (38, 40, 70, 32, 0.14)]):
        p = slab(cx + dx, gy + dy, w, h, tilt, rnd)
        lip += [drop(p, 4, 0, 6, 0.6), rim(p, mix(PALE, WINE['core'], 0.5), 2.2, rnd, (0, -1.6)),
                (mix(BLACK, WINE['deep'], 0.55 + 0.05 * (i % 3)), p)]
    for _ in range(12):   # loose chips
        x, y = cx + rnd.uniform(-190, 190), gy + rnd.uniform(14, 62)
        p = slab(x, y, rnd.uniform(10, 24), rnd.uniform(8, 15), rnd.uniform(-1, 1), rnd)
        lip += [rim(p, mix(PALE, WINE['core'], 0.5), 1.4, rnd, (0, -1)), (mix(BLACK, WINE['deep'], 0.7), p)]
    L['birth-lip.svg'] = lip
    # dust: flat paper puffs rolling out of the hole
    dust = []
    for i, (dx, dy, r) in enumerate([(-150, -6, 34), (-108, -28, 26), (148, -10, 36), (110, -34, 24), (-176, 18, 22), (180, 16, 24)]):
        p = cut(ellipse(cx + dx, gy + dy, r * 1.2, r * 0.8, 12, rnd, 0.14), rnd, 14, 3)
        dust.append((alpha(mix(PALE, WINE['deep'], 0.45), 0.55), p, blur(1.5)))
        dust.append((alpha(mix(PALE, WINE['deep'], 0.2), 0.35), move(p, rnd.uniform(-6, 6), -r * 0.35), blur(1.5)))
    L['birth-dust.svg'] = dust
    return L


def birth_matriarch(layers):
    """the mother of the Boss Rush scene without the light pouring from her eye: only the paper she is made of."""
    return [it for it in layers['rush-matriarch.svg'] if not any('mix-blend-mode' in x for x in it[2:])]


# ---------------------------------------------------------------- the sample frames
CARDS = {
    'quadro-1-abertura': ('Beneath the world, the dark keeps an eye.', PALE),
    'quadro-2-olho': ('Not a warrior. A Watcher.', BONE),
    'quadro-4-vitoria': ('Her brood goes blind, and the abyss sleeps.', PALE),
    'quadro-5-hard': ('The Watcher gazes back. The abyss is its own now.', WINE['core']),
    'quadro-6-rushwin': ('The mother falls. Her brood goes blind.', WINE['core']),
}
ORDER = {
    'quadro-1-abertura': ['intro-sky.svg', 'intro-wall-deep.svg', 'intro-wall-far.svg', 'matriarch-eye.svg', 'matriarch-lid-top.svg',
                          'matriarch-lid-bottom.svg', 'matriarch-glow.svg', 'intro-light.svg', 'intro-fog.svg',
                          'intro-wall-mid.svg', 'watcher-silhouette.svg', 'intro-wall-near.svg'],
    'quadro-2-olho': ['watcher-eye-close.svg', 'watcher-dust.svg'] + [f'watcher-hood-{i}.svg' for i in range(1, 7)],
    'quadro-3-bossrush': ['rush-backlight.svg', 'rush-matriarch.svg', 'rush-floor.svg', 'rush-watcher.svg',
                          'rush-title.svg', 'rush-subtitle.svg'],
    'quadro-4-vitoria': ['intro-sky.svg', 'intro-wall-deep.svg', 'intro-wall-far.svg', 'horde-far.svg', 'matriarch-shut.svg',
                         'matriarch-lid-top.svg', 'matriarch-lid-bottom.svg', 'intro-light.svg', 'intro-fog.svg', 'intro-wall-mid.svg', 'horde-near.svg', 'watcher-silhouette.svg',
                         'intro-wall-near.svg'],
    'quadro-5-hard': ['watcher-eye-red.svg'] + [f'watcher-hood-{i}.svg' for i in range(1, 7)],
    'quadro-6-rushwin': ['rush-backlight.svg', 'rush-matriarch-dead.svg', 'rush-floor.svg', 'rush-watcher.svg'],
}


def film(card):
    """the canvas effects of the cutscenes, as SVG: grain, vignette, letterbox and the title card in the bottom bar."""
    rnd = random.Random(601)
    defs = ('<defs><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" '
            'baseFrequency="0.9" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/>'
            '</filter><radialGradient id="vig" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="#010101" stop-opacity="0"/>'
            '<stop offset="100%" stop-color="#010101" stop-opacity="0.8"/></radialGradient></defs>')
    fx = [f'<rect width="{W}" height="{H}" fill="url(#vig)"/>',
          f'<rect width="{W}" height="{H}" filter="url(#grain)" opacity="0.22" style="mix-blend-mode:overlay"/>',
          f'<rect width="{W}" height="{BAR}" fill="{BLACK}"/><rect y="{H - BAR}" width="{W}" height="{BAR}" fill="{BLACK}"/>']
    if card:
        text, color = card
        _, body = markup(words(text, W / 2, H - BAR / 2 + 10, 26, rnd, color, align='center', tilt=0.02, lift=0.015, seg=4))
        fx.append(body)
    return defs, '\n'.join(fx)


def frames(layers):
    FRAMES.mkdir(parents=True, exist_ok=True)
    for name, order in ORDER.items():
        parts = [markup(layers[lay])[1] for lay in order]
        defs, fx = film(CARDS.get(name))
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">\n{defs}\n'
               + '\n'.join(parts) + f'\n{fx}\n</svg>\n')
        out = FRAMES / f'{name}.svg'
        if out.exists() and (FRAMES / f'{name}.png').exists() and out.read_text(encoding='utf-8') == svg:
            print(f'{name}.png: unchanged')   # an approved frame is not rendered again (Chrome may round a pixel differently)
            continue
        out.write_text(svg, encoding='utf-8', newline='\n')
        render(out, FRAMES / f'{name}.png')
        print(f'{name}.png')


def render(svg, png):
    """SVG -> PNG with a headless Chrome (Edge as a fallback), at the stage size."""
    browsers = [r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
                r'C:\Program Files\Microsoft\Edge\Application\msedge.exe']
    tmp = Path(tempfile.mkdtemp(prefix='cutscene-'))
    try:
        page = tmp / 'page.html'
        page.write_text(f'<!doctype html><style>html,body{{margin:0;overflow:hidden;background:#000}}img{{display:block}}</style>'
                        f'<img src="{svg.resolve().as_uri()}" width="{W}" height="{H}">', encoding='utf-8')
        for exe in filter(os.path.isfile, browsers):
            shot = tmp / 'shot.png'
            subprocess.run([exe, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
                            f'--user-data-dir={tmp / "profile"}', f'--window-size={W},{H}', f'--screenshot={shot}',
                            '--virtual-time-budget=2000', page.as_uri()], capture_output=True, timeout=120)
            if shot.exists():
                shutil.copyfile(shot, png)
                return
        sys.exit(f'no browser could render {svg.name}')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    layers = {**intro_layers(), **eye_layers(), **rush_layers()}
    layers.update({**horde_layers(), **rush_layers(dead=True), 'matriarch-shut.svg': matriarch_shut(layers),
                   'hard-light.svg': hard_light(layers), 'watcher-eye-red.svg': eye_red()})
    layers.update(birth_layers())
    for name, items in layers.items():
        write_layer(name, items)
    write_fitted('birth-matriarch.svg', birth_matriarch(layers), 640, 360, BIRTH_H)
    write_placed('birth-ingame.svg', 'enemy-matriarch.svg', 640, 360, BIRTH_H)
    if '--frames' in sys.argv[1:]:
        frames(layers)
