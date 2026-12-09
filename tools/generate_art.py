# Generates the enemy, floor, crystal and hero SVGs in the "cut outline" style of the art sheet.
# Each part = a colored polygon; the black outline is the same polygon pushed outward
# with a per-vertex thickness (0.5x to 1.5x), no stroke.
import math, random, sys
from pathlib import Path

# usage: generate_art.py [folder]  -> hero (hero.svg, hero-blink.svg), enemies, floor and gem-*.svg (default: assets/)
ARGS = sys.argv[1:]
OUT = Path(ARGS[0] if ARGS else Path(__file__).resolve().parent.parent / 'assets')
OUT.mkdir(parents=True, exist_ok=True)
BLACK, BONE, VEIN = '#010101', '#f1ffd4', '#8f3e48'
# One scale: 100 viewBox units = hero height (64 px in the game). The game draws each SVG
# with height = viewBox height x 0.64 px.
# Outline: 2.7% of the viewBox height OF THE PIECE (like the hero), with a 1 px minimum in the game.
# This way every piece looks drawn with the same pen when seen at the same size.
OUTLINE_PCT, OUTLINE_MIN = 0.027, 100 / 64
MARGIN = 0.04


def area(p):
    return 0.5 * sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))


def limb(pts, ws):
    """centre line + widths -> polygon that tapers; width 0 becomes a point."""
    left, right = [], []
    n = len(pts)
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, n - 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        w = ws[i] / 2
        left.append((x + nx * w, y + ny * w))
        right.append((x - nx * w, y - ny * w))
    poly = left + right[::-1]
    clean = []
    for q in poly:  # drops repeated points (zero-width tips)
        if not clean or math.dist(q, clean[-1]) > 0.05:
            clean.append(q)
    if math.dist(clean[0], clean[-1]) < 0.05:
        clean.pop()
    return clean


def blob(cx, cy, rx, ry, n, rnd, var=0.15, rot=0):
    """lumpy n-sided polygon (the sheet's 'round' shape), uneven angles and radii."""
    pts = []
    for i in range(n):
        a = rot + 2 * math.pi * (i + rnd.uniform(-0.25, 0.25)) / n
        k = 1 + rnd.uniform(-var, var)
        pts.append((cx + math.cos(a) * rx * k, cy + math.sin(a) * ry * k))
    return pts


def curve(ctrl, n):
    """Catmull-Rom through the control points, sampled at n points: a faceted curve like the hero's."""
    P = [ctrl[0]] + list(ctrl) + [ctrl[-1]]
    out = []
    for k in range(n):
        t = k * (len(ctrl) - 1) / (n - 1)
        i = min(int(t), len(ctrl) - 2); u = t - i
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u * u
                                + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u ** 3) for j in (0, 1)))
    return out


def widths(ws, n):
    out = []
    for k in range(n):
        t = k * (len(ws) - 1) / (n - 1); i = min(int(t), len(ws) - 2); u = t - i
        out.append(ws[i] + (ws[i + 1] - ws[i]) * u)
    return out


def tentacle(ctrl, ws, n=7):
    return limb(curve(ctrl, n), widths(ws, n))


def jitter(p, amt, rnd):
    return [(x + rnd.uniform(-amt, amt), y + rnd.uniform(-amt, amt)) for x, y in p]


def outline(p, d, rnd, var=(0.5, 1.5), limit=1.8):
    """polygon pushed outward; thickness d*(0.5..1.5) per vertex, mitred tip capped at limit."""
    s = 1 if area(p) > 0 else -1
    n = len(p)
    out = []
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        def normal(u, v):
            dx, dy = v[0] - u[0], v[1] - u[1]
            L = math.hypot(dx, dy) or 1
            return (s * dy / L, -s * dx / L)
        n1, n2 = normal(a, b), normal(b, c)
        bx, by = n1[0] + n2[0], n1[1] + n2[1]
        L = math.hypot(bx, by)
        if L < 1e-6:
            bx, by, L = n1[0], n1[1], 1
        bx, by = bx / L, by / L
        cos_m = max(bx * n1[0] + by * n1[1], 1 / limit)
        dd = d * rnd.uniform(*var)
        out.append((b[0] + bx * dd / cos_m, b[1] + by * dd / cos_m))
    return out


def radius(p, cx, cy, a):
    """distance from the centre to the edge of polygon p in direction a."""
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


class Art:
    """Drawing in design coordinates; k converts to final units (one scale).
    d = outline thickness of the piece, in final units (2.7% of its height); sliver widths are fractions of d."""
    def __init__(self, seed, k, d):
        self.rnd = random.Random(seed)
        self.k, self.d = k, d
        self.layers = []   # (fill, polygon) already in final units
        self.points = []

    def _e(self, p):
        return [(x * self.k, y * self.k) for x, y in p]

    def group(self, parts, details=()):
        """parts: (polygon, color, outline factor). Outlines of the group first, then the colors:
        parts of the same group merge with no line between them."""
        parts = [(self._e(p), color, f) for p, color, f in parts]
        for p, _, f in parts:
            if f:
                c = outline(p, self.d * f, self.rnd)
                self.layers.append((BLACK, c))
                self.points += c
        for p, color, _ in parts:
            self.layers.append((color, p))
            self.points += p
        for color, p in details:
            self.layers.append((color, self._e(p)))

    def sliver(self, pts, f, color=BLACK):
        """inner line: thin polygon closed at both ends; width = f x outline (the hero's rib is ~0.55)."""
        ws = [0] + [f * self.d / self.k * self.rnd.uniform(0.7, 1.1) for _ in pts[1:-1]] + [0]
        return (color, limb(pts, ws))

    def eye(self, cx, cy, r):
        """The hero's eye and every enemy's eye, always with the same proportions (R = radius of the white).
        Only the size changes from piece to piece; around the ring comes the piece's accent color (the "hood").
        - white: lumpy polygon of 10-11 sides, radius +-10%;
        - black ring: 25% of R (+-25%);
        - 8 veins in a zigzag of 2 to 4 segments, leaving the edge;
          the ones on the pupil side are short (up to 68-80% of R), the others long (up to 42-52% of R); ~1/3 with a branch;
        - veins: ~11% of R wide, almost constant, with a thin tip;
        - pupil: vertical slit 147% of R long, ~18% of R wide, 25% of R to the left."""
        rnd = self.rnd
        b = blob(cx, cy, r, r, rnd.choice([10, 11]), rnd, 0.1)
        ring = outline(self._e(b), 0.25 * r * self.k, rnd, var=(0.75, 1.25))
        self.layers += [(BLACK, ring), (BONE, self._e(b))]
        self.points += ring
        fx, h = cx - 0.25 * r, 0.73 * r
        for i in range(8):
            a = 2 * math.pi * (i + rnd.uniform(-0.3, 0.3)) / 8
            ca, sa = math.cos(a), math.sin(a)
            rb = radius(b, cx, cy, a) * 0.99
            end = (rnd.uniform(0.68, 0.8) if ca < -0.35 else rnd.uniform(0.42, 0.52)) * r
            n = rnd.choice([2, 3, 3, 4])
            pts = []
            for j in range(n + 1):
                t = rb + (end - rb) * j / n
                dv = 0 if j == 0 else (1 if j % 2 else -1) * rnd.uniform(0.04, 0.1) * r
                pts.append((cx + ca * t - sa * dv, cy + sa * t + ca * dv))
            while len(pts) > 2 and abs(pts[-1][0] - fx) < 0.18 * r and abs(pts[-1][1] - cy) < h + 0.08 * r:
                pts.pop()   # vein must not touch the slit: otherwise the pupil disappears among them
            ws = [0.11 * r - 0.015 * r * j for j in range(len(pts) - 1)] + [0]   # almost constant width, thin tip
            self.layers.append((VEIN, self._e(limb(pts, ws))))
            if len(pts) > 2 and rnd.random() < 0.35:   # short branch, pointing inward
                branch_a = a + math.pi + rnd.choice([-1, 1]) * rnd.uniform(0.6, 0.9)
                p0 = pts[1]
                self.layers.append((VEIN, self._e(limb([p0, (p0[0] + math.cos(branch_a) * 0.2 * r, p0[1] + math.sin(branch_a) * 0.2 * r)],
                                                       [0.08 * r, 0]))))
        ys, dxs = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1], [0.03, 0.01, 0, -0.01, 0, 0.02, 0.04]
        slit = limb([(fx + dx * r, cy + y * h) for y, dx in zip(ys, dxs)], [w * r for w in (0, 0.14, 0.18, 0.18, 0.17, 0.13, 0)])
        self.layers.append((VEIN, self._e(slit)))

    def bbox(self):
        xs = [x for x, _ in self.points]
        ys = [y for _, y in self.points]
        return min(xs), max(xs), min(ys), max(ys)

    def svg(self, name, target):
        """viewBox with exact height = target (final units) and the same margin all around."""
        x0, x1, y0, y1 = self.bbox()
        h = y1 - y0
        pad = (target - h) / 2
        assert 0.03 * h < pad < 0.05 * h, (name, pad / h)   # margin ~4%
        vb = (x0 - pad, y0 - pad, x1 - x0 + 2 * pad, target)
        body = '\n'.join(f'  <path fill="{c}" d="{path(p)}"/>' for c, p in self.layers)
        text = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}" '
                f'width="{vb[2]:.0f}" height="{vb[3]:.0f}">\n{body}\n</svg>\n')
        (OUT / name).write_text(text, encoding='utf-8')
        print(f'{name}: viewBox {vb[2]:.1f} x {vb[3]:.1f} units = {vb[2] * 0.64:.0f} x {vb[3] * 0.64:.0f} px in the game, '
              f'k={self.k:.3f}, margin {pad / h:.1%}, {len(self.layers)} polygons')


def generate(draw, target, name, d=None):
    """finds the k that makes the viewBox height = target (the outline is fixed for the piece, so it iterates)."""
    d = d or max(OUTLINE_PCT * target, OUTLINE_MIN)
    k = 1.0
    for _ in range(6):
        x0, x1, y0, y1 = draw(k, d).bbox()
        k *= target / ((y1 - y0) * (1 + 2 * MARGIN))
    art = draw(k, d)
    art.svg(name, target)
    print(f'   outline {d:.2f} units = {d / target:.1%} of the height = {d * 0.64:.1f} px in the game')


# ---------------------------------------------------------------- enemy tones
WINE = dict(light='#b0213a', base='#85132a', shadow='#5c1036')   # crawler
OCHRE = dict(light='#9c6c10', base='#704a0b', shadow='#4e260a')  # flyer
PURPLE = dict(light='#7b2fb0', base='#561a86', shadow='#3f1456')  # brute


def crawler(k, d, T=WINE, seed=11):
    """common, front-on and a bit from above: tick with a wide carapace, bone spines on the back fanning out,
    3 legs spread to each side, low head with pincers and one eye."""
    A = Art(seed, k, d); r = A.rnd
    # back spines (behind the carapace: its outline cuts the base), the third one the biggest
    for c, w in (([(40, 30), (33, 18), (28, 9), (25, 3)], 10), ([(52, 24), (49, 11), (48, 2), (50, -5)], 11),
                 ([(66, 23), (69, 9), (74, 1), (80, -4)], 12), ([(79, 29), (86, 19), (92, 13), (97, 11)], 9)):
        A.group([(tentacle(c, [w, w * 0.7, w * 0.35, 0], 6), BONE, 0.9)])
    # legs: thigh in the base tone, bone tip; right side a bit wider and lower
    legs = (([(46, 52), (32, 50), (24, 56)], [(24, 56), (20, 64), (19, 72)]),
            ([(40, 42), (24, 36), (14, 42)], [(14, 42), (8, 50), (5, 59)]),
            ([(42, 33), (28, 22), (17, 22)], [(17, 22), (10, 26), (5, 33)]),
            ([(73, 52), (88, 49), (97, 56)], [(97, 56), (102, 64), (104, 74)]),
            ([(80, 41), (97, 34), (109, 40)], [(109, 40), (115, 48), (118, 58)]),
            ([(78, 31), (92, 19), (104, 17)], [(104, 17), (112, 21), (117, 29)]))
    for thigh, tip in legs:
        A.group([(jitter(tentacle(thigh, [11, 9, 7.5], 5), 0.4, r), T['base'], 1)])
        A.group([(tentacle(tip, [7.5, 4.5, 0], 4), BONE, 0.8)])
    carapace = [(33, 40), (35, 30), (43, 22), (55, 18), (68, 18), (80, 22), (87, 30), (89, 41), (84, 50), (73, 55),
                (60, 56), (47, 55), (37, 50)]
    front = [(37, 49), (48, 47), (60, 49), (73, 46), (85, 48), (73, 55), (60, 56), (47, 55)]
    plates = [A.sliver([(40, 31), (52, 25), (64, 24), (83, 30)], 0.6), A.sliver([(36, 41), (50, 36), (68, 35), (87, 40)], 0.65)]
    A.group([(jitter(carapace, 0.8, r), T['base'], 1)], [(T['shadow'], front)] + plates)
    # bone pincers (behind the head), closing inward
    A.group([(tentacle([(50, 64), (43, 70), (45, 78), (52, 82)], [6, 5, 2.5, 0], 5), BONE, 0.9)])
    A.group([(tentacle([(71, 64), (79, 69), (78, 77), (71, 82)], [5.5, 4.5, 2.2, 0], 5), BONE, 0.9)])
    head = [(42, 50), (51, 43), (68, 43), (78, 49), (77, 60), (69, 68), (53, 68), (44, 61)]
    A.group([(jitter(head, 0.5, r), T['light'], 1)])
    A.eye(57, 55, 7)
    return A


def flyer(k, d, T=OCHRE, seed=23):
    """fast, front-on: wasp-bat with cut-out wings and bone fingers, a tail with a stinger and an insect head
    (wedge-shaped skull, stinger antennae and bone pincers, one eye only)."""
    A = Art(seed, k, d); r = A.rnd
    # wavy tail (behind the body) with a bone stinger
    A.group([(jitter(tentacle([(75, 60), (70, 72), (79, 84), (71, 96)], [9, 7, 5, 3.5], 8), 0.4, r), T['shadow'], 1)])
    A.group([(tentacle([(71, 94), (68, 101), (70, 107), (76, 111)], [8, 6, 3, 0], 5), BONE, 0.9)])
    # wings: membrane with a scalloped lower edge; bones on top
    wing_l = [(68, 34), (30, 14), (4, 31), (17, 41), (9, 57), (26, 51), (30, 70), (43, 57), (54, 68), (66, 52)]
    wing_r = [(82, 34), (122, 9), (148, 34), (135, 42), (143, 60), (126, 53), (121, 73), (110, 59), (98, 66), (84, 52)]
    for wing, wrist, tips, claw_pts in ((wing_l, (30, 14), [(4, 31), (9, 57), (30, 70)], [(30, 14), (25, 6), (27, -1), (32, -4)]),
                                        (wing_r, (122, 9), [(148, 34), (143, 60), (121, 73)], [(122, 9), (128, 2), (127, -5), (122, -9)])):
        shoulder = wing[0]
        A.group([(jitter(wing, 0.8, r), T['base'], 1)],
                [(BONE, limb([wrist, p], [3.2, 0])) for p in tips])
        mid = ((shoulder[0] + wrist[0]) / 2, (shoulder[1] + wrist[1]) / 2 - 5)
        A.group([(tentacle([shoulder, mid, wrist], [6, 5, 4], 5), BONE, 0.8)])
        A.group([(tentacle(claw_pts, [5, 3.5, 2, 0], 5), BONE, 0.8)])
    body = [(68, 30), (76, 27), (84, 31), (87, 42), (83, 55), (78, 64), (72, 65), (67, 55), (64, 43)]
    A.group([(jitter(body, 0.5, r), T['shadow'], 1)],
            [A.sliver([(67, 42), (76, 44), (85, 41)], 0.6), A.sliver([(68, 51), (76, 53), (83, 50)], 0.55)])
    # bone mandibles, big and curved, from the chin down and inward (the left one bigger)
    A.group([(tentacle([(72, 36), (63, 44), (62, 55), (68, 63), (74, 64)], [8, 6.5, 5, 2.5, 0], 6), BONE, 0.9)])
    A.group([(tentacle([(82, 36), (90, 43), (91, 53), (86, 60), (81, 61)], [7, 6, 4.5, 2.2, 0], 6), BONE, 0.9)])
    # short sting antennae, backward and outward (behind the skull)
    A.group([(tentacle([(71, 6), (66, -2), (60, -7)], [5, 2.5, 0], 4), BONE, 0.8)])
    A.group([(tentacle([(85, 5), (91, -2), (97, -5)], [4.5, 2.2, 0], 4), BONE, 0.8)])
    # elongated insect skull in a wedge (thin chin) with a crest in the middle. Not a round head with the eye in the
    # centre (that was the hero's hood): the eye, the same as the hero's, is small and sits to the side, outside the crest
    head = [(64, 13), (69, 4), (78, 0), (88, 4), (93, 13), (92, 24), (87, 34), (81, 42), (76, 45), (71, 38), (66, 27)]
    A.group([(jitter(head, 0.4, r), T['light'], 1)], [A.sliver([(80, 2), (82, 18), (79, 36)], 0.5)])
    A.eye(73.5, 15, 4.5)
    return A


def brute(k, d, T=PURPLE, seed=37):
    """tank, front-on: a hunched mass with no head, one big bloodshot eye sunk between the shoulders,
    an arm of claws and an arm with a bone sickle."""
    A = Art(seed, k, d); r = A.rnd
    # tentacle stumps as legs (behind the trunk), cut tip
    A.group([(jitter(tentacle([(60, 84), (62, 98), (57, 110), (52, 117)], [18, 15, 12, 10], 6), 0.6, r), T['shadow'], 1)])
    A.group([(jitter(tentacle([(44, 80), (38, 95), (30, 107), (22, 115)], [24, 21, 18, 13], 7), 0.7, r), T['shadow'], 1)])
    A.group([(jitter(tentacle([(78, 80), (85, 96), (93, 108), (101, 114)], [24, 21, 17, 12], 7), 0.7, r), T['shadow'], 1)])
    # bone plates on the shoulder humps, sickle-shaped (behind the trunk); the right one higher
    for c, w in (([(27, 28), (19, 18), (11, 11), (5, 10)], 11), ([(38, 20), (36, 9), (32, 0), (27, -4)], 10),
                 ([(86, 14), (90, 2), (95, -6), (101, -10)], 12), ([(99, 24), (109, 14), (118, 9), (125, 9)], 12)):
        A.group([(tentacle(c, [w, w * 0.7, w * 0.35, 0], 6), BONE, 0.9)])
    # trunk with two humps and a valley in the middle, where the eye is sunk
    trunk = [(18, 50), (19, 36), (24, 24), (32, 16), (41, 17), (47, 22), (54, 26), (62, 27), (70, 25), (76, 19),
             (84, 11), (93, 10), (101, 17), (106, 28), (109, 40), (106, 53), (100, 66), (92, 79), (84, 87), (72, 91),
             (58, 93), (46, 89), (35, 84), (29, 74), (24, 62)]
    belly = [(41, 64), (51, 62), (62, 61), (80, 64), (83, 73), (77, 80), (73, 85), (60, 87), (50, 85), (39, 73)]
    ribs = [A.sliver([(45, 67), (60, 66), (78, 68)], 0.55), A.sliver([(43, 73), (60, 72), (80, 74)], 0.6),
            A.sliver([(46, 78), (61, 77), (77, 79)], 0.55), A.sliver([(52, 83), (61, 82), (71, 83)], 0.45)]
    A.group([(jitter(trunk, 1.1, r), T['base'], 1)], [(T['shadow'], belly)] + ribs)
    # highlight eyelid around the eye (the "hood"), low between the humps, which rise higher than it
    A.group([(blob(61, 39, 20, 16, 11, r, 0.1), T['light'], 1)])
    A.eye(61.5, 38.5, 11.5)
    # left arm, curved, with 3 bone claws
    A.group([(jitter(tentacle([(26, 38), (14, 52), (9, 70), (13, 86), (18, 97)], [24, 21, 17, 16, 17], 8), 0.6, r), T['base'], 1)])
    for c in ([(12, 100), (6, 108), (4, 115), (6, 121)], [(19, 102), (17, 111), (18, 118), (22, 123)],
              [(26, 99), (30, 106), (34, 111), (39, 113)]):
        A.group([(tentacle(c, [7, 5, 3, 0], 5), BONE, 0.85)])
    # right arm, thicker, ends in a huge bone sickle
    A.group([(tentacle([(108, 96), (122, 104), (131, 116), (130, 129), (123, 136)], [15, 13, 10, 6, 0], 8), BONE, 1)],
            [A.sliver([(112, 99), (122, 106), (127, 114)], 0.45)])
    A.group([(jitter(tentacle([(100, 36), (113, 52), (118, 72), (112, 92), (108, 100)], [28, 26, 24, 24, 20], 8), 0.6, r), T['base'], 1)])
    return A


# ---------------------------------------------------------------- XP crystals (spec 6.3)
# Crystal shard: lumpy polygon with sharp corners, black cut outline (1 px minimum in the game, even past 2.7%:
# tiny piece) and 3 flat facets WITHOUT a black line between them (black would swallow the piece): light on the
# sides facing the light (top-left), dark on the sides facing bottom-right, base on the rest.
GEM_BONE = dict(light=BONE, base='#c7cc9b', shadow='#949968')   # bone shadow pulled towards yellow (L 199 / 148)
GEM_TEAL = dict(light='#a8f0e2', base='#3fc4c0', shadow='#078095')  # teal of the hero's eye (L 224 / 167 / 104)
GEM_LIGHT = (-0.6, -0.8)


def facets(p, c, T):
    """p: crystal outline; c: the inner point where the facets meet. Each triangle (c, p[i], p[i+1])
    takes its tone from the side's normal; consecutive triangles of the same tone become one fan (no seam)."""
    s = 1 if area(p) > 0 else -1
    n = len(p)
    tones = []
    for i in range(n):
        (x1, y1), (x2, y2) = p[i], p[(i + 1) % n]
        L = math.hypot(x2 - x1, y2 - y1)
        lit = (s * (y2 - y1) * GEM_LIGHT[0] - s * (x2 - x1) * GEM_LIGHT[1]) / L
        tones.append('light' if lit > 0.3 else 'shadow' if lit < -0.3 else None)
    i0 = next(i for i in range(n) if tones[i] != tones[i - 1])   # starts at a tone change: no fan wraps around
    fans, color, pts = [], None, []
    for j in range(n + 1):
        i = (i0 + j) % n
        if j == n or tones[i] != color:
            if color:
                fans.append((T[color], [c] + pts + [p[i]]))
            color, pts = tones[i], []
        pts.append(p[i])
    return fans


def crystal(k, d, T, seed, shards, glint=None):
    """shards: (outline, centre of the facets), back one first, front one last; each has its own outline,
    so the front one cuts the back one with black (reads as 2 points).
    glint: (color, line, width in px in the game), a thin streak on the lit side of the front shard (never a dot:
    a light dot inside a black outline reads as an eye)."""
    A = Art(seed, k, d)
    for i, (p, c) in enumerate(shards):
        p = jitter(p, 1.0, A.rnd)
        Ti = T[i] if isinstance(T, list) else T   # a list gives one tone per shard
        detail = facets(p, c, Ti)
        if glint and i == len(shards) - 1:
            color, line, px = glint
            detail.append((color, limb(line, [0] + [px * OUTLINE_MIN / k] * (len(line) - 2) + [0])))
        A.group([(p, Ti['base'], 1)], detail)
    return A


def gem_small(k, d, T=GEM_TEAL, seed=101):
    """value 1: simple 5-sided shard, the top point tips a bit to the right. Light teal, never the crawler's wine:
    in the game the wine read as enemy scraps, not as a prize."""
    return crystal(k, d, T, seed, [([(56, 0), (80, 36), (48, 100), (22, 60), (30, 22)], (54, 50))])


def gem_medium(k, d, T=GEM_BONE, seed=103):
    """value 5: the diamond of the small one, taller and with the right shoulder chipped (one more side); the bone facet
    is only the top-left one, the rest is bone shadow (all light, would steal the hero's eye's attention).
    Nearly vertical sides on both sides make a grain/seed: the widest one is at the top, as in the small one."""
    return crystal(k, d, T, seed, [([(52, 0), (72, 18), (86, 36), (48, 108), (20, 62), (28, 22)], (50, 46))])


def gem_large(k, d, T=None, seed=107):
    """value 20: 2 points - the main shard, tall and crooked, and a smaller one behind pointing up-left,
    much lower (with both points at the same height the silhouette becomes a heart). The back one in the hero's tones,
    the front one in teal with a bone streak: all dark, the most valuable one vanished on the floor.
    (HERO is defined further down.)"""
    T = T or [HERO, GEM_TEAL]
    back = ([(-6, 26), (28, 48), (40, 88), (24, 96), (2, 62)], (18, 62))
    front = ([(60, 0), (84, 26), (90, 52), (72, 102), (40, 112), (32, 70), (40, 24)], (64, 56))
    return crystal(k, d, T, seed, [back, front], glint=(BONE, [(56, 10), (46, 30), (42, 54)], 1.0))


def floor(seed=5, L=256, n=20, dmin=44):
    """stone slabs in a mosaic that repeats every L (made for 256 px on screen).
    Each slab = the Voronoi cell (which wraps around the mosaic) shrunk evenly: each side recedes HALF_JOINT
    (+-20%), so the joint between two slabs has an almost constant width and the 3-slab junctions become a thin Y,
    no wedge. Light from the top-left: the sides facing it get a light edge.
    Shapes crossing the tile edge are copied to the 8 neighbours (<use>) and the viewBox crops them: no seam."""
    rnd = random.Random(seed)
    # greyish olive (~10% saturation), all below the luminance of the pieces' base (L 45 to 77)
    JOINT, SLABS, LIGHT = '#181a15', ['#232520', '#21231d', '#252721'], '#2b2d25'
    HALF_JOINT, RIM, LIGHT_DIR = 1.7, 3.6, (-0.6, -0.8)
    seeds = []  # seeds with a minimum distance, measured wrapping around the mosaic
    while len(seeds) < n:
        q = (rnd.uniform(0, L), rnd.uniform(0, L))
        if all(math.hypot(min(abs(q[0] - o[0]), L - abs(q[0] - o[0])), min(abs(q[1] - o[1]), L - abs(q[1] - o[1]))) > dmin
               for o in seeds):
            seeds.append(q)
    neighbors = [(o[0] + dx, o[1] + dy) for o in seeds for dx in (-L, 0, L) for dy in (-L, 0, L)]

    def clip(poly, pt, q, g):  # keeps only the side of pt of the bisector pt-q, receded by g towards pt
        mx, my = (pt[0] + q[0]) / 2, (pt[1] + q[1]) / 2
        nx, ny = q[0] - pt[0], q[1] - pt[1]
        dn = math.hypot(nx, ny)
        f = lambda v: ((v[0] - mx) * nx + (v[1] - my) * ny) / dn + g
        out = []
        for k in range(len(poly)):
            u, v = poly[k], poly[(k + 1) % len(poly)]
            fu, fv = f(u), f(v)
            if fu <= 0:
                out.append(u)
            if fu * fv < 0:
                t = fu / (fu - fv)
                out.append((u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t))
        return out

    shapes = []
    for pt in seeds:
        slab = [(pt[0] - L, pt[1] - L), (pt[0] + L, pt[1] - L), (pt[0] + L, pt[1] + L), (pt[0] - L, pt[1] + L)]
        core = slab
        for q in neighbors:
            if q == pt or math.dist(q, pt) > 3 * dmin:
                continue
            g = HALF_JOINT * rnd.uniform(0.8, 1.2)
            dn = math.dist(q, pt)
            lit = max(0.0, ((q[0] - pt[0]) * LIGHT_DIR[0] + (q[1] - pt[1]) * LIGHT_DIR[1]) / dn)
            slab = clip(slab, pt, q, g)
            core = clip(core, pt, q, g + RIM * lit)
        shapes += [(LIGHT, slab), (rnd.choice(SLABS), core)]
        if rnd.random() < 0.6:  # crack: leaves the edge of the slab (from inside the joint) and thins inward
            cx = sum(v[0] for v in core) / len(core); cy = sum(v[1] for v in core) / len(core)
            sides = [(slab[i], slab[(i + 1) % len(slab)]) for i in range(len(slab))]
            u, v = rnd.choices(sides, weights=[math.dist(a, b) ** 2 for a, b in sides])[0]
            t = rnd.uniform(0.3, 0.7)
            p0 = (u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t)
            dx, dy = cx - p0[0], cy - p0[1]; dd = math.hypot(dx, dy)
            length = dd * rnd.uniform(0.6, 0.9)
            ang = math.atan2(dy, dx) + rnd.uniform(-0.45, 0.45)
            start = (p0[0] - dx / dd * 1.5, p0[1] - dy / dd * 1.5)  # starts inside the joint: stays connected to it
            pts = [start]
            for s in (0.4, 0.75, 1.0):
                ang += rnd.uniform(-0.35, 0.35)
                pts.append((p0[0] + math.cos(ang) * length * s, p0[1] + math.sin(ang) * length * s))
            shapes.append((JOINT, limb(pts, [3.2, 2.0, 1.0, 0])))
            if rnd.random() < 0.5:  # short branch
                b0 = pts[1]; a2 = ang + rnd.choice([-1, 1]) * rnd.uniform(0.6, 1.0)
                shapes.append((JOINT, limb([b0, (b0[0] + math.cos(a2) * length * 0.3, b0[1] + math.sin(a2) * length * 0.3)], [1.6, 0])))
    body = '\n'.join(f'    <path fill="{c}" d="{path(p)}"/>' for c, p in shapes)
    uses = '\n'.join(f'  <use href="#t" x="{dx}" y="{dy}"/>' for dx in (-L, 0, L) for dy in (-L, 0, L) if dx or dy)
    text = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {L} {L}" width="{L}" height="{L}">\n'
            f'  <rect width="{L}" height="{L}" fill="{JOINT}"/>\n'
            f'  <g id="t">\n{body}\n  </g>\n{uses}\n</svg>\n')
    (OUT / 'floor.svg').write_text(text, encoding='utf-8')
    print(f'floor.svg: {L} x {L}, {n} slabs, joint {2 * HALF_JOINT:.1f} (+-20%), {len(shapes)} shapes')


# ---------------------------------------------------------------- hero (version 2)
# Hero tones: head = highlight, limbs = base, torso and back parts = shadow. Only the hero is petrol blue.
HERO = dict(light='#078095', base='#085a6c', shadow='#0d315a')
# Roles new to the hero only: the hood's void (L ~25, distinct from the outline L 1) and the abyss glow, a flat
# cyan-mint halo (L ~168) around the eye. No enemy uses cyan.
# Coordinates in units of r (the eye's white radius) from the eye's centre: P(dx, dy).
VOID, GLOW = '#0a1b2c', '#3fc4c0'
# hood as a tall triangle (the tip leans back, to the left) falling over the shoulders
HOOD = [(-2.2, 1.75), (-2.05, 1.0), (-2.0, 0.15), (-1.85, -0.65), (-1.5, -1.35), (-1.0, -1.95), (-0.35, -2.45),
        (0.35, -2.15), (1.05, -1.7), (1.6, -1.05), (1.9, -0.3), (2.0, 0.5), (2.05, 1.2), (2.3, 1.85), (1.55, 1.95),
        (0.8, 1.72), (0.0, 1.85), (-0.85, 1.72), (-1.55, 1.95)]
HOOD_SHADOW = [(0.35, -2.15), (1.05, -1.7), (1.6, -1.05), (1.9, -0.3), (2.0, 0.5), (2.05, 1.2), (2.3, 1.85),
               (1.95, 1.85), (1.82, 1.1), (1.8, 0.3), (1.65, -0.45), (1.25, -1.15), (0.45, -1.85)]
SHOULDERS = [(-1.95, 1.1), (-2.3, 1.85), (-2.65, 2.7)], [(2.95, 3.35), (2.6, 2.5), (2.3, 1.8), (1.95, 1.1)]
CLOAK_SHADOW = [(1.95, 1.2), (2.3, 1.9), (2.6, 2.55), (2.95, 3.35), (2.3, 3.7), (2.15, 2.8), (1.9, 2.0), (1.6, 1.4)]


def claw(A, T, P, r, arm, arm_w, hand, fingers, sleeve=False):
    """arm (base) coming out of the cloak and the big bone claw: a bone palm + 3 sickle fingers, the 1st much bigger.
    sleeve=True: the arm's tip gets the shadowed sleeve mouth, from which the bone hand comes out."""
    detail = []
    if sleeve:
        c, ws = curve([P(*q) for q in arm], 6), widths([w * r for w in arm_w], 6)
        a = (c[-2][0] + (c[-1][0] - c[-2][0]) * 0.3, c[-2][1] + (c[-1][1] - c[-2][1]) * 0.3)
        detail = [(T['shadow'], limb([a, c[-1]], [0.7 * (ws[-2] * 0.7 + ws[-1] * 0.3), 0.75 * ws[-1]]))]
    A.group([(jitter(tentacle([P(*q) for q in arm], [w * r for w in arm_w], 6), 0.3, A.rnd), T['base'], 1)], detail)
    bones = [(blob(*P(*hand), 0.3 * r, 0.27 * r, 8, A.rnd, 0.08), BONE, 0.9)]
    for c, w in fingers:
        bones.append((tentacle([P(*q) for q in c], [w * r, w * r * 0.85, w * r * 0.55, w * r * 0.25, 0], 9), BONE, 0.9))
    A.group(bones, [A.sliver([P(*q) for q in fingers[0][0][1:4]], 0.4)])


def hem(A, T, P, r, cloak, tentacles, lining, shadow, details=()):
    """lining of the cloak (shadow) behind, showing between the points of the hem; tentacle tips (base)
    in front of the lining; bell-shaped cloak (base) with a shadow on the right side."""
    A.group([(jitter([P(*q) for q in lining], 0.3, A.rnd), T['shadow'], 1)])
    for c, w in tentacles:
        A.group([(jitter(tentacle([P(*q) for q in c], [w * r, w * r * 0.8, w * r * 0.55, w * r * 0.4], 6), 0.2, A.rnd),
                  T['base'], 1)])
    A.group([(jitter([P(*q) for q in cloak], 0.4, A.rnd), T['base'], 1)],
            [(T['shadow'], [P(*q) for q in shadow])] + list(details))


# ---------------------------------------------------------------- "The Watcher" (draft B1 chosen, finish v3)
# The eye peeks out of the dark: the void shows around it and the light comes out of the eye downwards. DIM_GLOW is the
# weak glow (dark cyan, L 65), only below: a half-moon under the eye and a reflection on the bottom edge of the opening.
# On top, dark.
DIM_GLOW = '#0f4f4d'
HOOK = ([(-0.3, -2.35), (-0.95, -2.6), (-1.65, -2.5), (-2.15, -2.05), (-2.35, -1.5), (-2.15, -1.1)],
        [0.62, 0.5, 0.4, 0.3, 0.18, 0])   # the hood's hooked tip from draft B1
# hood 5% wider than B1's (the void grew 5%) and with a lower front (collar): the opening stays closed at the bottom
# and the reflection has somewhere to hit
WATCHER_HOOD = [(x * 1.05, y) for x, y in HOOD[:14]] + [(1.55, 2.0), (0.8, 2.12), (0.0, 2.3), (-0.85, 2.12), (-1.55, 2.0)]
WATCHER_HOOD_SHADOW = [(x * 1.05, y) for x, y in HOOD_SHADOW]
# hem shorter than B1's, so the feet show; the valleys are where the feet and the folds come out
WATCHER_HEM = [(-3.0, 3.5), (-2.45, 3.05), (-1.85, 3.6), (-1.15, 3.0), (-0.45, 3.65), (0.3, 3.05), (1.05, 3.5),
               (1.65, 3.0), (2.3, 3.5)]
WATCHER_LINING = [(-2.6, 2.5), (2.6, 2.5), (2.7, 3.35), (1.5, 3.4), (0.4, 3.45), (-0.9, 3.45), (-2.6, 3.4)]
WATCHER_FEET = [([(-1.1, 2.85), (-1.2, 3.55), (-1.5, 4.0), (-1.95, 4.15)], 0.46),   # 3 feet coming out of the valleys, curving outward
                ([(0.3, 2.9), (0.3, 3.6), (0.5, 4.05), (0.85, 4.2)], 0.48),
                ([(1.65, 2.85), (1.85, 3.5), (2.2, 3.9), (2.6, 3.95)], 0.42)]
WATCHER_FOLDS = [([(-1.4, 1.95), (-1.3, 2.4), (-1.18, 2.7), (-1.15, 2.92)], [0, 0.2, 0.3, 0]),   # shoulder shadow slivers
                 ([(0.15, 2.0), (0.25, 2.45), (0.3, 2.7), (0.3, 2.97)], [0, 0.18, 0.26, 0]),     # down to the valleys
                 ([(-2.0, 2.1), (-2.2, 2.55), (-2.42, 2.97)], [0, 0.18, 0])]
WATCHER_CLAWS = [  # (sleeve, widths, hand, fingers): the claw at chest height; the 1st finger is the big sickle
    ([(1.9, 1.95), (2.6, 1.72), (3.1, 1.35)], [0.5, 0.6, 0.78], (3.2, 1.25),                       # 0: armed paw
     [([(3.3, 1.1), (3.95, 0.88), (4.5, 1.15), (4.75, 1.75), (4.55, 2.35)], 0.62),
      ([(3.45, 1.4), (3.9, 1.65), (4.1, 2.1), (3.95, 2.5)], 0.42),
      ([(3.15, 1.5), (3.25, 1.9), (3.1, 2.25)], 0.32)]),
    ([(1.6, 1.8), (2.45, 1.7), (3.0, 1.3)], [0.5, 0.58, 0.74], (3.05, 1.2),                       # 1: fingers up
     [([(3.1, 1.05), (3.55, 0.55), (3.7, -0.15), (3.5, -0.75), (3.05, -1.05)], 0.62),
      ([(3.3, 1.15), (3.75, 0.95), (3.95, 0.6), (3.9, 0.25)], 0.42),
      ([(2.9, 1.0), (2.95, 0.6), (2.8, 0.3)], 0.32)]),
    ([(1.6, 1.85), (2.5, 1.95), (3.15, 1.8)], [0.5, 0.58, 0.74], (3.25, 1.75),                    # 2: stretched out
     [([(3.35, 1.6), (4.15, 1.55), (4.8, 1.9), (5.0, 2.55), (4.75, 3.1)], 0.62),
      ([(3.45, 1.95), (3.9, 2.3), (3.95, 2.8), (3.75, 3.15)], 0.42),
      ([(3.2, 2.05), (3.2, 2.45), (3.0, 2.75)], 0.32)]),
]


def eye_in_the_dark(A, T, P, r, open_eye=True):
    """hood with the hook and the void; the eye (the same Art.eye) smaller than B1's, so the dark shows around it.
    The eye's light goes only downward: a GLOW edge stuck to the ring and a DIM_GLOW half-moon (behind the eye), and a
    DIM_GLOW reflection on the bottom edge of the opening. On top, the hood's shadow (the void itself) covers ~13% of the
    top of the white.
    open_eye=False: the eye vanishes in the dark and leaves a glint streak (the same rnd calls: the body doesn't change)."""
    rnd = A.rnd
    cx, cy = P(0, 0)
    void_r, eye_r, top = 1.8 * r, 0.9 * r, cy - 0.8 * r   # B1's void + 5%; white ~0.8 of B1's (1.14 r)
    # top in a point lower than B1's (leaves hood on top: the brim that casts the shadow) and the bottom a bit
    # deeper (room for the light below)
    void = [(x + (cy - y) * 0.12 * (y < top), y - (top - y) * 0.15 * (y < top) + (y - cy) * 0.06 * (y > cy))
            for x, y in blob(cx, cy + 0.02 * r, void_r, void_r, 12, rnd, 0.03)]

    def push(p, c, t):   # moves p away from c (t < 0: towards it)
        dx, dy = p[0] - c[0], p[1] - c[1]
        L = math.hypot(dx, dy)
        return p[0] + dx / L * t, p[1] + dy / L * t

    low = []   # bottom arc of the void, subdivided, with the sine of the angle (1 = right at the bottom)
    for i in range(len(void)):
        p, q = void[i], void[(i + 1) % len(void)]
        for j in range(3):
            s = (p[0] + (q[0] - p[0]) * j / 3, p[1] + (q[1] - p[1]) * j / 3)
            sine = (s[1] - cy) / math.hypot(s[0] - cx, s[1] - cy)
            if sine > 0.65:
                low.append((s, sine))
    low.sort(key=lambda e: e[0][0])
    reflection = [s for s, _ in low] + [push(s, (cx, cy), -0.13 * r * ((sine - 0.65) / 0.35) ** 0.7) for s, sine in low[::-1]]
    A.group([(jitter([P(*q) for q in WATCHER_HOOD], 0.3, rnd), T['light'], 1),
             (tentacle([P(*q) for q in HOOK[0]], [w * r for w in HOOK[1]], 9), T['light'], 1)],
            [(T['base'], [P(*q) for q in WATCHER_HOOD_SHADOW]), (VOID, void), (DIM_GLOW, reflection)])

    i0, cy = len(A.layers), cy - 0.08 * r   # the eye a bit above the middle: room for the light below
    A.eye(cx, cy, eye_r)
    ring, c, u = A.layers[i0][1], (cx * A.k, cy * A.k), r * A.k   # already in final units

    def band(t):   # the ring pushed outward by t(sine of the angle)
        return [push(p, c, t((p[1] - c[1]) / math.dist(p, c))) for p in ring]
    light = [(DIM_GLOW, band(lambda s: 0.3 * u * max(0, (s - 0.3) / 0.7) ** 1.3)),   # only below: the sides stay dark
             (GLOW, band(lambda s: 0.17 * u * min(1, max(0, (s - 0.1) / 0.6))))]
    white = A.layers[i0 + 1][1]
    ys = [y for _, y in white]
    y0, H = min(ys), max(ys) - min(ys)
    edge = lambda x: y0 + 0.13 * H - 0.5 * H * ((x - c[0]) / H) ** 2   # smooth arc: covers ~13% in the middle
    top_pts = []
    for i in range(41):
        a = math.pi * (1 + i / 40)
        t = radius(ring, c[0], c[1], a) * 1.04
        q = (c[0] + math.cos(a) * t, c[1] + math.sin(a) * t)
        if q[1] < edge(q[0]):
            top_pts.append(q)
    xa, xb = top_pts[-1][0], top_pts[0][0]
    shadow = top_pts + [(xa + (xb - xa) * j / 8, edge(xa + (xb - xa) * j / 8)) for j in range(1, 8)]
    if open_eye:
        A.layers[i0:i0] = light
        A.layers.append((VOID, shadow))
    else:
        del A.layers[i0:]
        eye_units = eye_r * A.k
        scratch = [(c[0] + x * eye_units, c[1] + (0.1 + 0.08 * (1 - x * x)) * eye_units) for x in (-0.7, -0.35, 0, 0.35, 0.7)]   # at eye height, not low (it would read as a mouth)
        A.layers.append((GLOW, limb(scratch, [0, 0.1 * eye_units, 0.13 * eye_units, 0.1 * eye_units, 0])))


def watcher(k, d, T=HERO, seed=83, eye='open', pose=0):
    """'The Watcher' (draft B1 chosen, finish v3): the eye peeks out of the dark of the hood, the claw comes out of a
    sleeve at chest height, the cloak has folds and 3 tentacle feet come out from under the hem. No clasp in the middle
    (it looked like a mouth). eye='closed' is the blink frame. pose picks the claw's pose (thumbnails)."""
    A = Art(seed, k, d); r = 16
    P = lambda dx, dy: (50 + dx * r, 45 + dy * r)
    folds = [(T['shadow'], limb([P(*q) for q in c], [w * r for w in ws])) for c, ws in WATCHER_FOLDS]
    hem(A, T, P, r, SHOULDERS[0] + WATCHER_HEM + SHOULDERS[1], WATCHER_FEET, lining=WATCHER_LINING,
        shadow=CLOAK_SHADOW[:4] + [(2.3, 3.55)] + CLOAK_SHADOW[5:], details=folds)
    claw(A, T, P, r, *WATCHER_CLAWS[pose], sleeve=True)   # before the hood: the sleeve comes out from under it
    eye_in_the_dark(A, T, P, r, eye == 'open')
    return A


if __name__ == '__main__':
    # hero outline = 2.7% of the DRAWING's height (viewBox without the margin), rule from the arte-jogo skill v6; the
    # enemies still use the whole viewBox (2.9-3.2% measured) and do not change, so the approved assets stay identical
    d_hero = OUTLINE_PCT * 100 / (1 + 2 * MARGIN)
    blinking = lambda k, dd: watcher(k, dd, eye='closed')
    generate(watcher, 100, 'hero.svg', d_hero)
    generate(blinking, 100, 'hero-blink.svg', d_hero)
    generate(crawler, 55, 'enemy-crawler.svg')
    generate(flyer, 60, 'enemy-flyer.svg')
    generate(brute, 180, 'enemy-brute.svg')
    floor()
    generate(gem_small, 27, 'gem-small.svg')    # XP crystals: 0.27 / 0.33 / 0.42 of the hero (1.5x the original spec)
    generate(gem_medium, 33, 'gem-medium.svg')
    generate(gem_large, 42, 'gem-large.svg')
