# Generates the enemy, floor, crystal and hero SVGs in the "cut outline" style of the art sheet.
# Each part = a colored polygon; the black outline is the same polygon pushed outward
# with a per-vertex thickness (0.5x to 1.5x), no stroke.
import json, math, random, sys
from pathlib import Path

# usage: generate_art.py [folder]  -> hero (hero.svg, hero-blink.svg), enemies, floor, gem-*.svg, the spitter, pickups and bone shard,
#        the 12 weapon/passive icons and the 6 evolved weapon icons in icons/, the boss and the title logo (default: assets/),
#        plus the puppet parts of the hero, the four enemies and the boss in parts/ (each checked against its committed sprite)
# ---------------------------------------------------------------- output folder, palette and scale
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


# ---------------------------------------------------------------- drawing tools: outline, paths, the Art class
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


def fill(c):
    """'#rrggbb' or '#rrggbbaa' (translucent decals) -> SVG fill attributes."""
    return f'fill="{c}"' if len(c) == 7 else f'fill="{c[:7]}" fill-opacity="{int(c[7:], 16) / 255:.2f}"'


class Art:
    """Drawing in design coordinates; k converts to final units (one scale).
    d = outline thickness of the piece, in final units (2.7% of its height); sliver widths are fractions of d."""
    def __init__(self, seed, k, d):
        self.rnd = random.Random(seed)
        self.k, self.d = k, d
        self.layers = []   # (fill, polygon) already in final units
        self.points = []
        self.marks = []    # (first, end) layer range of each group() and eye() call, in call order

    def _e(self, p):
        return [(x * self.k, y * self.k) for x, y in p]

    def group(self, parts, details=()):
        """parts: (polygon, color, outline factor). Outlines of the group first, then the colors:
        parts of the same group merge with no line between them."""
        first = len(self.layers)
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
        self.marks.append((first, len(self.layers)))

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
        first = len(self.layers)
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
        self.marks.append((first, len(self.layers)))

    def bbox(self):
        xs = [x for x, _ in self.points]
        ys = [y for _, y in self.points]
        return min(xs), max(xs), min(ys), max(ys)

    def frame(self, name, target):
        """viewBox (x, y, w, h) with exact height = target (final units) and the same margin all around; also the margin / height."""
        x0, x1, y0, y1 = self.bbox()
        h = y1 - y0
        pad = (target - h) / 2
        assert 0.03 * h < pad < 0.05 * h, (name, pad / h)   # margin ~4%
        return (x0 - pad, y0 - pad, x1 - x0 + 2 * pad, target), pad / h

    @staticmethod
    def markup(vb, layers):
        """SVG text of the given (fill, polygon) layers in the viewBox vb; every sprite and part file is written with it."""
        body = '\n'.join(f'  <path {fill(c)} d="{path(p)}"/>' for c, p in layers)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}" '
                f'width="{vb[2]:.0f}" height="{vb[3]:.0f}">\n{body}\n</svg>\n')

    def svg(self, name, target):
        vb, margin = self.frame(name, target)
        (OUT / name).write_text(self.markup(vb, self.layers), encoding='utf-8', newline='\n')
        print(f'{name}: viewBox {vb[2]:.1f} x {vb[3]:.1f} units = {vb[2] * 0.64:.0f} x {vb[3] * 0.64:.0f} px in the game, '
              f'k={self.k:.3f}, margin {margin:.1%}, {len(self.layers)} polygons')


def generate(draw, target, name, d=None):
    """finds the k that makes the viewBox height = target (the outline is fixed for the piece, so it iterates).
    Returns the Art, so callers can reuse its layers and marks."""
    d = d or max(OUTLINE_PCT * target, OUTLINE_MIN)
    k = 1.0
    for _ in range(6):
        x0, x1, y0, y1 = draw(k, d).bbox()
        k *= target / ((y1 - y0) * (1 + 2 * MARGIN))
    art = draw(k, d)
    art.svg(name, target)
    print(f'   outline {d:.2f} units = {d / target:.1%} of the height = {d * 0.64:.1f} px in the game')
    return art


def turn(p, c, a):
    """p rotated by a (radians) around c."""
    ca, sa = math.cos(a), math.sin(a)
    return [(c[0] + (x - c[0]) * ca - (y - c[1]) * sa, c[1] + (x - c[0]) * sa + (y - c[1]) * ca) for x, y in p]


def crescent(p, c, a0, a1, t):
    """flat shade band: the edge of polygon p between the angles a0..a1 (seen from c, -pi..pi) and an inner edge
    pulled t of the way towards c, thinning to nothing at both ends."""
    ang = lambda q: math.atan2(q[1] - c[1], q[0] - c[0])
    arc = sorted((q for q in p if a0 < ang(q) < a1), key=ang)
    s = lambda q: t * math.sin(math.pi * (ang(q) - a0) / (a1 - a0))
    return arc + [(q[0] + (c[0] - q[0]) * s(q), q[1] + (c[1] - q[1]) * s(q)) for q in arc[::-1]]


# ---------------------------------------------------------------- enemies: tones, crawler, flyer, brute, spitter and its spit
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


BILE = dict(light='#537814', base='#3a5410', shadow='#263212')   # spitter: bile green, hue ~83 (L 105 / 74 / 45)
VENOM = '#9cc22a'   # the bile itself (L 175): veins of the sac, the loaded spout and the spit


def spitter(k, d, T=BILE, seed=41):
    """shooter, front-on: a swollen bile sac on a tripod of stilt legs (a turret: it stops and fires); a fleshy spout
    leaves the top of the sac, bends to the right and ends in a bone collar with the bile at the lip. Small head low
    on the left with the eye, far from the spout (eye + opening side by side would read as a face)."""
    A = Art(seed, k, d); r = A.rnd
    # back leg (shadow), behind everything, a bit to the right of the middle
    A.group([(jitter(tentacle([(64, 72), (72, 85), (70, 97)], [9, 7, 6], 5), 0.3, r), T['shadow'], 1)])
    A.group([(tentacle([(70, 97), (69, 104), (70, 111)], [6, 3.5, 0], 4), BONE, 0.8)])
    # side legs: knee up and out, a long, almost straight bone shin to the ground (stilts, not tusks);
    # the right one higher and longer
    for thigh, shin in (([(46, 66), (28, 56), (16, 60)], [(16, 60), (12, 82), (10, 104)]),
                        ([(72, 64), (92, 50), (105, 56)], [(105, 56), (109, 80), (112, 104)])):
        A.group([(jitter(tentacle(thigh, [10, 8, 7], 5), 0.3, r), T['base'], 1)])
        A.group([(tentacle(shin, [7, 5, 0], 5), BONE, 0.8)])
    # barrel: a thick fleshy spout from the top-right of the sac, up and to the right at ~45 degrees (behind the sac:
    # the sac's outline cuts its base), flared at the mouth, the bile at the lip and a bone collar before it
    # (bent and ribbed like a trunk: straight and smooth it read as a bottle neck)
    A.group([(jitter(tentacle([(66, 24), (76, 8), (89, -2), (100, -9)], [17, 14, 12, 17], 7), 0.3, r), T['light'], 1)],
            [(VENOM, limb([(95, -16), (100, -9), (104, -3)], [0, 5, 0])),
             A.sliver([(64, 13), (71, 16), (77, 19)], 0.5), A.sliver([(73, 2), (78, 7), (83, 10)], 0.5)])
    A.group([(tentacle([(84, -10), (89, -3), (93, 4)], [5, 6.5, 5], 4), BONE, 0.8)])
    # the sac: base, a shadow belly and the bile glowing through its skin: zigzag veins with branches leaving the
    # barrel (like the eye's veins; long smooth stripes made it a watermelon)
    sac = jitter(blob(56, 40, 30, 27, 12, r, 0.07, rot=0.2), 0.4, r)
    veins = [A.sliver(c, 0.5, VENOM) for c in ([(66, 20), (60, 26), (62, 33), (55, 39)], [(60, 26), (52, 25), (47, 30)],
                                               [(73, 26), (74, 33), (69, 38), (72, 46)], [(74, 33), (80, 38)],
                                               [(62, 17), (54, 17), (50, 13)])]
    A.group([(sac, T['base'], 1)], [(T['shadow'], crescent(sac, (56, 40), 0.15, 2.9, 0.4))] + veins)
    # small head low on the left (highlight) with the hero's eye
    A.group([(jitter(blob(40, 63, 15, 13, 9, r, 0.06), 0.3, r), T['light'], 1)])
    A.eye(39.5, 62.5, 8)
    return A


def spit(k, d, seed=43):
    """the spitter's shot: a lumpy bile ball, a shadow crescent at the bottom-right in the spitter's highlight and a
    light streak at the top-left (a streak, never a dot: a light dot in a black outline reads as an eye)."""
    A = Art(seed, k, d); r = A.rnd
    ball = blob(50, 50, 46, 42, 9, r, 0.08)
    streak = limb([(20, 52), (26, 32), (42, 18)], [0, 1.2 * OUTLINE_MIN / k, 0])
    A.group([(ball, VENOM, 1)], [(BILE['light'], crescent(ball, (50, 50), -0.6, 2.3, 0.45)), (BONE, streak)])
    return A


# ---------------------------------------------------------------- floor: the stone tile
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
    (OUT / 'floor.svg').write_text(text, encoding='utf-8', newline='\n')
    print(f'floor.svg: {L} x {L}, {n} slabs, joint {2 * HALF_JOINT:.1f} (+-20%), {len(shapes)} shapes')


# ---------------------------------------------------------------- hero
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


# ---------------------------------------------------------------- hero: The Watcher, the eye in the dark
# The eye peeks out of the dark: the void shows around it and the light comes out of the eye downwards. DIM_GLOW is the
# weak glow (dark cyan, L 65), only below: a half-moon under the eye and a reflection on the bottom edge of the opening.
# On top, dark.
DIM_GLOW = '#0f4f4d'
HOOK = ([(-0.3, -2.35), (-0.95, -2.6), (-1.65, -2.5), (-2.15, -2.05), (-2.35, -1.5), (-2.15, -1.1)],
        [0.62, 0.5, 0.4, 0.3, 0.18, 0])   # the hood's hooked tip
# hood 5% wider and with a lower front (collar): the opening stays closed at the bottom
# and the reflection has somewhere to hit
WATCHER_HOOD = [(x * 1.05, y) for x, y in HOOD[:14]] + [(1.55, 2.0), (0.8, 2.12), (0.0, 2.3), (-0.85, 2.12), (-1.55, 2.0)]
WATCHER_HOOD_SHADOW = [(x * 1.05, y) for x, y in HOOD_SHADOW]
# hem shorter, so the feet show; the valleys are where the feet and the folds come out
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


def push(p, c, t):   # moves p away from c (t < 0: towards it)
    dx, dy = p[0] - c[0], p[1] - c[1]
    L = math.hypot(dx, dy)
    return p[0] + dx / L * t, p[1] + dy / L * t


def eye_light(ring, c, u):
    """the eye's light, only below (the sides stay dark): a DIM_GLOW half-moon and a GLOW edge stuck to the black ring.
    ring and c (the eye's centre) in final units; u = the hero's unit r (the eye's white is 0.9 u), in final units."""
    def band(t):   # the ring pushed outward by t(sine of the angle)
        return [push(p, c, t((p[1] - c[1]) / math.dist(p, c))) for p in ring]
    return [(DIM_GLOW, band(lambda s: 0.3 * u * max(0, (s - 0.3) / 0.7) ** 1.3)),
            (GLOW, band(lambda s: 0.17 * u * min(1, max(0, (s - 0.1) / 0.6))))]


def eye_in_the_dark(A, T, P, r, open_eye=True):
    """hood with the hook and the void; the eye (the same Art.eye) kept small, so the dark shows around it.
    The eye's light goes only downward: a GLOW edge stuck to the ring and a DIM_GLOW half-moon (behind the eye), and a
    DIM_GLOW reflection on the bottom edge of the opening. On top, the hood's shadow (the void itself) covers ~13% of the
    top of the white.
    open_eye=False: the eye vanishes in the dark and leaves a glint streak (the same rnd calls: the body doesn't change)."""
    rnd = A.rnd
    cx, cy = P(0, 0)
    void_r, eye_r, top = 1.8 * r, 0.9 * r, cy - 0.8 * r   # void 1.8 r, white 0.9 r: the dark shows around the white
    # top at a lower point (leaves hood on top: the brim that casts the shadow) and the bottom a bit
    # deeper (room for the light below)
    void = [(x + (cy - y) * 0.12 * (y < top), y - (top - y) * 0.15 * (y < top) + (y - cy) * 0.06 * (y > cy))
            for x, y in blob(cx, cy + 0.02 * r, void_r, void_r, 12, rnd, 0.03)]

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
    light = eye_light(ring, c, u)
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
    """'The Watcher': the eye peeks out of the dark of the hood, the claw comes out of a
    sleeve at chest height, the cloak has folds and 3 tentacle feet come out from under the hem. No clasp in the middle
    (it looked like a mouth). eye='closed' is the blink frame. pose picks the claw's pose."""
    A = Art(seed, k, d); r = 16
    P = lambda dx, dy: (50 + dx * r, 45 + dy * r)
    folds = [(T['shadow'], limb([P(*q) for q in c], [w * r for w in ws])) for c, ws in WATCHER_FOLDS]
    hem(A, T, P, r, SHOULDERS[0] + WATCHER_HEM + SHOULDERS[1], WATCHER_FEET, lining=WATCHER_LINING,
        shadow=CLOAK_SHADOW[:4] + [(2.3, 3.55)] + CLOAK_SHADOW[5:], details=folds)
    claw(A, T, P, r, *WATCHER_CLAWS[pose], sleeve=True)   # before the hood: the sleeve comes out from under it
    eye_in_the_dark(A, T, P, r, eye == 'open')
    return A


# ---------------------------------------------------------------- items: XP crystals, pickups, the bone shard and the vein pool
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


MEAT = dict(light='#f4a898', base='#e0786a', shadow=VEIN)        # heal: light coral flesh (L 183 / 141 / 80)
LEATHER = dict(light='#85583e', base='#66422b', shadow='#45291b')  # chest: dark leather (L 96 / 72 / 46; L 38 sank into the floor)
ICHOR = dict(light='#ffd86a', base='#f0a830', shadow='#b06a14')  # ichor: the gods' golden blood (L 216 / 175 / 115)


def heal(k, d, T=MEAT, seed=47):
    """heal pickup: a chunk of flesh on a bone whose double knob sticks out at the top-right. Light coral flesh, never
    the crawler's wine (a pickup can't look like enemy scraps); the bone is the strongest read."""
    A = Art(seed, k, d); r = A.rnd
    A.group([(tentacle([(50, 52), (68, 33), (82, 19)], [13, 11, 10], 5), BONE, 1),
             (blob(79, 11, 8, 7, 7, r, 0.08), BONE, 1), (blob(90, 22, 8, 7, 7, r, 0.08), BONE, 1)])
    meat = turn(jitter(blob(40, 62, 38, 29, 11, r, 0.08), 0.5, r), (40, 62), -0.6)
    A.group([(meat, T['base'], 1)], [(T['light'], crescent(meat, (40, 62), -2.9, -0.9, 0.4)),
                                     (T['shadow'], crescent(meat, (40, 62), 0.0, 2.4, 0.35)),
                                     A.sliver([(18, 58), (28, 62), (34, 56), (46, 60)], 0.6, VEIN)])   # one vein in the flesh
    return A


def magnet(k, d, seed=53):
    """magnet pickup: an eye sigil - a bone almond with an iris in the crystals' teal (it pulls them) and a black slit,
    bone rays around it like a sun. A sign, not a creature: no veins and no Art.eye."""
    A = Art(seed, k, d); r = A.rnd
    top = curve([(4, 52), (26, 36), (50, 30), (74, 33), (96, 50)], 9)
    bottom = curve([(96, 50), (74, 68), (50, 74), (26, 69), (4, 52)], 9)[1:-1]
    # 6 short spikes from the almond's edge, evenly around like a sun (the almond's tips are the other 2); the lower
    # ones shorter (2 long rays under the eye read as legs)
    for a, length, w in ((-1.55, 17, 9), (-2.35, 14, 8), (-0.8, 15, 8), (1.6, 9, 7.5), (2.35, 8, 7), (0.8, 9, 7)):
        rb = radius(top + bottom, 50, 52, a) - 3
        p0 = (50 + math.cos(a) * rb, 52 + math.sin(a) * rb)
        A.group([(limb([p0, (p0[0] + math.cos(a) * (length + 3), p0[1] + math.sin(a) * (length + 3))], [w, 0]), BONE, 0.85)])
    iris = jitter(blob(50, 52, 17, 17, 10, r, 0.06), 0.3, r)
    slit = limb([(48, 38), (47, 52), (49, 66)], [0, 6, 0])
    A.group([(jitter(top + bottom, 0.4, r), BONE, 1)],
            [(GEM_TEAL['shadow'], iris), (GEM_TEAL['base'], crescent(iris, (50, 52), -3.1, -0.2, 0.55)), (BLACK, slit)])
    return A


def chest(k, d, T=LEATHER, seed=59):
    """chest (dropped by elites), front-on and a bit from above: dark leather with bone straps and bone corners, a bone
    lock with a teal crystal, and the teal light of the loot leaking where the crooked lid lifts at the right."""
    A = Art(seed, k, d); r = A.rnd
    A.group([([(30, 44), (99, 14), (101, 46), (40, 48)], GEM_TEAL['light'], 1)])   # the light inside, between lid and box
    box = jitter([(6, 46), (96, 44), (94, 86), (52, 89), (9, 87)], 0.5, r)
    A.group([(box, T['base'], 1)], [(T['shadow'], [(8, 74), (52, 76), (95, 72), (94, 86), (52, 89), (9, 87)])])
    for c in ([(28, 46), (27, 66), (28, 88)], [(73, 45), (74, 66), (72, 88)]):   # bone straps on the box
        A.group([(tentacle(c, [9, 8.5, 9], 4), BONE, 0.8)])
    for c in ([(4, 76), (6, 90), (18, 91)], [(97, 74), (96, 89), (84, 90)]):     # bone corners
        A.group([(c, BONE, 0.8)])
    hinge, lift = (4, 44), -0.07   # the lid is ajar: it turns up around the left hinge
    lid = turn(jitter([(4, 44), (7, 28), (18, 14), (36, 6), (56, 3), (76, 6), (90, 12), (99, 22), (100, 30), (60, 38)],
                      0.5, r), hinge, lift)
    A.group([(lid, T['light'], 1)], [(T['base'], turn([(5, 40), (60, 34), (100, 27), (100, 30), (60, 38), (4, 44)], hinge, lift))])
    for c in ([(26, 9), (24, 24), (27, 41)], [(71, 5), (74, 20), (73, 35)]):       # bone straps on the lid
        A.group([(tentacle(turn(c, hinge, lift), [9, 8.5, 9], 4), BONE, 0.8)])
    A.group([(jitter(blob(50, 40, 10, 11, 8, r, 0.06), 0.3, r), BONE, 1)])          # lock plate
    A.group([([(50, 32), (56, 40), (50, 49), (44, 40)], GEM_TEAL['base'], 0.6)],
            [(GEM_TEAL['light'], [(50, 32), (44, 40), (50, 40)])])
    return A


def ichor(k, d, T=ICHOR, seed=61):
    """ichor (the currency): a drop of the gods' golden blood, point up and leaning a bit, faceted like the crystals.
    Its own colour: neither the crystals' teal nor the crawler's wine."""
    drop = [(56, 0), (66, 28), (80, 56), (79, 80), (66, 97), (44, 100), (27, 87), (22, 64), (34, 34)]
    return crystal(k, d, T, seed, [(drop, (52, 66))])


def bomb(k, d, T=ICHOR, seed=73):
    """bomb (Endless only): a skull-bone shell cracked open by the golden fire inside, with a lit fuse that curls like a
    tentacle. Bone and fire, never a plain black ball: on this floor black sinks, and the crack says it is about to burst."""
    A = Art(seed, k, d); r = A.rnd
    fuse = curve([(58, 26), (62, 10), (78, 4), (88, 14)], 7)
    A.group([(limb(fuse, widths([10, 8, 7], 7)), LEATHER['light'], 1)])
    flame = [(88, 28), (76, 18), (80, 6), (78, -8), (90, -2), (98, -18), (102, 0), (112, 2), (104, 18)]
    A.group([(jitter(flame, 0.4, r), T['base'], 1)], [(T['light'], [(90, 22), (84, 14), (90, 6), (97, -4), (98, 8), (102, 12)])])
    A.group([(limb([(40, 28), (76, 24)], [19, 17]), LEATHER['base'], 1)])   # the collar the fuse comes out of
    shell = jitter(blob(52, 66, 42, 40, 13, r, 0.04), 0.5, r)
    crack = [(20, 44), (36, 54), (46, 46), (57, 62), (72, 52), (88, 64), (72, 66), (62, 80), (50, 66), (38, 72), (32, 60)]
    core = [(30, 53), (37, 59), (46, 53), (56, 69), (71, 58), (78, 62), (68, 61), (60, 73), (50, 59), (40, 65), (36, 58)]
    A.group([(shell, BONE, 1)], [(GEM_BONE['base'], crescent(shell, (52, 66), -0.5, 2.6, 0.32)),
                                 (BLACK, limb([(57, 74), (52, 86), (58, 98)], [6, 4, 0])),   # the crack runs on
                                 (BLACK, limb([(36, 52), (30, 40), (36, 31)], [5, 3, 0])),
                                 (BLACK, outline(crack, 4, r, (0.8, 1.2))), (T['base'], crack), (T['light'], core)])
    return A


def bone_shard(k, d, seed=67):
    """the Bone Orbit's shard: a curved bone fang with a broken (jagged) base, bone with a bone-shadow band on the
    right side. A sickle, never a diamond: the medium XP crystal is a bone diamond."""
    A = Art(seed, k, d)
    fang, shade = fang_shape()
    A.group([(jitter(fang, 0.5, A.rnd), BONE, 1)], [(GEM_BONE['base'], shade)])
    return A


def fang_shape():
    """the bone shard's fang (tip at the top-right, jagged base at the bottom) and its shadow band, in a 0-100 box."""
    fang = tentacle([(38, 100), (26, 72), (28, 42), (42, 16), (62, 0)], [30, 26, 19, 9, 0], 9)
    (x0, y0), (x1, y1) = fang[-1], fang[0]
    fang += [(x0 + (x1 - x0) * 0.35, y0 + (y1 - y0) * 0.35 - 7), (x0 + (x1 - x0) * 0.65, y0 + (y1 - y0) * 0.65 + 3)]
    return fang, tentacle([(48, 98), (38, 72), (38, 44), (48, 20), (62, 2)], [10, 10, 8, 4, 0], 9)


def vein_pool(k, d, seed=71):
    """Vein Pools (the hero's weapon): a translucent wine puddle seen from above like the floor, NO black outline
    (a decal under the enemies): a lumpy outer pool, a denser one inside and the eye's veins - zigzag slivers with
    branches - leaving the middle."""
    A = Art(seed, k, d); r = A.rnd
    outer = blob(50, 50, 50, 47, 14, r, 0.1)
    inner = blob(50, 51, 28, 26, 11, r, 0.12)
    veins = []   # like the eye's: from the edge inward, zigzag, thin tip, ~1/3 with a branch; they never meet
    for i in range(9):
        a = 2 * math.pi * (i + r.uniform(-0.3, 0.3)) / 9
        ca, sa = math.cos(a), math.sin(a)
        rb, end = radius(outer, 50, 50, a) * 0.92, r.uniform(12, 24)
        pts = []
        for j in range(4):
            t = rb + (end - rb) * j / 3
            dv = 0 if j == 0 else (1 if j % 2 else -1) * r.uniform(2, 4.5)
            pts.append((50 + ca * t - sa * dv, 50 + sa * t + ca * dv))
        veins.append(('#c24a5cd9', limb(pts, [3.4, 3, 2.4, 0])))
        if r.random() < 0.4:
            b, ba = pts[1], a + math.pi + r.choice([-1, 1]) * r.uniform(0.6, 0.9)
            veins.append(('#c24a5cd9', limb([b, (b[0] + math.cos(ba) * 9, b[1] + math.sin(ba) * 9)], [2.4, 0])))
    A.group([(outer, '#8f3e4873', 0), (inner, '#8f3e4866', 0)], veins)
    return A


# ---------------------------------------------------------------- the 12 weapon and passive icons (UI tiles)
# A UI tile, not a world piece: viewBox 0 0 64 64 = 64 px on the level-up card, 32 px in the HUD. Each icon is drawn in a
# 128 x 128 design box (k = 0.5). Outline 2 units = 1 px at the HUD's 32 px (the 1 px minimum; ~4% of the drawing).
# Frame like the UI buttons (black border + trim, flat void inside): weapons square with a teal trim, passives with cut
# corners and a bone trim, so the two kinds tell apart by shape as well as colour (also in grey).
ICON, ICON_D, ICON_INNER = 64, 2.0, 4
BLOOD = dict(light='#c24a5c', base=VEIN, shadow='#5c1036')   # Blood Nova and Vein Pools (the vein pool's colours)
POOL_VEIN = '#e8838f'   # the pool's veins on the icon: lighter than #c24a5c so they glow on the dark blood (L 152)


def place(p, s, a, at, c=(50, 50)):
    """p scaled by s around c, turned by a (radians) and moved to at: reuses a piece's shape inside an icon."""
    return [(at[0] + x, at[1] + y) for x, y in turn([((x - c[0]) * s, (y - c[1]) * s) for x, y in p], (0, 0), a)]


def arc(c, R, a0, a1, n=9):
    return [(c[0] + math.cos(a0 + (a1 - a0) * i / (n - 1)) * R, c[1] + math.sin(a0 + (a1 - a0) * i / (n - 1)) * R)
            for i in range(n)]


def icon_frame(passive, evolved=False):
    def square(t):   # the tile inset by t; the passives' cut corners shrink by t(2 - sqrt 2)
        e, a, b = max(0.0, 9 - t * 0.586) if passive else 0, t, ICON - t
        pts = [(a + e, a), (b - e, a), (b, a + e), (b, b - e), (b - e, b), (a + e, b), (a, b - e), (a, a + e)]
        return [q for i, q in enumerate(pts) if q != pts[i - 1]]
    frame = [(BLACK, square(0)), (BONE if passive else ICHOR['light'] if evolved else GLOW, square(2)), (VOID, square(ICON_INNER))]
    if evolved:   # gold L brackets in the 4 corners (black edge inside): "evolved" by shape too, in grey. The void stays
        i, o = ICON_INNER, ICON - ICON_INNER   # square: filled corner triangles made it an octagon, the passives' shape
        for cx, cy, sx, sy in ((i, i, 1, 1), (o, i, -1, 1), (i, o, 1, -1), (o, o, -1, -1)):
            bracket = lambda L, w: [(cx + sx * x, cy + sy * y) for x, y in ((0, 0), (L, 0), (L, w), (w, w), (w, L), (0, L))]
            frame += [(BLACK, bracket(15, 4)), (ICHOR['base'], bracket(14, 3))]
    return frame


def icon(draw, name, seed, passive=False, evolved=False):
    A = Art(seed, 0.5, ICON_D)
    draw(A)
    x0, x1, y0, y1 = A.bbox()
    lo, hi = ICON_INNER + 1, ICON - ICON_INNER - 1
    assert lo <= x0 and x1 <= hi and lo <= y0 and y1 <= hi, (name, A.bbox())   # 1 unit of void inside the frame
    body = '\n'.join(f'  <path {fill(c)} d="{path(p)}"/>' for c, p in icon_frame(passive, evolved) + A.layers)
    (OUT / 'icons').mkdir(exist_ok=True)
    (OUT / 'icons' / f'{name}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {ICON} {ICON}" '
                                               f'width="{ICON}" height="{ICON}">\n{body}\n</svg>\n', encoding='utf-8', newline='\n')
    print(f'icons/{name}.svg: drawing {x1 - x0:.0f} x {y1 - y0:.0f} of {ICON}, {len(A.layers)} polygons')


def lit_eye(A, cx, cy, r):
    """the hero's eye in the dark (the icon's void is the hood's void), with the hero's light only below."""
    i0 = len(A.layers)
    A.eye(cx, cy, r)
    A.layers[i0:i0] = eye_light(A.layers[i0][1], (cx * A.k, cy * A.k), r / 0.9 * A.k)


def icon_claw(A):
    """Claw Swipe: the hero's claw (pose 0 on a short sleeve) and, above it, the bone crescent the game draws for the
    swipe, as the trail of the fingers."""
    sweep = arc((28, 106), 86, math.radians(-76), math.radians(-16), 11)
    A.group([(limb(sweep, [13 * math.sin(math.pi * i / 10) ** 0.8 for i in range(11)]), BONE, 1)])
    r, (_, arm_w, hand, fingers) = 30, WATCHER_CLAWS[0]
    P = lambda dx, dy: place([(dx, dy)], r, -0.5, (44, 74), c=(3.2, 1.25))[0]
    claw(A, HERO, P, r, [(2.45, 1.75), (2.8, 1.58), (3.1, 1.35)], arm_w, hand, fingers, sleeve=True)   # a short sleeve


def icon_beam(A):
    """Gaze Beam: the hero's eye in the dark (the tile's void is the hood's void) firing the beam the game draws
    (black edge, teal, bone core)."""
    line = [(42, 84), (76, 52), (106, 24)]
    A.group([(limb(line, [12, 18, 18]), GLOW, 1)], [(BONE, limb(line, [3, 6.5, 6.5]))])
    lit_eye(A, 42, 82, 21)


def icon_orbit(A, n=3, s=0.42, R=33, trail=1.3):
    """Bone Orbit: 3 bone shards (the field's shard) circling the hero's eye clockwise, each with a short trail.
    Ossuary Ward (evolved) calls it with 6 shards of 2 sizes (s = a list, cycled): 6 equal ones read as a saw blade."""
    c, ss = (63, 65), s if isinstance(s, list) else [s]
    fang, shade = fang_shape()
    for i in range(n):
        t, si = math.radians(-100 + 360 / n * i), ss[i % len(ss)]
        A.layers.append((GEM_BONE['shadow'], A._e(limb(arc(c, R, t - trail, t - 0.25, 7), [0, 2, 3, 4, 5, 6, 0]))))
        at = (c[0] + math.cos(t) * R, c[1] + math.sin(t) * R)
        A.group([(jitter(place(fang, si, t + math.pi, at), 0.3, A.rnd), BONE, 1)],
                [(GEM_BONE['base'], place(shade, si, t + math.pi, at))])
    lit_eye(A, 64, 64, 10)


def icon_lash(A):
    """Tentacle Lash: one big hero tentacle (petrol, darker underside, cut base) cracking like a whip, the tip curling
    back. No streaks: those belong to Quick Tendrils, and a whoosh at the tip read as a hook."""
    ctrl = [(28, 102), (40, 88), (46, 71), (60, 55), (80, 51), (96, 39), (100, 25), (90, 19)]
    A.group([(jitter(tentacle(ctrl, [28, 25, 20, 16, 12, 8, 5, 0], 14), 0.3, A.rnd), HERO['light'], 1)],
            [(HERO['base'], tentacle([(x + 3, y + 4) for x, y in ctrl[:6]], [12, 10, 8, 6, 4, 0], 10))])


def icon_nova(A):
    """Blood Nova: a ring of blood splashing outward - spikes of uneven length, the void in the middle, drops flying off."""
    c = (66, 64)
    tips = blood_ring(A, c, 22, (30, 33), [37, 40, 43, 46], 21)
    blood_drops(A, c, tips[:4], 42)


def blood_ring(A, c, n, short, longs, hole):
    """a ring of blood with n spikes of uneven length (short base, long tips) around a void hole; returns the angles of
    the longest tips."""
    r, pts, tips = A.rnd, [], []
    for i in range(n):
        a = 2 * math.pi * (i + r.uniform(-0.15, 0.15)) / n
        R = r.uniform(*short) if i % 2 == 0 else r.choice(longs)
        pts.append((c[0] + math.cos(a) * R, c[1] + math.sin(a) * R))
        if R > (longs[1] + longs[2]) / 2:
            tips.append(a)
    A.group([(pts, BLOOD['base'], 1)], [(BLOOD['light'], crescent(pts, c, -3.0, -0.5, 0.4)),
                                        (BLOOD['shadow'], crescent(pts, c, 0.5, 2.6, 0.3))])
    A.group([(blob(c[0], c[1], hole, hole, 11, r, 0.1), VOID, 0.8)])
    return tips


def blood_drops(A, c, angles, r0, s=1):
    for a in angles:   # a drop flying off the longest spikes
        q = lambda rr: (c[0] + math.cos(a) * rr, c[1] + math.sin(a) * rr)
        A.group([(limb([q(r0), q(r0 + 3 * s), q(r0 + 6 * s), q(r0 + 8.5 * s)], [0, 4.5 * s, 6.5 * s, 0]),
                  BLOOD['light'], 0.8)])   # point back, round front


def icon_pools(A, maw=None):
    """Vein Pools: the field's pool (same shape and veins, thicker) seen low: dark blood with the veins glowing in it
    (as on the field, the veins are the brightest part), a bone sheen, and a drop falling in, so it reads as liquid.
    Light pink pools with veins read as marbled meat; a drop is the liquid sign."""
    src = vein_pool(1, 0)
    colors = {'#8f3e4873': BLOOD['shadow'], '#8f3e4866': BLOOD['base'], '#c24a5cd9': POOL_VEIN}
    s, (x, y) = 0.94, (64, 84)
    polys = [(colors[col], [(x + (px - 50) * s, y + (py - 50) * s * 0.6) for px, py in p]) for col, p in src.layers]
    veins = [(col, outline(p, 0.9, A.rnd, var=(1, 1))) for col, p in polys[2:]]
    sheen = limb([(x - 32, y - 2), (x - 21, y - 8), (x - 6, y - 12)], [0, 4, 0])
    A.group([(polys[0][1], polys[0][0], 1)], [polys[1]] + veins + [(BONE, sheen)])
    if maw:
        maw(A, x, y)
    A.group([(limb([(x, y - 58), (x, y - 50), (x, y - 43), (x, y - 39), (x, y - 36)], [0, 6, 10.5, 9, 0]), BLOOD['light'], 1)])


def icon_hide(A):
    """Thick Hide: a crooked shield of the hero's hide (petrol, light at the top-left) armoured with 3 arched bone bands."""
    r = A.rnd
    shield = jitter([(22, 24), (46, 18), (66, 14), (88, 18), (106, 26), (104, 60), (94, 86), (78, 104), (64, 114),
                     (48, 102), (32, 86), (22, 58)], 0.6, r)
    A.group([(shield, HERO['base'], 1)], [(HERO['light'], crescent(shield, (64, 60), -3.1, -1.2, 0.35)),
                                          (HERO['shadow'], crescent(shield, (64, 60), -0.6, 1.6, 0.3))])
    for y, w in ((38, 32), (62, 30), (86, 20)):
        pts = [(64 + w * u, y - 9 * (1 - u * u)) for u in (-1, -0.5, 0, 0.5, 1)]
        A.group([(jitter(limb(pts, [7, 12, 13, 12, 7]), 0.3, r), BONE, 0.8)],
                [(GEM_BONE['base'], limb([(x, yy + 3.5) for x, yy in pts], [2, 5, 6, 5, 2]))])


def icon_tendrils(A):
    """Quick Tendrils: the hero's 3 tentacle feet trailing behind the hem as he dashes right, tips curled, bone speed
    streaks above and below."""
    for line in ([(18, 30), (54, 30)], [(20, 100), (60, 100)]):
        A.group([(limb(line, [0, 6]), BONE, 0.7)])
    for ctrl, w in (([(98, 54), (80, 46), (60, 40), (42, 44), (30, 38), (32, 28)], 17),
                    ([(98, 64), (78, 66), (56, 62), (36, 68), (22, 64), (22, 54)], 18),
                    ([(98, 72), (80, 82), (62, 86), (46, 84), (38, 92), (44, 98)], 15)):
        A.group([(jitter(tentacle(ctrl, [w, w * 0.85, w * 0.65, w * 0.45, w * 0.3, 0], 11), 0.3, A.rnd), HERO['base'], 1)])
    A.group([(jitter(blob(100, 63, 13, 21, 9, A.rnd, 0.08), 0.3, A.rnd), HERO['light'], 1)])   # the hem the feet leave


def icon_pull(A):
    """Abyssal Pull: a whirlpool of the abyss (hero tones) sucking teal XP crystals (the small gem) into its dark middle."""
    c = (64, 64)
    for i, tone in enumerate(('light', 'base', 'light')):
        a0 = 2 * math.pi * i / 3
        pts = [(c[0] + math.cos(a0 + 3.0 * t) * (49 - 37 * t), c[1] + math.sin(a0 + 3.0 * t) * (49 - 37 * t))
               for t in (j / 11 for j in range(12))]
        A.group([(limb(pts, [0, 2, 4, 6, 8, 9, 10, 11, 12, 12, 11, 8]), HERO[tone], 1)])
    A.group([(blob(c[0], c[1], 14, 14, 10, A.rnd, 0.08), VOID, 0.8)])
    gem = [(56, 0), (80, 36), (48, 100), (22, 60), (30, 22)]
    for a in (-2.0, 0.1, 2.15):
        at = (c[0] + math.cos(a) * 38, c[1] + math.sin(a) * 38)
        p = place(gem, 0.21, a - math.pi / 2, at)
        A.group([(p, GEM_TEAL['base'], 1)], facets(p, at, GEM_TEAL))


def icon_sharp(A):
    """Sharp Bone: one big bone fang-blade (the shard's broken base, longer and straighter), the tip dipped in blood,
    and a bone glint at the point. A drip under the blade read as a little flag."""
    ctrl = [(28, 104), (34, 78), (52, 52), (78, 30), (106, 16)]
    line, ws = curve(ctrl, 12), widths([26, 24, 18, 10, 0], 12)
    blade = limb(line, ws)
    (x0, y0), (x1, y1) = blade[-1], blade[0]
    base = [(x0 + (x1 - x0) * 0.35, y0 + (y1 - y0) * 0.35 + 6), (x0 + (x1 - x0) * 0.65, y0 + (y1 - y0) * 0.65 - 4)]
    tip = limb(line[7:], [w * 0.97 for w in ws[7:]])
    (x0, y0), (x1, y1) = tip[-1], tip[0]   # jagged edge where the blood ends, like a dipped blade
    edge = [(x0 + (x1 - x0) * j / 4 + (-3 if j % 2 else 2), y0 + (y1 - y0) * j / 4 + (3 if j % 2 else -2)) for j in (1, 2, 3)]
    nrm = [(lambda dx, dy: (-dy / math.hypot(dx, dy), dx / math.hypot(dx, dy)))(*(b[0] - a[0], b[1] - a[1]))
           for a, b in zip([line[0]] + line[:-1], line[1:] + [line[-1]])]   # limb's left side = the lower edge here
    shade = limb([(x + nx * w * 0.32, y + ny * w * 0.32) for (x, y), (nx, ny), w in zip(line, nrm, ws)], [w * 0.36 for w in ws])
    A.group([(jitter(blade + base, 0.4, A.rnd), BONE, 1)], [(GEM_BONE['base'], shade), (BLOOD['light'], tip + edge)])
    for line in ([(92, 42), (102, 42), (112, 42)], [(102, 33), (102, 42), (102, 51)]):   # the glint: a 4-point star, under the point
        A.group([(limb(line, [0, 3.2, 0]), BONE, 0.6)])


def icon_eyes(A):
    """Many Eyes: five of the hero's eyes opening in the dark, each lit from below like his, all of different sizes,
    spread along a diagonal (never 2 side by side or 3 in a triangle: that makes a face)."""
    for x, y, er in ((44, 78, 19), (83, 56, 12), (101, 29, 7.5), (94, 96, 7), (29, 34, 6)):
        lit_eye(A, x, y, er)


def icon_hunger(A):
    """Hunger: a lamprey maw of coral flesh (the Heal pickup's colours): a ring of hooked bone fangs around a deep dark
    throat, a wine gum ring between them."""
    r, c = A.rnd, (64, 64)
    flesh = jitter(blob(c[0], c[1], 47, 45, 13, r, 0.06), 0.5, r)
    A.group([(flesh, MEAT['base'], 1)], [(MEAT['light'], crescent(flesh, c, -3.0, -0.4, 0.35)),
                                         (MEAT['shadow'], crescent(flesh, c, 0.3, 2.7, 0.22)),
                                         (MEAT['shadow'], blob(c[0], c[1] + 1, 31, 30, 12, r, 0.06))])
    throat = blob(c[0], c[1] + 1, 25, 24, 11, r, 0.08)
    A.group([(throat, VOID, 0.8)])
    for i in range(8):
        a = 2 * math.pi * (i + 0.3 + r.uniform(-0.12, 0.12)) / 8
        R = radius(throat, c[0], c[1] + 1, a) + 3
        q = lambda rr, da: (c[0] + math.cos(a + da) * rr, c[1] + 1 + math.sin(a + da) * rr)
        A.group([(limb([q(R, 0), q(R - 7, 0.08), q(R - 13, 0.22)], [10, 6, 0]), BONE, 0.7)])


ICONS = [('clawSwipe', icon_claw), ('gazeBeam', icon_beam), ('boneOrbit', icon_orbit), ('tentacleLash', icon_lash),
         ('bloodNova', icon_nova), ('veinPools', icon_pools), ('thickHide', icon_hide), ('quickTendrils', icon_tendrils),
         ('abyssalPull', icon_pull), ('sharpBone', icon_sharp), ('manyEyes', icon_eyes), ('hunger', icon_hunger)]


def wraps(A, P, ats, half):
    """the hero's tentacle in turns round a shaft."""
    A.group([(P([(x - 2, -half), (x + 4, -half + 0.6), (x + 2, half), (x - 4, half - 0.6)]), HERO['light'], 1) for x in ats])


def harpoon(A, at, a, s, rope=None):
    """the Bone Harpoon: one long bone carved into uneven barbs, its 2 knuckles left at the end, pointing along the
    angle a; at = the middle. The same shape as in src/render/thrownfx.js."""
    P = lambda pts: place([(x + 37, y) for x, y in pts], s, a, at, c=(0, 0))
    if rope:
        A.group([(jitter(tentacle(rope, [12 * s, 12 * s, 11 * s, 10 * s, 8 * s, 0], 14), 0.3, A.rnd), HERO['light'], 1)])
    bone = P([(0, 0.3), (-10, -4.6), (-21, -13), (-18, -5), (-30, -4.4), (-40, -13.4), (-36, -4), (-62, -4), (-68, -9), (-75, -6.5),
              (-74, 0), (-76, 5.5), (-70, 9), (-63, 4), (-45, 4.4), (-50, 11), (-35, 5), (-26, 5), (-31, 15), (-16, 7), (-8, 4)])
    A.group([(jitter(bone, 0.2, A.rnd), BONE, 1)],
            [(GEM_BONE['base'], P([(-3, 0.8), (-36, 0.8), (-74, 1.5), (-76, 5.5), (-70, 9), (-63, 4), (-45, 4.4), (-50, 11), (-35, 5),
                                   (-26, 5), (-31, 15), (-16, 7), (-8, 4)]))])
    wraps(A, P, (-59, -51), 7)


def icon_harpoon(A):
    """Bone Harpoon: the harpoon thrown up and to the right, on a tentacle that reels it back."""
    harpoon(A, (71, 53), -0.78, 1.12, rope=[(41, 83), (30, 97), (42, 107), (60, 99), (77, 100), (97, 95)])


def icon_hooks(A):
    """Leviathan Hooks: one great grapnel of 2 uneven bone hooks, hauled by a spine torn out whole."""
    P = lambda pts: place([(x + 26, y) for x, y in pts], 1.0, -0.78, (73, 55), c=(0, 0))
    for x, y, a, s in ((41, 88, -0.75, 0.95), (32, 98, -0.95, 0.8)):   # the vertebrae
        V = lambda pts, x=x, y=y, a=a, s=s: place(pts, s * 1.5, a, (x, y), c=(0, 0))
        A.group([(V([(-5, -3), (-1, -4), (-2, -9), (2, -5.4), (5, -3.4), (5, 3.4), (1.4, 4.4), (-1.6, 8), (-1, 4), (-5, 3)]), BONE, 0.8)],
                [(GEM_BONE['base'], V([(-5, 0.3), (5, 0.4), (5, 3.4), (1.4, 4.4), (-1.6, 8), (-1, 4), (-5, 3)]))])
    hooks = [(limb(P([(-27, 0), (-17, 9), (-11, 21), (-14, 33), (-25, 41), (-40, 42), (-52, 36)]), [12, 15, 16, 15, 11, 7, 0]), BONE, 1),
             (limb(P([(-27, 0), (-19, -8), (-15, -17), (-19, -26), (-29, -31), (-42, -29)]), [11, 13, 13, 11, 7, 0]), BONE, 1),
             (P([(-30, 40), (-34, 28), (-43, 40)]), BONE, 1), (P([(-23, -28), (-27, -19), (-34, -29)]), BONE, 1),
             (P([(4, 0), (-14, -5), (-26, -7), (-48, -4.5), (-56, -8), (-61, 0), (-55, 8), (-48, 4.5), (-26, 7), (-13, 5)]), BONE, 1)]
    A.group(hooks, [(GEM_BONE['base'], limb(P([(-24, 5), (-17, 14), (-15, 22), (-18, 31), (-27, 37), (-40, 40)]), [0, 6, 7, 6, 5, 0])),
                    (GEM_BONE['base'], limb(P([(-24, -5), (-20, -11), (-18, -17), (-22, -24), (-31, -28)]), [0, 5, 6, 5, 0])),
                    (GEM_BONE['base'], P([(-2, 1), (-26, 1.4), (-60, 1), (-55, 8), (-48, 4.5), (-26, 7), (-13, 5)]))])
    wraps(A, P, (-41, -33), 9)


def hatchling(A, x, y, r, a, fangs=False):
    """one of the brood, swimming along the angle a: the hero's hood, his eye in the dark and 3 tentacles. fangs: the
    evolved one, with a ring of teeth and 2 bone spines. The same shape as in src/render/thrownfx.js."""
    flip = -1 if math.cos(a) < 0 else 1
    P = lambda pts: place([(px, py * flip) for px, py in pts], r, a, (x, y), c=(0, 0))
    A.group([(limb(P([(-0.7, d * 0.7), (-1.6, d * 1.5), (-2.3, d * 1.75), (-3.0, d * 1.6 + 0.25)]), [0.62 * r, 0.46 * r, 0.3 * r, 0]),
              HERO['light'], 1) for d in (-0.66, 0.05, 0.72)])
    if fangs:
        A.group([(limb(P([(0.1, -1.2), (-0.35, -1.9), (-1.0, -2.3)]), [0.62 * r, 0.42 * r, 0]), BONE, 1),
                 (limb(P([(-0.8, -1.1), (-1.25, -1.65), (-1.8, -1.95)]), [0.56 * r, 0.36 * r, 0]), BONE, 1)])
    hood = [(1.02, -0.98), (0.42, -1.4), (-0.42, -1.44), (-1.2, -1.12), (-1.9, -1.28), (-2.5, -0.98), (-2.0, -0.72), (-1.62, -0.2),
            (-1.7, 0.5), (-1.3, 1.02), (-0.5, 1.38), (0.36, 1.34), (0.98, 1.0), (1.3, 0.1)]
    A.group([(jitter(P(hood), 0.2, A.rnd), HERO['base'], 1)],
            [(HERO['light'], P(hood[:6] + [(-1.7, -0.96), (-1.1, -0.7), (-0.6, -0.84), (0.1, -1.0)])),
             (VOID, P([(0.24 + math.cos(t * 2 * math.pi / 12) * 0.98, math.sin(t * 2 * math.pi / 12) * 1.03) for t in range(12)]))])
    ex, ey = P([(0.26, 0)])[0]
    if fangs:
        A.eye(ex, ey, r * 0.44)
        ring = []
        for i in range(8):
            t = (i + 0.2 * math.sin(i * 5)) / 8 * 2 * math.pi
            at = lambda q, da: (0.24 + math.cos(t + da) * q, math.sin(t + da) * q)
            ring.append((P([at(1.2, 0.24), at(1.2, -0.24), at((0.68, 0.84, 0.74, 0.86)[i % 4], 0.1)]), BONE, 0.6))
        A.group(ring)
    else:
        A.eye(ex, ey, r * 0.72)


def icon_brood(A):
    """Brood Eyes: a hatchling swimming up out of the dark, a smaller one behind it (never side by side: that makes a face)."""
    hatchling(A, 97, 95, 8.5, -0.3)
    hatchling(A, 78, 47, 17, -0.6)


def icon_ravenous(A):
    """Ravenous Brood: a great one alone, its ring of fangs wide open round the eye."""
    hatchling(A, 78, 58, 19, -0.5, True)


def icon_pulse(A):
    """Racing Pulse: a torn-out heart, crooked, its vessels cut short, with the beat in bone slivers on both sides."""
    r = A.rnd
    for ctrl, w in (([(52, 46), (46, 33), (50, 22)], 15), ([(70, 42), (76, 29), (90, 24)], 13), ([(62, 42), (62, 30), (66, 20)], 10)):
        A.group([(limb([ctrl[0], ctrl[1], ctrl[2]], [w, w * 0.9, w * 0.8]), BLOOD['shadow'] if w == 10 else BLOOD['base'], 1)])
    heart = jitter([(34, 52), (42, 38), (56, 38), (64, 45), (76, 36), (92, 42), (96, 58), (88, 78), (72, 98), (60, 109), (50, 96),
                    (38, 76)], 0.6, r)
    A.group([(heart, BLOOD['base'], 1)], [(BLOOD['light'], crescent(heart, (64, 66), -3.1, -1.5, 0.4)),
                                          (BLOOD['shadow'], crescent(heart, (64, 66), -0.5, 1.7, 0.34)),
                                          (POOL_VEIN, limb([(62, 50), (58, 62), (64, 74), (60, 88)], [0, 4, 3, 0])),
                                          (POOL_VEIN, limb([(60, 64), (72, 66), (80, 60)], [3, 2.5, 0]))])
    for R, k in ((39, 0.42), (47, 0.26)):
        for side in (0, math.pi):
            pts = arc((64, 70), R, side - k, side + k, 7)
            A.group([(limb(pts, [0, 3, 5, 5.5, 5, 3, 0]), BONE, 0.7)])


def icon_weak(A):
    """Weak Spots: 4 bone needles of uneven length closing in on one bleeding wound."""
    c, r = (64, 64), A.rnd
    wound = [(c[0] + math.cos(a) * R, c[1] + math.sin(a) * R) for a, R in
             ((-1.5, 23), (-0.9, 10), (-0.1, 21), (0.6, 11), (1.5, 25), (2.2, 10), (3.0, 20), (3.9, 11))]
    A.group([(jitter(wound, 0.4, r), BLOOD['base'], 1)], [(BLOOD['light'], [(c[0] + (x - c[0]) * 0.55, c[1] + (y - c[1]) * 0.55) for x, y in wound])])
    for a, near, far, w in ((-2.3, 13, 54, 15), (-0.75, 13, 48, 12), (0.82, 13, 56, 14), (2.4, 13, 48, 12)):
        q = lambda R, d=0: (c[0] + math.cos(a) * R - math.sin(a) * d, c[1] + math.sin(a) * R + math.cos(a) * d)
        mid = near + (far - near) * 0.55
        needle = [q(near), q(mid, w * 0.38), q(far, w * 0.5), q(far - 5, 0), q(far - 1, -w * 0.5), q(mid, -w * 0.38)]
        A.group([(jitter(needle, 0.3, r), BONE, 1)], [(GEM_BONE['base'], [q(near + 3), q(mid, w * 0.38), q(far - 1, w * 0.44), q(far - 5, 0)])])


# (name, draw, passive, evolved): added later, so they keep their own seeds and the first 18 icons stay as they were
LATER_ICONS = [('boneHarpoon', icon_harpoon, False, False), ('broodEyes', icon_brood, False, False),
               ('racingPulse', icon_pulse, True, False), ('weakSpots', icon_weak, True, False),
               ('leviathanHooks', icon_hooks, False, True), ('ravenousBrood', icon_ravenous, False, True)]


# ---------------------------------------------------------------- the 6 evolved weapon icons
# Each one is its base weapon's icon with more of the same thing (3 talons, 5 beams, 6 bones, 8 tentacles, 2 rings,
# a maw in the pool), in a gold (Ichor) frame with gold corner fangs: "evolved" by colour and by shape.
def icon_talons(A):
    """Rending Talons: the Claw Swipe claw, smaller, under 3 parallel bone slashes (the swipe's 3 talons)."""
    for R, a0, a1, w in ((60, -86, -10, 9), (76, -80, -16, 10), (92, -72, -26, 11)):
        sweep = arc((28, 106), R, math.radians(a0), math.radians(a1), 11)
        A.group([(limb(sweep, [w * math.sin(math.pi * i / 10) ** 0.8 for i in range(11)]), BONE, 1)])
    r, (_, arm_w, hand, fingers) = 24, WATCHER_CLAWS[0]
    P = lambda dx, dy: place([(dx, dy)], r, -0.5, (36, 84), c=(3.2, 1.25))[0]
    claw(A, HERO, P, r, [(2.45, 1.75), (2.8, 1.58), (3.1, 1.35)], arm_w, hand, fingers, sleeve=True)


def icon_gaze(A):
    """Thousand Gaze: the Gaze Beam eye firing 5 thinner beams in a fan."""
    e = (40, 86)
    for i in range(5):
        a = math.radians(-98 + 22 * i)
        ca, sa = math.cos(a), math.sin(a)
        L = min((e[1] - 20) / -sa, (108 - e[0]) / ca if ca > 0 else 1e9)
        line = [(e[0] + ca * t, e[1] + sa * t) for t in (10, L * 0.6, L)]
        A.group([(limb(line, [6, 9, 9]), GLOW, 1)], [(BONE, limb(line, [1.5, 3.5, 3.5]))])
    lit_eye(A, e[0], e[1], 18)


def icon_ward(A):
    """Ossuary Ward: the Bone Orbit with 6 bones."""
    icon_orbit(A, n=6, s=[0.37, 0.25], R=36, trail=0.8)


def icon_mass(A):
    """Writhing Mass: 8 of the hero's tentacles of uneven length lashing out of a dark knot with the hero's eye, each
    curling its own way, most in the highlight with the base-tone underside. Back ones in the base tone. With 4 light and
    4 dark ones evenly spaced, the light ones read as a shuriken."""
    c, r = (64, 64), A.rnd
    for i, tone in ((1, 'base'), (4, 'base'), (6, 'base'), (0, 'light'), (2, 'light'), (3, 'light'), (5, 'light'), (7, 'light')):
        a = 2 * math.pi * i / 8 + 0.2 + r.uniform(-0.15, 0.15)
        L, bend = r.choice([37, 41, 44, 46]), r.choice([-1, 1]) * r.uniform(0.3, 0.5)
        ctrl = [(c[0] + math.cos(a + bend * (t / L) ** 2) * t, c[1] + math.sin(a + bend * (t / L) ** 2) * t)
                for t in (6, 18, 30, L)]
        ctrl.append((c[0] + math.cos(a + bend * 1.5) * (L - 3), c[1] + math.sin(a + bend * 1.5) * (L - 3)))
        A.group([(jitter(tentacle(ctrl, [12, 9, 6, 4, 0], 11), 0.3, r), HERO[tone], 1)])
    A.group([(blob(c[0], c[1], 15, 15, 10, r, 0.08), VOID, 0.8)])
    lit_eye(A, c[0], c[1], 8)


def icon_tide(A):
    """Crimson Tide: the Blood Nova with 2 rings, one inside the other, and more drops flying off."""
    c = (64, 64)
    tips = blood_ring(A, c, 22, (33, 36), [40, 42, 44, 46], 27)
    blood_ring(A, c, 13, (12, 14), [17, 18, 20, 21], 6)
    blood_drops(A, c, tips[:6], 41, 0.9)


def maw(A, x, y):
    """a lamprey maw (Hunger's) flattened into the pool: a dark throat ringed by bone fangs pointing in."""
    r, f = A.rnd, 0.6
    throat = [(px, y + (py - y) * f) for px, py in blob(x, y, 21, 21, 11, r, 0.08)]
    A.group([(throat, VOID, 0.8)])
    for i in range(8):
        a = 2 * math.pi * (i + 0.3 + r.uniform(-0.12, 0.12)) / 8
        q = lambda rr, da: (x + math.cos(a + da) * rr, y + math.sin(a + da) * rr * f)
        A.group([(limb([q(24, 0), q(18, 0.1), q(13, 0.26)], [8, 5, 0]), BONE, 0.7)])


def icon_maw(A):
    """Abyssal Maw: the Vein Pools pool with a maw opening in the middle."""
    icon_pools(A, maw=maw)


EVOLVED_ICONS = [('rendingTalons', icon_talons), ('thousandGaze', icon_gaze), ('ossuaryWard', icon_ward),
                 ('writhingMass', icon_mass), ('crimsonTide', icon_tide), ('abyssalMaw', icon_maw)]


# ---------------------------------------------------------------- The Matriarch (final boss, 3.5 x the hero)
MAGENTA = dict(light='#b83a9e', base='#872a74', shadow='#561d52')   # matriarch: magenta, hue ~310 (L 92 / 67 / 45)
MOTHER_VEIN = '#e070c0'   # her veins, glowing under the skin from the eye to the tentacles (L 142)


def matriarch(k, d, T=MAGENTA, seed=89):
    """final boss, front-on: a mother-eye. A big lumpy flesh bulb with the hero's eye, enormous, in a highlight lid set
    high on it; a crooked crown of bone spines on top (the right-of-centre one a tall horn), floor tentacles splayed
    out under her ending in bone hooks that dig into the ground (the slam) and one lash tentacle raised on the left with
    a bone sickle. Glowing veins run from the lid down the bulb to the tentacles."""
    A = Art(seed, k, d); r = A.rnd
    cx, cy = 108, 84   # eye centre, high and a bit left on the bulb
    bx, by = 114, 104  # bulb centre
    def leg(c, w, T_):   # floor tentacle (tone T_) ending in a bone hook pointing down into the ground
        A.group([(jitter(tentacle(c, [w, w * 0.8, w * 0.6, w * 0.45], 9), 0.6, r), T_, 1)],
                [A.sliver([curve(c, 9)[j] for j in (2, 3, 4)], 0.5)])
        (x0, y0), (x1, y1) = c[-2], c[-1]
        s = 1 if x1 > x0 else -1
        A.group([(tentacle([(x1, y1), (x1 + s * 0.2 * w, y1 + 0.5 * w), (x1 + s * 0.05 * w, y1 + w), (x1 - s * 0.25 * w, y1 + 1.25 * w)],
                           [0.5 * w, 0.4 * w, 0.22 * w, 0], 6), BONE, 0.85)])
    # back floor tentacles (shadow), behind everything
    leg([(70, 150), (44, 160), (20, 166), (2, 162)], 20, T['shadow'])
    leg([(160, 150), (190, 158), (212, 160), (228, 154)], 19, T['shadow'])
    # crown of bone spines (behind the bulb: its outline cuts their base), crooked, different lengths
    for c, w in (([(60, 62), (44, 46), (32, 34), (24, 26)], 14), ([(82, 44), (74, 26), (70, 10), (74, -4)], 15),
                 ([(118, 38), (124, 14), (134, -10), (150, -26)], 20), ([(150, 50), (164, 32), (178, 22), (190, 20)], 14),
                 ([(170, 74), (186, 66), (198, 62), (208, 63)], 11)):
        A.group([(tentacle(c, [w, w * 0.7, w * 0.35, 0], 6), BONE, 0.9)])
    # the lash tentacle, raised on the left, ending in a bone sickle that points outward
    A.group([(jitter(tentacle([(52, 108), (30, 100), (14, 80), (10, 58)], [26, 22, 18, 14], 8), 0.5, r), T['base'], 1)],
            [A.sliver([(48, 103), (30, 95), (18, 78)], 0.5, MOTHER_VEIN)])
    A.group([(tentacle([(10, 60), (4, 44), (-8, 32), (-24, 30), (-34, 36)], [15, 13, 9, 4, 0], 8), BONE, 0.9)],
            [A.sliver([(6, 46), (-6, 36), (-20, 33)], 0.4)])
    # the bulb: base, a shadow belly and veins from the lid down and out (zigzag with a branch, like the eye's)
    bulb = jitter(blob(bx, by, 84, 70, 14, r, 0.05, rot=0.1), 0.8, r)
    veins = [A.sliver(c, 0.6, MOTHER_VEIN) for c in (
        [(64, 96), (52, 104), (54, 118), (44, 126)], [(84, 122), (74, 134), (80, 146), (70, 156)], [(54, 118), (66, 124)],
        [(150, 98), (166, 104), (168, 118), (182, 124)], [(132, 124), (142, 138), (136, 150), (146, 160)],
        [(166, 104), (180, 98)], [(110, 128), (104, 142), (112, 154)])]
    A.group([(bulb, T['base'], 1)], [(T['shadow'], crescent(bulb, (bx, by), 0.2, 2.95, 0.3))] + veins)
    # front floor tentacles (base), splayed out
    leg([(88, 150), (62, 172), (36, 186), (18, 186)], 24, T['base'])
    leg([(118, 158), (116, 182), (126, 198), (142, 202)], 26, T['base'])
    leg([(150, 150), (176, 168), (200, 178), (216, 174)], 22, T['base'])
    # the highlight lid (her "hood") and the eye, enormous
    A.group([(jitter(blob(cx, cy + 2, 54, 47, 13, r, 0.06), 0.5, r), T['light'], 1)])
    A.eye(cx, cy, 33)
    return A


# ---------------------------------------------------------------- the title logo
# Each letter in a 100-tall box (y down): (width, outer polygon, black counters). Faceted capitals of straight cuts;
# the black outline is the merged silhouette of all letters (one die-cut sticker), like the pieces' cut outline.
LOGO_GLYPHS = {
    'A': (84, [(36, 2), (45, -9), (53, 2), (84, 100), (59, 100), (53, 79), (31, 79), (25, 100), (0, 100)],
          [[(42, 30), (49, 58), (35, 58)]]),
    'B': (72, [(0, 0), (52, 0), (66, 10), (66, 38), (58, 47), (72, 58), (72, 88), (58, 100), (0, 100)],
          [[(22, 18), (44, 18), (46, 22), (46, 36), (42, 40), (22, 40)], [(22, 58), (48, 58), (50, 62), (50, 80), (46, 83), (22, 83)]]),
    'Y': (80, [(-3, -9), (25, 1), (40, 34), (55, 1), (83, -9), (52, 56), (52, 100), (40, 110), (28, 100), (28, 56)], []),
    'S': (70, [(8, 0), (77, -6), (64, 20), (26, 20), (26, 38), (62, 40), (70, 50), (70, 90), (60, 100), (-7, 106), (6, 80),
               (46, 80), (46, 62), (10, 60), (0, 50), (0, 10)], []),
    'G': (76, [(10, 0), (70, 0), (76, 8), (77, 32), (52, 24), (52, 20), (26, 20), (26, 80), (50, 80), (50, 64), (33, 55),
               (40, 46), (76, 46), (76, 92), (68, 100), (8, 100), (0, 92), (0, 8)], []),
    'Z': (70, [(-6, -7), (70, 0), (70, 18), (28, 80), (70, 80), (77, 107), (0, 100), (0, 82), (42, 20), (0, 20)], []),
    'E': (64, [(0, 0), (71, -5), (60, 20), (24, 20), (24, 39), (54, 39), (52, 58), (24, 58), (24, 80), (60, 80), (73, 105),
               (0, 100)], []),
    'R': (72, [(0, 0), (54, 0), (68, 10), (68, 42), (56, 52), (82, 107), (49, 100), (34, 56), (24, 56), (24, 100), (0, 100)],
          [[(24, 18), (42, 18), (46, 22), (46, 34), (42, 38), (24, 38)]]),
    # the A of GAZER: no crossbar, the hero's eye peeks out of the dark of its counter (the hood's void and light)
    '@': (120, [(52, 2), (60, -10), (68, 2), (120, 100), (92, 100), (60, 16), (28, 100), (0, 100)], []),
}
# face = light, bevel = base: ABYSS in the hero's teal, GAZER in the bone's shadow tones (the eye's white stays the brightest)
LOGO_FACE = dict(ABYSS=HERO, GAZER=dict(light=GEM_BONE['base'], base=GEM_BONE['shadow']))

def wobble(p, rnd, step=20, amt=1.4):
    """long edges get jittered points in between: the edge of cut paper, not a ruler."""
    out = []
    for i, a in enumerate(p):
        b = p[(i + 1) % len(p)]
        L = math.dist(a, b); n = int(L / step)
        out.append(a)
        for j in range(1, n + 1):
            t, o = j / (n + 1), rnd.uniform(-amt, amt)
            out.append((a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / L * o, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / L * o))
    return out


def logo(k, d, seed=97, words=('ABYSS', 'GAZER'), face=LOGO_FACE):
    """'ABYSS' over 'GAZER', centred; each letter tilted and lifted a little (crooked like the pieces), claw points on
    the terminals. The face is flat with a bevel of its darker tone on the bottom-right (light from the top-left)."""
    A = Art(seed, k, d); rnd = A.rnd
    parts, faces, counters, eyes = [], [], [], []
    for row, word in enumerate(words):
        glyphs = [LOGO_GLYPHS['@' if (word, i) == ('GAZER', 1) else ch] for i, ch in enumerate(word)]
        gap = 9
        x = -(sum(g[0] for g in glyphs) + gap * (len(glyphs) - 1)) / 2
        y = row * 124
        for i, (w, outer, holes) in enumerate(glyphs):
            a, dy = rnd.uniform(-0.06, 0.06), rnd.uniform(-2.5, 2.5)
            c = (w / 2, 50)
            to = lambda p, j=1.2: [(px + x, py + y + dy) for px, py in turn(jitter(p, j, rnd), c, a)]
            base = to(wobble(outer, rnd), 0.6)
            T = face[word]
            parts.append((base, T['base'], 1))
            t = 0.45 * d / k
            faces.append((T['light'], [(px - 0.8 * t, py - 0.9 * t) for px, py in outline(base, -t, rnd, var=(0.8, 1.2))]))
            counters += [(BLACK, to(h)) for h in holes]
            if w == 120:   # the eye-A: inner black edge, the void and the eye with the hero's light below
                void = to([(60, 26), (33, 97), (87, 97)])
                counters += [(BLACK, outline(void, 0.7 * d / k, rnd)), (VOID, void)]
                eyes.append(to([(60, 70)], 0)[0])
            x += w + gap
    A.group(parts, faces + counters)
    for cx, cy in eyes:
        lit_eye(A, cx, cy, 14)
    return A


# ---------------------------------------------------------------- hero passives: 6 passives drawn as extra pieces on the hero
# Each passive is a function that takes the level (1, 3 or 5) and returns its pieces as (name, parent, after, Art, extras).
# The pieces use the watcher's grid (r = 16 units, see watcher_at) and the hero's scale, so they line up with hero.svg.
# parent = the hero piece the piece moves with (None: it stays on the ground); after = the hero piece drawn just behind it
# (None: drawn at the back). Each level is a complete set: the game swaps the whole set when the level changes.
GRID = 16                                                # one grid unit: the eye's radius r, as in watcher()
grid_pt = lambda dx, dy: (50 + dx * GRID, 45 + dy * GRID)   # (dx, dy) in grid units -> design units (the watcher's grid)
HERO_OUTLINE = OUTLINE_PCT * 100 / (1 + 2 * MARGIN)      # the hero's outline: the same % of its height as the hero
DARK_BONE, SHADE_BONE = GEM_BONE['base'], GEM_BONE['shadow']
CLOAK_SHADE = HERO['shadow'] + '99'                      # translucent cloak shadow, painted over the plates and veins


def hero_scale():
    """the same loop as generate(): finds the k that gives the hero a height of 100 in the viewBox, and checks it against hero.svg."""
    k = 1.0
    for _ in range(6):
        x0, x1, y0, y1 = watcher(k, HERO_OUTLINE).bbox()
        k *= 100 / ((y1 - y0) * (1 + 2 * MARGIN))
    A = watcher(k, HERO_OUTLINE)
    return k, A.frame('hero', 100)[0]


SCALE, VIEWBOX = hero_scale()


def new_art(seed):
    return Art(seed, SCALE, HERO_OUTLINE)


def to_vb(p):   # a point in grid units -> viewBox units, rounded (pivots in passives.json)
    return [round(grid_pt(*p)[0] * SCALE, 2), round(grid_pt(*p)[1] * SCALE, 2)]


def rotate_pts(pts, ang, cx=0.0, cy=0.0):
    c, s = math.cos(ang), math.sin(ang)
    return [(cx + x * c - y * s, cy + x * s + y * c) for x, y in pts]


def clip_half_plane(poly, nx, ny, d):
    """Sutherland-Hodgman: keeps the part of the polygon where nx*x + ny*y >= d."""
    out = []
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        fa, fb = nx * a[0] + ny * a[1] - d, nx * b[0] + ny * b[1] - d
        if fa >= 0:
            out.append(a)
        if fa * fb < 0:
            t = fa / (fa - fb)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def clip_convex(poly, clip, margin=0.0):
    """the polygon clipped by the convex polygon `clip` (pulled in by margin): nothing comes out of it."""
    sign = 1 if area(clip) > 0 else -1
    for i in range(len(clip)):
        (x1, y1), (x2, y2) = clip[i], clip[(i + 1) % len(clip)]
        d = math.hypot(x2 - x1, y2 - y1) or 1
        nx, ny = -sign * (y2 - y1) / d, sign * (x2 - x1) / d
        poly = clip_half_plane(poly, nx, ny, nx * x1 + ny * y1 + margin)
        if len(poly) < 3:
            return []
    return poly


def stroke(pts, ws, n=9):   # a faceted curve that thins out; widths in grid units
    return tentacle([grid_pt(*q) for q in pts], [w * GRID for w in ws], n)


# 1. Thick Hide: plates of bone on the shoulders, out from under the edge of the hood
def scale_plate(A, cx, cy, w, h, tilt):
    """one overlapping plate: a lumpy bone plate, a darker belly and one black sliver (no stripes)."""
    base = [(-w, -0.3 * h), (w, -0.3 * h), (w * 0.97, 0.3 * h), (w * 0.7, 0.78 * h), (0, h), (-w * 0.7, 0.78 * h), (-w * 0.97, 0.3 * h)]
    tr = lambda pts: [(cx + x, cy + y) for x, y in rotate_pts(pts, tilt)]
    body = jitter([grid_pt(*q) for q in tr(base)], 0.3, A.rnd)
    belly = clip_half_plane(base, 0, 1, 0.4 * h)   # the lower part, darker
    sliver = A.sliver([grid_pt(*q) for q in tr([(-0.25 * w, 0.0), (-0.05 * w, 0.3 * h), (0.15 * w, 0.62 * h)])], 0.5)
    A.group([(body, DARK_BONE, 1.0)], [(SHADE_BONE, [grid_pt(*q) for q in tr(belly)]), sliver])


def thick_hide(level):
    """Armour plates on top of the shoulders, in front of the hood and against its side. The blades go down out of the
    shoulder and overlap (the upper one covers the lower one). Tall: each one is much taller than wide."""
    A = new_art(201)
    # (x, y, scale): the tallest one is the first on each side
    left = {1: [(-2.4, 1.15, 1.0)], 3: [(-2.35, 1.05, 1.0), (-2.6, 1.7, 0.9)],
            5: [(-2.3, 0.95, 1.0), (-2.55, 1.55, 0.92), (-2.7, 2.1, 0.84)]}[level]
    right = {1: [], 3: [(2.3, 1.05, 0.95)], 5: [(2.3, 0.95, 1.0), (2.5, 1.55, 0.9)]}[level]
    plates = [(x, y, 0.5 * f, 0.8 * f, 0.34) for x, y, f in left] + [(x, y, 0.5 * f, 0.8 * f, -0.34) for x, y, f in right]
    for cx, cy, w, h, tilt in sorted(plates, key=lambda p: -p[1]):   # bottom to top: the upper plate covers the lower one
        scale_plate(A, cx, cy, w, h, tilt)
    return [('plates', 'cloak', 'head', A, {})]


# 2. Quick Tendrils: extra tips, one piece per tip; each tip takes its own step, behind the nearest foot
TIPS = {   # name: (control points, width, nearest foot, side, delay of the step as a fraction of the cycle)
    'tip_l_out': ([(-2.4, 3.0), (-2.65, 3.5), (-2.95, 3.85), (-3.2, 3.95)], 0.46, 'foot_l', -1, 0.12),
    'tip_l_mid': ([(-0.55, 3.1), (-0.5, 3.75), (-0.65, 4.1), (-0.95, 4.25)], 0.4, 'foot_l', -1, 0.07),
    'tip_l_long': ([(-1.8, 3.05), (-2.0, 3.7), (-2.4, 4.1), (-2.95, 4.25)], 0.4, 'foot_l', -1, 0.18),
    'tip_mid_long': ([(0.2, 3.1), (0.05, 3.75), (-0.3, 4.15), (-0.7, 4.3)], 0.42, 'foot_mid', 0, 0.14),
    'tip_mid_r': ([(1.0, 3.1), (1.15, 3.75), (1.4, 4.1), (1.8, 4.2)], 0.4, 'foot_r', 1, 0.09),
    'tip_r_out': ([(2.4, 3.0), (2.7, 3.5), (3.1, 3.85), (3.55, 3.9)], 0.44, 'foot_r', 1, 0.16),
}


def quick_tendrils(level):
    used = {1: ['tip_l_out', 'tip_r_out'], 3: ['tip_l_out', 'tip_l_mid', 'tip_mid_r', 'tip_r_out'],
            5: ['tip_l_out', 'tip_l_mid', 'tip_l_long', 'tip_mid_long', 'tip_mid_r', 'tip_r_out']}[level]
    pieces = []
    for i, name in enumerate(used):
        ctrl, width, foot, side, delay = TIPS[name]
        A = new_art(210 + i)
        ws = [width * GRID * 1.1, width * GRID * 0.9, width * GRID * 0.65, width * GRID * 0.45]
        A.group([(jitter(tentacle([grid_pt(*q) for q in ctrl], ws, 8), 0.2, A.rnd), HERO['base'], 1)])
        pieces.append((name, foot, foot, A, dict(pivot=to_vb(ctrl[0]), side=side, delay=delay)))
    return pieces


# 3. Abyssal Pull: a cyan rune on the cloak and a swirl lying on the floor around the feet
def rune(A, cx, cy, s, level):
    """a rune of 3 strokes (a Y) in cyan; the bigger levels add an open ring and light streaks."""
    tr = lambda pts, ws: limb([grid_pt(cx + x * s, cy + y * s) for x, y in pts], [w * s * GRID for w in ws])
    if level >= 3:
        ring = [(math.cos(a) * 0.95, math.sin(a) * 0.95) for a in (0.7 + i * 0.36 for i in range(14))]
        A.group([(tr(ring, [0.07, 0.17, 0.24, 0.28, 0.28, 0.28, 0.28, 0.28, 0.28, 0.28, 0.24, 0.17, 0.07, 0.0]), GLOW, 0.5)])
    A.group([(tr([(-0.55, -0.55), (-0.2, -0.15), (0, 0.0)], [0.0, 0.3, 0.4]), GLOW, 0.5),
             (tr([(0.55, -0.55), (0.2, -0.15), (0, 0.0)], [0.0, 0.3, 0.4]), GLOW, 0.5),
             (tr([(0, 0.0), (0, 0.4), (0, 0.8)], [0.4, 0.32, 0.0]), GLOW, 0.5)])
    if level >= 5:
        for a in (2.2, 3.9, 5.5):
            A.group([(tr([(math.cos(a) * 1.25, math.sin(a) * 1.25), (math.cos(a) * 1.65, math.sin(a) * 1.65)], [0.2, 0.0]), GLOW, 0.5)])


SWIRL_CENTER, SWIRL_RX, SWIRL_RY = (0.25, 3.95), 3.2, 0.62   # the flat ellipse around the feet (grid units)
# swirl arms: (radius factor, start angle, end angle, width, colour). sin > 0 = the front side
SWIRL_ARMS = {1: [(1.0, 0.3, 3.5, 0.2, GLOW), (1.0, 3.5, 6.6, 0.2, DIM_GLOW)],
              3: [(1.0, 0.3, 3.5, 0.22, GLOW), (1.0, 3.5, 6.6, 0.22, DIM_GLOW), (0.72, 1.7, 5.0, 0.18, DIM_GLOW)],
              5: [(1.0, 0.3, 3.7, 0.26, GLOW), (1.0, 3.5, 6.9, 0.26, GLOW), (0.74, 1.7, 5.0, 0.2, DIM_GLOW),
                  (0.74, 4.8, 8.1, 0.2, DIM_GLOW), (1.12, 2.4, 4.9, 0.16, DIM_GLOW)]}


def swirl(level):
    back, front = new_art(221), new_art(222)
    for f, a0, a1, w, color in SWIRL_ARMS[level]:
        n = 22
        samples = []
        for i in range(n):
            t = i / (n - 1)
            a = a0 + (a1 - a0) * t
            rr = f * (1 - 0.14 * t)
            samples.append(((SWIRL_CENTER[0] + math.cos(a) * SWIRL_RX * rr, SWIRL_CENTER[1] + math.sin(a) * SWIRL_RY * rr),
                            w * math.sin(math.pi * (0.04 + 0.92 * t)) ** 0.7, math.sin(a) >= 0))
        i = 0
        while i < n:   # cut the arm where it goes from the front to behind the ellipse
            j = i
            while j + 1 < n and samples[j + 1][2] == samples[i][2]:
                j += 1
            run = samples[max(i - 1, 0):min(j + 2, n)]
            if len(run) >= 3:
                A = front if samples[i][2] else back
                A.group([(limb([grid_pt(*p) for p, _, _ in run], [ww * GRID for _, ww, _ in run]), color, 0.0)])
            i = j + 1
    return back, front


def abyssal_pull(level):
    A = new_art(220)
    rune(A, 0.95, 2.85, {1: 0.4, 3: 0.42, 5: 0.46}[level], level)
    back, front = swirl(level)
    return [('rune', 'cloak', 'cloak', A, {}), ('swirl_back', None, None, back, {}),
            ('swirl_front', None, 'foot_r', front, {})]


# 4. Sharp Bone: the claw becomes a bone blade that comes out of the arm. It replaces the claw piece and follows the arm
# in the swing. Level 1: the 3 longest sickle fingers with a simple bone web at the base; level 3: the fingers fused into one
# curved wide blade, tips still on the edge; level 5: a long mantis blade, serrated edge, sharp tip. Flat bone, one black
# sliver, and a dark bone strip along the edge so the hero's eye keeps the lightest point. The piece has its own viewBox
# (the blade goes past the hero's to the right): see "viewBox" in parts/hero.json.
BLADE_HAND = (3.2, 1.25)
DARK_EDGE = 0.8   # how far the dark strip on the edge reaches to the back (fraction of the back's width): less light bone
BLADE_FINGERS = [([(3.3, 1.1), (3.95, 0.88), (4.5, 1.15), (4.75, 1.75), (4.55, 2.35)], 0.62),
                 ([(3.45, 1.4), (3.9, 1.65), (4.1, 2.1), (3.95, 2.5)], 0.42),
                 ([(3.15, 1.5), (3.25, 1.9), (3.1, 2.25)], 0.32)]


def convex_hull(pts):
    pts = sorted(set(pts))

    def half(seq):
        h = []
        for p in seq:
            while len(h) >= 2 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]
    return half(pts) + half(pts[::-1])


def fused_fingers(A, fingers, scale, until):
    """the 3 longest fingers in one group (no black gap between them) and a bone web at the base: the convex hull of the
    first `until` (fraction) of each finger, so the fingers start to fuse."""
    s = lambda q: (BLADE_HAND[0] + (q[0] - BLADE_HAND[0]) * scale, BLADE_HAND[1] + (q[1] - BLADE_HAND[1]) * scale)
    parts, base = [(blob(*grid_pt(*BLADE_HAND), 0.32 * GRID, 0.28 * GRID, 8, A.rnd, 0.08), BONE, 0.9)], []
    for c, w in fingers:
        pts = [grid_pt(*s(q)) for q in c]
        parts.append((tentacle(pts, [w * GRID, 0.85 * w * GRID, 0.55 * w * GRID, 0.25 * w * GRID, 0], 11), BONE, 0.9))
        line = curve(pts, 20)
        base += line[:int(20 * until)]
    web = convex_hull(base)
    parts.append((web, BONE, 0.9))
    ymin, ymax = min(y for _, y in web), max(y for _, y in web)
    lower = clip_half_plane(web, 0, 1, ymin + 0.5 * (ymax - ymin))   # the lower half of the web, darker bone
    return parts, [(DARK_BONE, lower), A.sliver([grid_pt(*s(q)) for q in fingers[0][0][1:4]], 0.4)]


def blade(A, ctrl, back, edge, teeth=(), n=16, guard=()):
    """one big blade: a central line (ctrl, in grid units), the width of the back (outer side of the curve) and of the edge
    (inner side, with the teeth). teeth: (t0, t1, height in grid units): the edge rises in a ramp to the tooth (at t1) and
    drops at once (the tooth leans towards the tip). Few vertices (n points, 2 more per tooth): the outline comes out
    faceted like the rest of the hero. Returns the parts and the details of a group."""
    M = 240
    axis = curve([grid_pt(*q) for q in ctrl], M)
    wb, we = widths([w * GRID for w in back], M), widths([w * GRID for w in edge], M)

    def at(t, side, extra=0.0, frac=1.0):   # point of the blade at t (0..1): side -1 = back, +1 = edge
        i = min(max(int(round(t * (M - 1))), 0), M - 1)
        a, b = axis[max(i - 1, 0)], axis[min(i + 1, M - 1)]
        d = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        nx, ny = -(b[1] - a[1]) / d, (b[0] - a[0]) / d
        w = (wb[i] if side < 0 else we[i] + extra) * frac
        return (axis[i][0] + side * nx * w, axis[i][1] + side * ny * w)

    ts = [i / (n - 1) for i in range(n)]
    top = [at(t, -1) for t in ts]
    bottom = []
    for t in ts:
        inside = next((d for d in teeth if d[0] < t < d[1]), None)
        if inside is None:
            bottom.append((t, at(t, 1)))
    for t0, t1, h in teeth:
        bottom.append((t0, at(t0, 1)))
        bottom.append((t1 - 0.001, at(t1, 1, h * GRID)))
        bottom.append((t1, at(t1, 1)))
    bottom = [p for _, p in sorted(bottom, key=lambda q: q[0])]
    body = top + bottom[::-1]
    fine = [at(t / 40, 1) for t in range(4, 39)]   # the darker bone strip: from the edge to a bit past the central line
    middle = [at(t / 40, -1, 0, DARK_EDGE) for t in range(4, 39)]
    shadow = fine + middle[::-1]
    flake = A.sliver([((at(t / 40, -1)[0] * 0.7 + at(t / 40, 1)[0] * 0.3), (at(t / 40, -1)[1] * 0.7 + at(t / 40, 1)[1] * 0.3))
                      for t in range(4, 33, 4)], 0.5)
    parts = [(body, BONE, 0.9), (blob(*grid_pt(*BLADE_HAND), 0.34 * GRID, 0.3 * GRID, 8, A.rnd, 0.08), BONE, 0.9)]
    for g in guard:
        parts.append(([grid_pt(*q) for q in g], BONE, 0.9))
    return parts, [(DARK_BONE, shadow), flake]


def sharp_bone(level):
    A = new_art(501)
    if level == 1:
        parts, details = fused_fingers(A, BLADE_FINGERS, 1.28, 0.42)
    elif level == 3:
        parts, details = blade(A, [(3.1, 1.35), (4.0, 0.92), (4.9, 1.2), (5.45, 2.0), (5.35, 3.0)],
                               [0.4, 0.62, 0.6, 0.45, 0.2, 0], [0.5, 0.8, 0.9, 0.8, 0.45, 0],
                               teeth=[(0.3, 0.52, 0.42), (0.55, 0.78, 0.5)])
    else:
        parts, details = blade(A, [(3.0, 1.4), (4.1, 0.85), (5.3, 1.1), (6.2, 1.95), (6.45, 2.95), (6.1, 3.85)],
                               [0.4, 0.66, 0.66, 0.5, 0.28, 0], [0.5, 0.85, 0.95, 0.85, 0.55, 0],
                               teeth=[(0.3, 0.42, 0.3), (0.44, 0.56, 0.34), (0.58, 0.7, 0.36), (0.72, 0.86, 0.38)])
    A.group(parts, details)
    return [('blade', 'claw', 'arm', A, dict(replaces='claw', own_viewbox=True))]


# 5. Many Eyes: a few big eyes opening in the cloak (black outline, the dark void inside, like the big eye peeking out of the
# hood's void). Each eye is the hero's own Art.eye (ring, white, veins and the red vertical slit), lit from below only, and
# the lids are cloak-coloured, thick and outlined: the upper one heavy and tilted (half-closed, suspicious), the lower one
# light. Everything is cut to the opening, so nothing sticks out of it. Level 1: 1 eye, 3: 2, 5: 3.
# (x, y of the centre, width, height of the opening in r, angle in degrees, tilt of the upper lid: + = lower on the right)
# Each level is a complete set. The eyes are never at the same height or the same size (they must not read as glasses):
# the biggest is low on the left, the middle one higher on the right, the small one low at the right end.
BIG_EYE = (-1.45, 2.68, 2.1, 1.3, -8, 0.2)
EYES = {1: [BIG_EYE],
        3: [BIG_EYE, (1.5, 2.28, 1.1, 0.8, 18, -0.2)],
        5: [BIG_EYE, (0.95, 2.25, 1.25, 0.9, 14, -0.2), (2.3, 3.0, 0.85, 0.6, -14, -0.15)]}


def eye_in_cloak(A, cx, cy, w, h, degrees, lid_tilt):
    g = math.radians(degrees)
    local_pt = lambda p: (cx + p[0] * math.cos(g) - p[1] * math.sin(g), cy + p[0] * math.sin(g) + p[1] * math.cos(g))
    n = 8
    shape = [(-w / 2 + w * i / n, -h / 2 * math.sin(math.pi * i / n) ** 0.8) for i in range(n + 1)] + \
            [(-w / 2 + w * i / n, h / 2 * 0.9 * math.sin(math.pi * i / n) ** 0.8) for i in range(n - 1, 0, -1)]
    opening = [grid_pt(*local_pt(q)) for q in shape]
    A.group([(jitter(opening, 0.15, A.rnd), VOID, 1.0)])
    i0 = len(A.layers)
    ecx, ecy = grid_pt(*local_pt((0, 0.03 * h)))
    rb = 0.4 * h * GRID   # the white: the black ring and the white nearly fill the opening's height, the void shows at the sides
    A.eye(ecx, ecy, rb)
    ring = A.layers[i0][1]
    A.layers[i0:i0] = eye_light(ring, (ecx * SCALE, ecy * SCALE), rb / 0.9 * SCALE)
    xs = [-0.62 * w + 1.24 * w * i / 8 for i in range(9)]
    top_lid = [(x, -0.38 * h + lid_tilt * 0.6 * h * (x / (w / 2)) + 0.2 * h * (1 - (2 * x / w) ** 2)) for x in xs]
    bottom_lid = [(x, 0.46 * h - 0.14 * h * (1 - (2 * x / w) ** 2)) for x in xs]
    upper = [(xs[0], -h), (xs[-1], -h)] + top_lid[::-1]
    lower = bottom_lid + [(xs[-1], h), (xs[0], h)]
    place = lambda pts: [grid_pt(*local_pt(q)) for q in pts]
    A.layers.append((HERO['base'], A._e(place(upper))))
    A.layers.append((HERO['base'], A._e(place(lower))))
    for edge in (top_lid, bottom_lid):
        color, p = A.sliver(place(edge), 1.0)
        A.layers.append((color, A._e(p)))
    clip = [(x * SCALE, y * SCALE) for x, y in opening]
    A.layers[i0:] = [(c, q) for c, p in A.layers[i0:] for q in [clip_convex(p, clip, 0.25)] if len(q) >= 3]


def many_eyes(level):
    A = new_art(260)
    for eye in EYES[level]:
        eye_in_cloak(A, *eye)
    return [('eyes', 'cloak', 'head', A, {})]


# 6. Hunger: coral veins that start under the hood's edge and go down the folds
VEINS = [   # (points from top to bottom, width at the top, short branch): they come out from under the collar and go down in an S
    ([(-0.2, 2.15), (-0.3, 2.5), (-0.45, 2.8), (-0.35, 3.1), (-0.45, 3.45)], 0.15, [(-0.4, 2.72), (-0.7, 2.82), (-0.85, 2.7)]),
    ([(0.9, 2.15), (1.05, 2.5), (0.95, 2.8), (1.1, 3.1), (1.05, 3.4)], 0.15, None),
    ([(-1.3, 2.1), (-1.45, 2.5), (-1.65, 2.8), (-1.75, 3.1), (-1.85, 3.4)], 0.15, [(-1.5, 2.55), (-1.2, 2.62), (-1.05, 2.5)]),
    ([(1.9, 2.3), (2.05, 2.6), (2.2, 2.9), (2.2, 3.15), (2.3, 3.4)], 0.15, None),
    ([(0.45, 2.2), (0.6, 2.55), (0.55, 2.85), (0.72, 3.05), (0.8, 3.25)], 0.12, None),
    ([(-2.0, 2.2), (-2.15, 2.5), (-2.3, 2.7), (-2.35, 2.85), (-2.4, 2.95)], 0.12, None),
]


def hunger(level):
    A = new_art(250)
    used = {1: [VEINS[0], VEINS[1]], 3: VEINS[:4], 5: VEINS[:6]}[level]
    for pts, w, branch in used:
        w *= {1: 1.0, 3: 1.15, 5: 1.3}[level]
        A.layers.append((MEAT['base'], A._e(stroke(pts, [w * 0.7, w, w * 0.85, w * 0.5, 0.0], 14))))
        if branch and level >= 3:
            A.layers.append((MEAT['base'], A._e(stroke(branch, [w * 0.55, w * 0.3, 0.0], 8))))
    # under the cloak's shade and folds: the same pieces as watcher(), translucent, over the veins
    folds = [limb([grid_pt(*q) for q in c], [x * GRID for x in ws]) for c, ws in WATCHER_FOLDS]
    shade = [grid_pt(*q) for q in CLOAK_SHADOW[:4] + [(2.3, 3.55)] + CLOAK_SHADOW[5:]]
    A.layers += [(CLOAK_SHADE, A._e(shade))] + [(CLOAK_SHADE, A._e(f)) for f in folds]
    return [('veins', 'cloak', 'cloak', A, {})]


# 7. Racing Pulse: thin swollen veins that climb the hood round the dark, forking, with the beat in them as knots
PULSE = [   # (points from the root up, width at the root); no outline, like Hunger's veins on the cloak
    [(-2.05, 1.35), (-2.0, 0.6), (-1.85, -0.1), (-1.6, -0.8), (-1.15, -1.4), (-0.6, -1.75)],
    [(-1.98, 0.5), (-1.62, 0.2), (-1.5, -0.25)],
    [(2.0, 1.3), (1.95, 0.55), (1.8, -0.15), (1.5, -0.8), (1.05, -1.25)],
    [(-1.6, -0.8), (-1.3, -0.95), (-1.0, -0.95)],
    [(1.95, 0.55), (1.62, 0.3), (1.5, -0.1)],
    [(-1.15, -1.4), (-0.85, -1.35), (-0.5, -1.3)]]
KNOTS = [(-1.98, 0.45), (1.92, 0.4), (-1.5, -0.95)]


def racing_pulse(level):
    A = new_art(270)
    fat = {1: 0.2, 3: 0.23, 5: 0.27}[level]
    for i, pts in enumerate(PULSE[:{1: 2, 3: 4, 5: 6}[level]]):
        w = fat * (1 if len(pts) > 3 else 0.7)
        A.layers.append((MEAT['base'], A._e(jitter(stroke(pts, [w * (1 - 0.9 * j / (len(pts) - 1)) for j in range(len(pts))], 14), 0.12, A.rnd))))
    for x, y in KNOTS[:{1: 1, 3: 2, 5: 3}[level]]:
        A.layers.append((MEAT['light'], A._e(blob(*grid_pt(x, y), fat * GRID * 0.95, fat * GRID * 1.35, 7, A.rnd, 0.12))))
    return [('pulse', 'head', 'head', A, {})]


# 8. Weak Spots: long barbed bone spears crossed on his back, of uneven length (5 short ones in a fan read as a hand)
SPEARS = [((0.2, 2.2), 222, 5.3, 0.3), ((-0.3, 2.4), 318, 4.9, 0.28), ((0.3, 2.4), 203, 4.6, 0.27)]   # (foot, angle, length, width)


def weak_spots(level):
    A = new_art(280)
    for (x, y), degrees, length, w in SPEARS[:{1: 1, 3: 2, 5: 3}[level]][::-1]:
        a = math.radians(degrees)
        def at(t, side=0.0):
            u, v = length + t * w, side * w   # t: from the point back, in widths
            return grid_pt(x + math.cos(a) * u - math.sin(a) * v, y + math.sin(a) * u + math.cos(a) * v)
        body = [at(0), at(-2.2, 0.75), at(-3.9, 1.35), at(-3.1, 0.35), at(-10, 0.4), at(-10, -0.4), at(-3.4, -0.35), at(-4.6, -1.2), at(-2.4, -0.75)]
        A.group([(jitter(body, 0.15, A.rnd), BONE, 0.9)], [(DARK_BONE, [at(-0.5), at(-2.3, 0.65), at(-3.6, 1.15), at(-3.2, 0.3), at(-10, 0.35), at(-10, 0.02)])])
    return [('spears', 'cloak', None, A, dict(own_viewbox=True))]


PASSIVES = [('thickHide', thick_hide), ('quickTendrils', quick_tendrils), ('abyssalPull', abyssal_pull),
            ('sharpBone', sharp_bone), ('manyEyes', many_eyes), ('hunger', hunger),
            ('racingPulse', racing_pulse), ('weakSpots', weak_spots)]
HERO_PASSIVES_NOTE = ('pivot and foot are in the viewBox coordinates of the path data; every piece uses the full sprite viewBox; '
                      'order is the drawing order; file is relative to parts/. passives: each passive has levels 1, 3 and 5, and each '
                      'level is a complete set that replaces the previous one (it does not add to it). The game uses set 1 for levels '
                      '1-2, set 3 for levels 3-4 and set 5 for level 5. Each item: id = the passive; level; file (relative to parts/); '
                      'parent = the hero piece it moves with (null = it stays on the ground, only the body moves it); after = the hero '
                      'piece drawn just behind it (null = drawn at the back, before all the others); pivot, side and delay (optional) = '
                      'a tentacle tip that takes its own step: pivot = where it is anchored, side = the foot it follows (-1 left, 0 middle, '
                      '1 right), delay = how far it lags behind that foot, as a fraction of the step cycle; replaces (optional) = the hero '
                      'piece it takes the place of (same order and pose); viewBox (optional) = its own viewBox, when the piece goes past '
                      "the hero's.")


def box(A):   # the bounding box of all the layers of a piece: x0, y0, x1, y1
    xs = [x for _, p in A.layers for x, _ in p]
    ys = [y for _, p in A.layers for _, y in p]
    return min(xs), min(ys), max(xs), max(ys)


def passive_parts():
    """Writes parts/hero/passives/<id>-<level>-<name>.svg for the 6 passives at levels 1, 3 and 5, and the list "passives"
    (and the note) into parts/hero.json. Run after puppet_parts('hero'), which writes hero.json and hero.svg."""
    assert round(VIEWBOX[2], 1) == 110.2 and round(VIEWBOX[0], 2) == -5.85, 'the hero viewBox changed'
    hero_svg = (OUT / 'hero.svg').read_text(encoding='utf-8')
    assert f'viewBox="{VIEWBOX[0]:.1f} {VIEWBOX[1]:.1f} {VIEWBOX[2]:.1f} {VIEWBOX[3]:.1f}"' in hero_svg, 'hero.svg has another viewBox'
    folder = OUT / 'parts' / 'hero' / 'passives'
    folder.mkdir(parents=True, exist_ok=True)
    items, warnings = [], []
    for passive_id, fn in PASSIVES:
        for level in (1, 3, 5):
            for name, parent, after, A, extra in fn(level):
                file_name = f'{passive_id}-{level}-{name}.svg'
                b = box(A)
                vb = VIEWBOX
                if extra.pop('own_viewbox', False):   # the piece goes past the hero's viewBox: a bigger one, written in the json
                    vb = [min(VIEWBOX[0], b[0] - 3), min(VIEWBOX[1], b[1] - 3)]
                    vb += [max(VIEWBOX[0] + VIEWBOX[2], b[2] + 3) - vb[0], max(VIEWBOX[1] + VIEWBOX[3], b[3] + 3) - vb[1]]
                    extra['viewBox'] = [round(v, 2) for v in vb]
                    print(f'{file_name}: own viewBox {vb[2]:.1f} x {vb[3]:.1f} (hero {VIEWBOX[2]:.1f} x {VIEWBOX[3]:.1f})')
                (folder / file_name).write_text(Art.markup(vb, A.layers), encoding='utf-8', newline='\n')
                px0, py0, px1, py1 = vb[0], vb[1], vb[0] + vb[2], vb[1] + vb[3]
                out = [where for where, v, lim, s in (('left', b[0], px0, -1), ('top', b[1], py0, -1),
                                                      ('right', b[2], px1, 1), ('bottom', b[3], py1, 1)) if (v - lim) * s > 0]
                room = min(b[0] - px0, b[1] - py0, px1 - b[2], py1 - b[3])
                if out:
                    warnings.append(f'{file_name}: goes past the viewBox on the {", ".join(out)}')
                item = dict(id=passive_id, level=level, file=f'hero/passives/{file_name}', parent=parent, after=after)
                item.update({key: extra[key] for key in ('pivot', 'side', 'delay', 'replaces', 'viewBox') if key in extra})
                items.append(item)
                print(f'{file_name}: parent {parent}, after {after}, {len(A.layers)} layers, room to the viewBox {room:.1f}')
    path = OUT / 'parts' / 'hero.json'
    info = json.loads(path.read_text(encoding='utf-8'))
    info['note'] = HERO_PASSIVES_NOTE
    info['passives'] = items
    path.write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    print('AVISOS:' if warnings else 'all the passive pieces fit the viewBox of the hero', *warnings, sep='\n  ')
    print(f'parts/hero: {len(items)} passive pieces, {len(PASSIVES)} passives x 3 levels')


# ---------------------------------------------------------------- hero accessories: a bone crown and a pair of horns
# Worn pieces, always on (no levels). They use the watcher's grid and the hero's scale, like the passives: the crown is
# drawn over the hood, the horns behind it. The shapes are the hero's bone (BONE, DARK_BONE) and the same outline.
def grid_pts(lst):
    return [grid_pt(*q) for q in lst]


def horn(A, ctrl, widths, rings=()):
    """a bone horn or fang: bone, a darker belly (the inner half of the body) and a few short ring slivers."""
    body = tentacle(grid_pts(ctrl), [w * GRID for w in widths], 9)
    core = tentacle(grid_pts(ctrl), [w * GRID * 0.45 for w in widths], 9)
    lines = [A.sliver(grid_pts(r), 0.6) for r in rings]
    A.group([(jitter(body, 0.25, A.rnd), BONE, 1.0)], [(DARK_BONE, [(x, y + 0.1 * GRID) for x, y in core])] + lines)


def band(A, ctrl, widths):
    """the strip of the crown that wraps around the hood."""
    body = tentacle(grid_pts(ctrl), [w * GRID for w in widths], 11)
    A.group([(jitter(body, 0.2, A.rnd), DARK_BONE, 1.0)])


def bone_crown():
    """a crown of 4 bone teeth (a jaw turned upside down) on a bone band over the hood."""
    A = new_art(302)
    for x, y, alt, inc in [(-1.15, -1.85, 1.35, -0.4), (-0.3, -2.1, 1.25, -0.1), (0.6, -2.1, 1.75, 0.15), (1.45, -1.75, 1.3, 0.45)]:
        A.group([(jitter(grid_pts([(x - 0.42, y), (x + inc, y - alt), (x + 0.42, y)]), 0.2, A.rnd), BONE, 1.0)])
    band(A, [(-1.85, -0.95), (-1.5, -1.8), (-0.4, -2.12), (0.8, -2.1), (1.75, -1.7), (2.0, -0.85)], [0.2, 0.36, 0.4, 0.4, 0.36, 0.2])
    return A


def horns():
    """a pair of bone horns curving up and out from behind the hood, the right one higher."""
    A = new_art(312)
    horn(A, [(1.1, -1.5), (2.45, -2.1), (2.85, -3.15), (2.35, -4.0)], [0.9, 0.68, 0.42, 0],
         [[(2.05, -2.35), (2.55, -1.75)], [(2.5, -3.0), (3.05, -2.85)]])
    horn(A, [(-1.3, -1.25), (-2.5, -1.65), (-3.05, -2.5), (-2.8, -3.15)], [0.82, 0.6, 0.38, 0],
         [[(-2.2, -1.9), (-2.55, -1.25)]])
    return A


ACCESSORIES = [('boneCrown', 'bone-crown.svg', 'head', 'head', bone_crown), ('horns', 'horns.svg', 'head', 'cloak', horns)]
ACCESSORIES_NOTE = ('accessories: worn pieces that are always on (no levels), each one with id, file, parent, after and '
                    'viewBox (optional, as for the passives).')


def accessory_parts():
    """Writes parts/hero/accessories/<file>.svg for the bone crown and the horns, and the list "accessories" (and the note)
    into parts/hero.json. Run after passive_parts(), which writes the note that this one extends."""
    folder = OUT / 'parts' / 'hero' / 'accessories'
    folder.mkdir(parents=True, exist_ok=True)
    items = []
    for accessory_id, file_name, parent, after, draw in ACCESSORIES:
        A = draw()
        b = box(A)
        vb, own = VIEWBOX, b[0] < VIEWBOX[0] or b[1] < VIEWBOX[1] or b[2] > VIEWBOX[0] + VIEWBOX[2] or b[3] > VIEWBOX[1] + VIEWBOX[3]
        if own:   # the piece goes past the hero's viewBox: a bigger one, written in the json (as the passives do)
            vb = [min(VIEWBOX[0], b[0] - 3), min(VIEWBOX[1], b[1] - 3)]
            vb += [max(VIEWBOX[0] + VIEWBOX[2], b[2] + 3) - vb[0], max(VIEWBOX[1] + VIEWBOX[3], b[3] + 3) - vb[1]]
        (folder / file_name).write_text(Art.markup(vb, A.layers), encoding='utf-8', newline='\n')
        item = dict(id=accessory_id, file=f'hero/accessories/{file_name}', parent=parent, after=after)
        if own:
            item['viewBox'] = [round(v, 2) for v in vb]
        items.append(item)
        print(f'{file_name}: parent {parent}, after {after}, {len(A.layers)} layers, viewBox {vb[2]:.1f} x {vb[3]:.1f}'
              f'{" (own)" if own else ""}')
    path = OUT / 'parts' / 'hero.json'
    info = json.loads(path.read_text(encoding='utf-8'))
    info['note'] = HERO_PASSIVES_NOTE + ' ' + ACCESSORIES_NOTE
    info['accessories'] = items
    path.write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    print(f'parts/hero: {len(items)} accessories')


# ---------------------------------------------------------------- puppet parts of the enemies
# Each enemy is cut into pieces that turn on their own pivots. A piece is a slice of the sprite's layers, written with the
# sprite's full viewBox, so the pieces put back in order rebuild assets/enemy-<type>.svg byte for byte.
# A piece = (id, first mark, last mark, pivot, parent, extras); a mark is one group() or eye() call, in drawing order.
# Extras: side (-1 left, 1 right, 0 centre), step (the fraction of the cycle in which the leg lifts) or the crawler's
# tripod (0 or 1), and foot (where the leg touches the ground). Pivots and feet are in design units.
CRAWLER_LEGS = [('leg_l_low', -1, 0, (46, 52), (19, 72)), ('leg_l_mid', -1, 1, (40, 42), (5, 59)),
                ('leg_l_high', -1, 0, (42, 33), (5, 33)), ('leg_r_low', 1, 1, (73, 52), (104, 74)),
                ('leg_r_mid', 1, 0, (80, 41), (118, 58)), ('leg_r_high', 1, 1, (78, 31), (117, 29))]   # (id, side, tripod, hip, foot)
SIDE_STEP = ('side', 'step', 'foot')
watcher_at = lambda dx, dy: (50 + dx * 16, 45 + dy * 16)   # the watcher's grid: 16 units a step from (50, 45)
PUPPETS = {
    'crawler': dict(draw=crawler, target=55, root='shell', marks=21, keys=('side', 'tripod', 'foot'), pieces=[
        ('spikes', 0, 3, (60, 24), 'shell', {}),
        *[(name, 4 + 2 * i, 5 + 2 * i, hip, 'shell', dict(side=side, tripod=tripod, foot=foot))
          for i, (name, side, tripod, hip, foot) in enumerate(CRAWLER_LEGS)],
        ('shell', 16, 16, (61, 45), None, {}),
        ('head', 17, 20, (60, 46), 'shell', {}),
    ]),
    'flyer': dict(draw=flyer, target=60, root='torso', marks=15, keys=SIDE_STEP, pieces=[
        ('tail', 0, 1, (75, 60), 'torso', {}),                       # tail and stinger, behind everything
        ('wing_l', 2, 4, (68, 34), 'torso', dict(side=-1)),          # membrane, arm bone and wrist claw
        ('wing_r', 5, 7, (82, 34), 'torso', dict(side=1)),
        ('torso', 8, 14, (76, 40), None, {}),                        # body, mandibles, antennae, skull and eye
    ]),
    'brute': dict(draw=brute, target=180, root='trunk', marks=16, keys=SIDE_STEP, pieces=[
        # legs without a parent: they stay planted while the trunk sinks (their top is 8+ units below the trunk)
        ('leg_mid', 0, 0, (60, 84), None, dict(side=0, step=0.5, foot=(52, 117))),
        ('leg_l', 1, 1, (44, 80), None, dict(side=-1, step=0, foot=(22, 115))),
        ('leg_r', 2, 2, (78, 80), None, dict(side=1, step=0.5, foot=(101, 114))),
        ('trunk', 3, 9, (62, 55), None, {}),                         # shoulder plates, trunk, eyelid and eye
        ('arm_l', 10, 13, (26, 38), 'trunk', dict(side=-1)),         # arm and 3 claws
        ('arm_r', 14, 15, (100, 36), 'trunk', dict(side=1)),         # sickle and arm (the arm covers the sickle's base)
    ]),
    'spitter': dict(draw=spitter, target=70, root='sac', marks=11, keys=SIDE_STEP, pieces=[
        ('leg_back', 0, 1, (64, 66), None, dict(side=0, step=1 / 3, foot=(70, 111))),
        ('leg_l', 2, 3, (46, 66), None, dict(side=-1, step=0, foot=(10, 104))),
        ('leg_r', 4, 5, (72, 64), None, dict(side=1, step=2 / 3, foot=(112, 104))),
        ('spout', 6, 7, (66, 24), 'sac', {}),                        # fleshy spout and bone collar
        ('sac', 8, 8, (56, 40), None, {}),
        ('head', 9, 10, (40, 63), 'sac', {}),                        # head and eye
    ]),
    # the hero outline = 2.7% of the drawing's height (viewBox without the margin); the enemies use the whole viewBox
    'hero': dict(draw=watcher, target=100, d=OUTLINE_PCT * 100 / (1 + 2 * MARGIN), root='cloak', marks=9, keys=SIDE_STEP,
                 blink=lambda k, d: watcher(k, d, eye='closed'), head='head', pieces=[
        ('lining', 0, 0, watcher_at(0, 1.7), 'cloak', {}),
        ('foot_l', 1, 1, watcher_at(-1.1, 2.85), None, dict(side=-1, step=0, foot=watcher_at(-1.95, 4.15))),
        ('foot_mid', 2, 2, watcher_at(0.3, 2.9), None, dict(side=0, step=1 / 3, foot=watcher_at(0.85, 4.2))),
        ('foot_r', 3, 3, watcher_at(1.65, 2.85), None, dict(side=1, step=2 / 3, foot=watcher_at(2.6, 3.95))),
        ('cloak', 4, 4, watcher_at(0, 1.7), None, {}),                # shoulders, shade and folds: the body's root
        ('arm', 5, 5, watcher_at(1.9, 1.95), 'cloak', {}),            # sleeve and its opening
        ('claw', 6, 6, watcher_at(3.0, 1.4), 'arm', {}),              # bone palm and 3 sickles
        ('head', 7, 8, watcher_at(0, 1.9), 'cloak', {}),              # hood, hook, void, eye, light and shade
    ]),
    # the boss, 3.5 x the hero; outline 2.7% of the drawing (viewBox / 1.08), like the hero
    'matriarch': dict(draw=matriarch, target=350, d=OUTLINE_PCT * 350 / (1 + 2 * MARGIN), root='bulb', marks=20,
                      keys=SIDE_STEP, ground=True, pieces=[
        ('back_l', 0, 1, (70, 150), None, dict(side=-1, step=0, foot=(2, 187))),
        ('back_r', 2, 3, (160, 150), None, dict(side=1, step=0, foot=(228, 180))),
        ('crown', 4, 8, (116, 56), 'bulb', {}),
        ('sickle', 9, 10, (52, 108), None, {}),
        ('bulb', 11, 11, (114, 104), None, {}),
        ('front_l', 12, 13, (88, 150), None, dict(side=-1, step=0.5, foot=(18, 216))),
        ('front_mid', 14, 15, (118, 158), None, dict(side=0, step=0, foot=(142, 234))),
        ('front_r', 16, 17, (150, 150), None, dict(side=1, step=0.5, foot=(216, 201))),
        ('eye', 18, 19, (108, 84), 'bulb', {}),
    ]),
}


def puppet_parts(name, sprite=None):
    """Writes parts/<stem>/<id>.svg and parts/<stem>.json, stem = the sprite's name without .svg (drawing order = list order),
    after checking that the pieces, in order, rebuild the committed assets/<sprite> byte for byte."""
    cfg = PUPPETS[name]
    sprite = sprite or f'enemy-{name}.svg'
    stem, assets = sprite[:-len('.svg')], Path(__file__).resolve().parent.parent / 'assets'
    committed = (assets / sprite).read_text(encoding='utf-8')   # read before generate() writes the same file again
    blink_name = f'{stem}-blink.svg'
    committed_blink = (assets / blink_name).read_text(encoding='utf-8') if 'blink' in cfg else None
    A = generate(cfg['draw'], cfg['target'], sprite, cfg.get('d'))
    vb, _ = A.frame(sprite, cfg['target'])
    M, k = A.marks, A.k
    assert len(M) == cfg['marks'], (name, len(M))
    span = lambda i, j: list(range(M[i][0], M[j][1] if j < len(M) - 1 else len(A.layers)))   # the last mark's piece also takes the layers after it (the eye's shadow)
    u = lambda x, y: [round(x * k, 2), round(y * k, 2)]   # pivots and feet in the path data's coordinates
    value = lambda key, v: None if v is None else u(*v) if key == 'foot' else round(v, 4)
    pieces = [dict(id=pid, layers=span(i, j), pivot=u(*pivot), parent=parent,
                   **{key: value(key, extra.get(key)) for key in cfg['keys']})
              for pid, i, j, pivot, parent, extra in cfg['pieces']]
    used = [c for p in pieces for c in p['layers']]
    assert used == list(range(len(A.layers))), f'{name}: pieces leave out or reorder a layer'
    ids = [p['id'] for p in pieces]
    assert len(set(ids)) == len(ids) and cfg['root'] in ids and all(p['parent'] in (None, *ids) for p in pieces), name
    assert A.markup(vb, [A.layers[c] for c in used]) == committed, f'pieces do not rebuild assets/{sprite}'
    print(f'parts/{stem}: the pieces in order = assets/{sprite}, byte for byte')

    folder = OUT / 'parts' / stem
    folder.mkdir(parents=True, exist_ok=True)
    for p in pieces:
        (folder / f"{p['id']}.svg").write_text(A.markup(vb, [A.layers[c] for c in p['layers']]), encoding='utf-8', newline='\n')
    if 'blink' in cfg:   # the closed eye: the same pieces, with the head swapped for head_blink.svg
        B = generate(cfg['blink'], cfg['target'], blink_name, cfg.get('d'))
        head = next(p for p in pieces if p['id'] == cfg['head'])
        c0 = head['layers'][0]
        assert B.marks[next(t[1] for t in cfg['pieces'] if t[0] == cfg['head'])][0] == c0 and A.layers[:c0] == B.layers[:c0], \
            f'{name}: the closed eye changes more than the head'
        blink = [A.layers[c] for p in pieces if p is not head for c in p['layers']] + B.layers[c0:]
        assert A.markup(vb, blink) == committed_blink, f'pieces with head_blink do not rebuild assets/{blink_name}'
        (folder / 'head_blink.svg').write_text(A.markup(vb, B.layers[c0:]), encoding='utf-8', newline='\n')
        print(f'parts/{stem}: the pieces with head_blink.svg = assets/{blink_name}, byte for byte')
    blink = {'blink': f'{stem}/head_blink.svg'} if 'blink' in cfg else {}   # the closed-eye head, drawn in place of the head while the hero blinks
    info = dict(sprite=sprite, viewBox=[round(v, 2) for v in vb], root=cfg['root'], **blink,
                note='pivot and foot are in the viewBox coordinates of the path data; every piece uses the full sprite viewBox; '
                     'order is the drawing order; file is relative to parts/',
                parts=[dict(id=p['id'], file=f"{stem}/{p['id']}.svg", pivot=p['pivot'], parent=p['parent'], order=order,
                            **{key: p[key] for key in cfg['keys']}) for order, p in enumerate(pieces)])
    if cfg.get('ground'):   # the floor line: the bottom of the drawing, where the hooks touch it
        info['ground'] = round(A.bbox()[3], 2)
    (OUT / 'parts' / f'{stem}.json').write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    print(f'parts/{stem}: {len(pieces)} pieces written')


# ---------------------------------------------------------------- the 4 elites: each foe grown into what it was becoming
# The same joints, scale and outline as the plain foe, so it walks and falls apart with the same poses; the body is redrawn:
# more bone, more limbs, its weapon overgrown. cut(id) opens a piece: the layers up to the next cut are that piece.
CRIMSON = dict(light='#ea2f3f', base='#b80f2c', shadow='#6b0830')   # crawler elite
AMBER = dict(light='#e8a317', base='#b06a0c', shadow='#6b2f08')     # flyer elite
VIOLET = dict(light='#a944f0', base='#7a20c0', shadow='#4c1272')    # brute elite
ACID = dict(light='#7fb80f', base='#4f8a10', shadow='#2c4a0c')      # spitter elite


def elite_art(seed, k, d):
    A = Art(seed, k, d)
    A.cuts = []
    return A, (lambda name: A.cuts.append((name, len(A.layers))))


def bone(A, pts, ws, n=7, f=1.0, shade=True):
    """a horn, claw or blade: bone, with a darker strip along one side."""
    line, w = curve(pts, n), widths(ws, n)
    body = limb(line, w)
    dark = []
    if shade:
        nrm = []
        for i in range(n):
            (ax, ay), (bx, by) = line[max(i - 1, 0)], line[min(i + 1, n - 1)]
            q = math.hypot(bx - ax, by - ay) or 1
            nrm.append((-(by - ay) / q, (bx - ax) / q))
        dark = [(GEM_BONE['base'], limb([(x + nx * v * 0.27, y + ny * v * 0.27) for (x, y), (nx, ny), v in zip(line, nrm, w)],
                                        [v * 0.4 for v in w]))]
    A.group([(body, BONE, f)], dark)


def crawler_elite(k, d, T=CRIMSON, seed=311):
    """the tick grown into a mantis: the high legs are bone scythes raised over it, the carapace is three stacked plates with
    a bone ridge, and the spines stand up like a fan with the tallest off the middle."""
    A, cut = elite_art(seed, k, d); r = A.rnd
    cut('spikes')
    for c, w in (([(38, 32), (27, 20), (17, 12), (8, 9)], 12), ([(46, 26), (39, 9), (34, -6), (33, -20)], 14),
                 ([(58, 22), (58, 2), (63, -18), (73, -34)], 17), ([(71, 24), (78, 8), (87, -4), (98, -11)], 14),
                 ([(81, 30), (93, 21), (103, 16), (113, 15)], 11)):
        bone(A, c, [w, w * 0.75, w * 0.42, 0], 7, 0.95)
    for name, thigh, tip, ws in (('leg_l_low', [(46, 52), (32, 50), (24, 56)], [(24, 56), (18, 65), (18, 74)], [9, 5.5, 0]),
                                 ('leg_l_mid', [(40, 42), (24, 36), (12, 42)], [(12, 42), (4, 51), (2, 62)], [9, 5.5, 0]),
                                 ('leg_l_high', [(42, 33), (28, 20), (12, 14)], [(14, 12), (0, 8), (-14, 18), (-19, 37), (-12, 50)], [13, 15, 13, 8, 0]),
                                 ('leg_r_low', [(73, 52), (88, 49), (97, 56)], [(97, 56), (104, 65), (105, 75)], [9, 5.5, 0]),
                                 ('leg_r_mid', [(80, 41), (97, 34), (111, 40)], [(111, 40), (119, 49), (121, 60)], [9, 5.5, 0]),
                                 ('leg_r_high', [(78, 31), (92, 17), (108, 11)], [(106, 9), (122, 3), (138, 12), (145, 32), (139, 48)], [14, 17, 14, 9, 0])):
        cut(name)
        high = name.endswith('high')
        if high:   # the scythe goes under the arm that swings it
            bone(A, tip, ws, 9, 1.0)
        A.group([(jitter(tentacle(thigh, [13, 11, 9] if high else [12, 10, 8], 5), 0.4, r), T['base'], 1)])
        if not high:
            bone(A, tip, ws, 5, 0.85, shade=False)
    cut('shell')
    for pts, tone in (([(30, 44), (29, 31), (38, 21), (52, 15), (70, 14), (85, 20), (94, 31), (93, 45), (85, 52), (38, 52)], 'shadow'),
                      ([(33, 44), (37, 33), (48, 26), (60, 23), (74, 25), (86, 33), (90, 45), (80, 55), (44, 55)], 'base'),
                      ([(38, 48), (45, 40), (60, 36), (75, 39), (84, 48), (76, 58), (60, 60), (46, 58)], 'light')):
        body = jitter(pts, 0.7, r)
        A.group([(body, T[tone], 1)], [(T['shadow'], crescent(body, (61, 40), 0.3, 2.8, 0.14))] if tone == 'base' else [])
    for x, y, h in ((44, 25, 9), (60, 20, 11), (77, 24, 9)):   # the ridge: short thorns along the edge of the top plate
        bone(A, [(x, y + 5), (x + 1, y - h * 0.4), (x + 4, y - h)], [8, 5, 0], 4, 0.7, shade=False)
    cut('head')
    bone(A, [(47, 62), (34, 70), (33, 83), (46, 93)], [10, 9, 6, 0], 7, 0.95)
    bone(A, [(74, 62), (88, 69), (90, 82), (78, 92)], [9.5, 8.5, 5.5, 0], 7, 0.95)
    bone(A, [(44, 50), (35, 46), (30, 38)], [8, 5, 0], 5, 0.8, shade=False)
    bone(A, [(77, 49), (87, 45), (91, 36)], [8, 5, 0], 5, 0.8, shade=False)
    A.group([(jitter([(41, 51), (50, 43), (69, 43), (80, 50), (79, 62), (70, 72), (61, 76), (51, 71), (42, 62)], 0.5, r), T['light'], 1)],
            [(T['base'], [(44, 63), (60, 68), (77, 63), (70, 71), (61, 75), (51, 70)])])
    A.eye(59, 57, 9)
    return A


def flyer_elite(k, d, T=AMBER, seed=323):
    """the wasp-bat with a second pair of wings under the first, ragged and wide, a crown of three horns, tusks that cross
    under the chin and a tail that ends in a double hook."""
    A, cut = elite_art(seed, k, d); r = A.rnd
    cut('tail')
    A.group([(jitter(tentacle([(75, 58), (67, 72), (80, 86), (70, 102)], [12, 10, 8, 5], 9), 0.4, r), T['shadow'], 1)])
    bone(A, [(71, 98), (62, 106), (63, 116), (74, 120)], [9, 8, 5, 0], 7, 0.95)
    bone(A, [(72, 99), (80, 104), (88, 103)], [7, 5, 0], 5, 0.9, shade=False)
    for side, name in ((-1, 'wing_l'), (1, 'wing_r')):
        cut(name)
        m = (lambda q: q) if side < 0 else (lambda q: (150 - q[0] + (3 if q[0] < 40 else 0), q[1] - (4 if q[0] < 40 else 0)))   # not a mirror: the far end is higher
        low = [m(q) for q in [(68, 44), (40, 46), (12, 62), (20, 68), (14, 86), (30, 76), (36, 94), (48, 76), (62, 80), (70, 60)]]
        A.group([(jitter(low, 0.8, r), T['shadow'], 1)], [(GEM_BONE['base'], limb([m((40, 46)), m(p)], [3, 0])) for p in ((14, 86), (36, 94))])
        top = [m(q) for q in [(68, 34), (46, 16), (24, 0), (-14, 14), (2, 26), (-10, 46), (10, 44), (6, 66), (26, 55), (34, 74), (46, 57), (58, 68), (68, 52)]]
        A.group([(jitter(top, 0.8, r), T['base'], 1)],
                [(T['light'], [m(q) for q in [(66, 35), (46, 18), (26, 3), (30, 16), (46, 30), (62, 40)]])] +
                [(BONE, limb([m((24, 0)), m(p)], [4, 0])) for p in ((-14, 14), (-10, 46), (6, 66), (34, 74))])
        A.group([(tentacle([m(q) for q in [(68, 34), (47, 13), (24, 0)]], [8, 7, 5.5], 6), BONE, 0.9)])
        bone(A, [m(q) for q in [(24, 1), (15, -9), (15, -20), (24, -28)]], [8, 6.5, 4, 0], 6, 0.9)
    cut('torso')
    body = jitter([(65, 30), (76, 26), (87, 31), (91, 43), (86, 57), (79, 68), (72, 69), (65, 57), (61, 43)], 0.5, r)
    A.group([(body, T['shadow'], 1)], [(T['base'], crescent(body, (76, 46), -2.6, -0.4, 0.3)), A.sliver([(65, 49), (76, 52), (87, 48)], 0.6),
                                      A.sliver([(68, 58), (76, 61), (84, 57)], 0.55)])
    bone(A, [(70, 36), (56, 45), (54, 60), (64, 73), (78, 74)], [10, 9, 7, 4, 0], 8, 1.0)
    bone(A, [(84, 36), (97, 44), (99, 57), (90, 68), (77, 69)], [9.5, 8.5, 6.5, 3.5, 0], 8, 1.0)
    for c, w in (([(68, 9), (58, -3), (54, -16)], 9), ([(77, 3), (75, -14), (80, -31)], 11), ([(87, 8), (98, -3), (106, -15)], 9)):
        bone(A, c, [w, w * 0.65, 0], 6, 0.95)
    head = [(61, 14), (67, 4), (78, -1), (90, 4), (96, 14), (95, 26), (89, 37), (82, 46), (76, 49), (69, 41), (63, 28)]
    A.group([(jitter(head, 0.4, r), T['light'], 1)], [(T['base'], [(64, 29), (76, 38), (94, 27), (88, 37), (82, 45), (76, 48), (70, 41)]),
                                                      A.sliver([(84, 1), (87, 12), (84, 24)], 0.5)])
    A.eye(74.5, 17, 7)
    return A


def brute_elite(k, d, T=VIOLET, seed=337):
    """the tank armoured in its own bones: tall blades on both humps, horns round the eye, an open rib cage on the belly and
    a sickle on each arm, the right one the bigger."""
    A, cut = elite_art(seed, k, d); r = A.rnd
    for name, c, ws in (('leg_mid', [(60, 84), (62, 98), (57, 110), (52, 117)], [20, 17, 14, 11]),
                        ('leg_l', [(44, 80), (38, 95), (30, 107), (20, 115)], [27, 24, 20, 14]),
                        ('leg_r', [(78, 80), (85, 96), (93, 108), (103, 114)], [27, 24, 19, 13])):
        cut(name)
        A.group([(jitter(tentacle(c, ws, 7), 0.7, r), T['shadow'], 1)])
        (x, y) = c[-1]
        s = -1 if name == 'leg_l' else 1
        for dx, dy, w in ((-6, 0, 6), (1, 2, 7), (8, 0, 6)):   # bone toes
            bone(A, [(x + dx - s, y - 5), (x + dx, y + dy), (x + dx + 2 * s, y + dy + 5)], [w, w * 0.7, 0], 4, 0.7, shade=False)
    cut('trunk')
    for c, w in (([(24, 34), (10, 22), (-3, 16), (-15, 18)], 15), ([(30, 22), (22, 4), (17, -14), (20, -32)], 17), ([(43, 20), (42, 6), (45, -8)], 12),
                 ([(82, 14), (80, -4), (85, -20)], 13), ([(92, 14), (99, -8), (110, -26), (125, -38)], 20), ([(102, 28), (118, 17), (133, 13), (146, 17)], 16)):
        bone(A, c, [w, w * 0.78, w * 0.45, 0][:len(c)] if len(c) == 4 else [w, w * 0.6, 0], 8, 1.0)
    trunk = [(16, 52), (16, 36), (22, 22), (32, 13), (42, 15), (48, 22), (55, 27), (62, 28), (70, 25), (76, 18), (84, 9), (94, 7),
             (104, 15), (110, 28), (112, 42), (108, 56), (101, 69), (92, 81), (84, 89), (72, 93), (58, 95), (45, 91), (33, 85), (27, 75), (21, 63)]
    hole = [(38, 65), (50, 61), (63, 60), (82, 63), (87, 73), (79, 84), (72, 89), (60, 91), (49, 88), (37, 77)]
    A.group([(jitter(trunk, 1.1, r), T['base'], 1)],
            [(T['light'], [(20, 34), (25, 23), (33, 15), (42, 17), (36, 25), (27, 36)]), (T['light'], [(78, 20), (85, 11), (94, 9), (103, 17), (94, 20), (85, 26)]),
             (VOID, hole)])
    # ribs that fall from a breastbone to both sides, over the hollow belly. Level ones under the eye read as a grin
    for y, wl, wr, w in ((67, 21, 22, 6), (75, 19, 22, 5.5), (83, 13, 15, 5)):
        bone(A, [(60, y - 3), (60 - wl * 0.6, y - 1), (60 - wl, y + 7)], [w, w, 0], 5, 0.6, shade=False)
        bone(A, [(62, y - 3), (62 + wr * 0.6, y), (62 + wr, y + 8)], [w, w, 0], 5, 0.6, shade=False)
    bone(A, [(61, 59), (60, 72), (61.5, 84), (60, 93)], [8, 7, 5.5, 0], 6, 0.7)
    A.group([(blob(61, 40, 23, 18, 11, r, 0.1), T['light'], 1)])
    bone(A, [(43, 32), (34, 27), (32, 17), (38, 8)], [10, 8, 5, 0], 7, 0.85)
    bone(A, [(79, 32), (89, 28), (92, 17), (86, 6)], [10, 8, 5, 0], 7, 0.85)
    A.eye(61.5, 39.5, 14)
    cut('arm_l')
    bone(A, [(16, 94), (2, 103), (-7, 116), (-4, 130), (8, 137)], [17, 15, 11, 6, 0], 9, 1.0)
    A.group([(jitter(tentacle([(26, 38), (12, 52), (5, 70), (9, 86), (17, 99)], [27, 24, 20, 19, 19], 8), 0.6, r), T['base'], 1)])
    bone(A, [(8, 60), (-5, 56), (-14, 46)], [10, 7, 0], 5, 0.85, shade=False)
    cut('arm_r')
    bone(A, [(106, 94), (128, 100), (146, 113), (152, 132), (141, 148), (126, 152)], [22, 21, 17, 12, 6, 0], 11, 1.0)
    A.group([(jitter(tentacle([(100, 36), (115, 52), (121, 72), (115, 92), (109, 102)], [31, 29, 27, 27, 23], 8), 0.6, r), T['base'], 1)])
    bone(A, [(120, 58), (134, 52), (145, 40)], [12, 8, 0], 5, 0.85, shade=False)
    bone(A, [(121, 76), (134, 74), (146, 65)], [10, 7, 0], 5, 0.85, shade=False)
    return A


def spitter_elite(k, d, T=ACID, seed=341):
    """the turret with a second, smaller spout on its back, a sac about to burst (boils of bile between the veins), knees that
    end in spikes and a horned head."""
    A, cut = elite_art(seed, k, d); r = A.rnd
    for name, thigh, shin, knee in (('leg_back', [(64, 72), (72, 85), (70, 97)], [(70, 95), (69, 104), (70, 112)], None),
                                    ('leg_l', [(46, 66), (26, 52), (10, 56)], [(12, 55), (7, 80), (8, 105)], [(13, 58), (4, 46), (3, 33)]),
                                    ('leg_r', [(72, 64), (94, 47), (109, 53)], [(108, 52), (114, 79), (114, 105)], [(107, 55), (117, 42), (118, 28)])):
        cut(name)
        if knee:
            bone(A, knee, [9, 6, 0], 5, 0.85, shade=False)
        A.group([(jitter(tentacle(thigh, [12, 10, 9] if knee else [10, 8, 7], 5), 0.3, r), T['base' if knee else 'shadow'], 1)])
        bone(A, shin, [9, 6.5, 0], 6, 0.85, shade=knee is not None)
    cut('spout')
    A.group([(jitter(tentacle([(44, 24), (36, 8), (24, -2), (15, -4)], [15, 12, 10, 13], 7), 0.3, r), T['base'], 1)],   # the second spout
            [(VENOM, limb([(17, -10), (15, -4), (13, 2)], [0, 4, 0])), A.sliver([(33, 13), (38, 9), (43, 6)], 0.5)])
    bone(A, [(29, -8), (26, -2), (24, 5)], [4, 6, 4], 4, 0.75, shade=False)
    A.group([(jitter(tentacle([(66, 24), (76, 8), (89, -2), (100, -9)], [21, 17, 15, 20], 7), 0.3, r), T['light'], 1)],
            [(VENOM, limb([(94, -18), (100, -9), (105, -1)], [0, 6, 0])), A.sliver([(63, 12), (71, 16), (79, 20)], 0.5), A.sliver([(72, 0), (78, 6), (85, 10)], 0.5)])
    for c in ([(72, 5), (64, -3), (62, -14)], [(84, -8), (80, -18), (83, -28)]):   # thorns down the back of the big spout
        bone(A, c, [8, 5.5, 0], 5, 0.8, shade=False)
    bone(A, [(83, -12), (89, -3), (94, 6)], [6, 8, 6], 4, 0.85, shade=False)
    cut('sac')
    for c, w in (([(32, 30), (20, 24), (11, 14)], 10),):
        bone(A, c, [w, w * 0.65, 0], 5, 0.9, shade=False)
    sac = jitter(blob(57, 39, 33, 30, 13, r, 0.08, rot=0.2), 0.4, r)
    veins = [A.sliver(c, 0.6, VENOM) for c in ([(66, 16), (59, 24), (62, 33), (54, 40)], [(59, 24), (49, 23), (43, 29)], [(76, 24), (77, 33), (70, 39), (74, 49)], [(77, 33), (85, 38)])]
    A.group([(sac, T['base'], 1)], [(T['shadow'], crescent(sac, (57, 39), 0.15, 2.9, 0.4))] + veins)
    for x, y, q in ((80, 47, 6.5), (45, 17, 5), (68, 26, 4)):   # boils
        A.group([(blob(x, y, q, q * 0.92, 8, r, 0.1), VENOM, 0.6)], [(BONE, limb([(x - q * 0.5, y - q * 0.05), (x - q * 0.2, y - q * 0.5), (x + q * 0.3, y - q * 0.55)], [0, q * 0.26, 0]))])
    cut('head')
    bone(A, [(29, 58), (18, 58), (11, 67)], [9, 7, 0], 6, 0.85, shade=False)
    bone(A, [(47, 73), (47, 83), (40, 90)], [8, 6, 0], 5, 0.85, shade=False)
    bone(A, [(34, 74), (31, 83), (24, 87)], [7, 5, 0], 5, 0.85, shade=False)
    A.group([(jitter(blob(40, 63, 18, 15, 9, r, 0.06), 0.3, r), T['light'], 1)])
    A.eye(39.5, 62.5, 10)
    return A


ELITE_DRAW = {'crawler': crawler_elite, 'flyer': flyer_elite, 'brute': brute_elite, 'spitter': spitter_elite}


def elite_parts(name):
    """Writes parts/enemy-<name>-elite/<id>.svg and its .json: the plain foe's joints, scale and floor line, with a viewBox that
    grows up and evenly to both sides for what the elite has on top. The plain foe's parts must be written first."""
    cfg, stem = PUPPETS[name], f'enemy-{name}-elite'
    plain = json.loads((OUT / 'parts' / f'enemy-{name}.json').read_text(encoding='utf-8'))
    d = max(cfg['target'] * OUTLINE_PCT, OUTLINE_MIN)
    k = 1.0
    for _ in range(6):   # the same loop as generate(), on the plain foe
        x0, x1, y0, y1 = cfg['draw'](k, d).bbox()
        k *= cfg['target'] / ((y1 - y0) * (1 + 2 * MARGIN))
    A = ELITE_DRAW[name](k, d)
    px, py, pw, ph = plain['viewBox']
    x0, x1, y0, y1 = A.bbox()
    room = 1.5 * k
    side = max(0.0, px - x0 + room, x1 + room - px - pw)
    top = max(0.0, py - y0 + room)
    foot = max(0.0, y1 + room - py - ph)
    vb = [round(v, 2) for v in (px - side, py - top, pw + 2 * side, ph + top + foot)]
    ids = [c for c, _ in A.cuts]
    assert ids == [p['id'] for p in plain['parts']], (name, ids)
    folder = OUT / 'parts' / stem
    folder.mkdir(parents=True, exist_ok=True)
    whole = lambda layers: Art.markup(vb, layers).replace(' '.join(f'{v:.1f}' for v in vb), ' '.join(f'{v:g}' for v in vb))
    parts = []
    for i, (pid, start) in enumerate(A.cuts):
        end = A.cuts[i + 1][1] if i + 1 < len(A.cuts) else len(A.layers)
        (folder / f'{pid}.svg').write_text(whole(A.layers[start:end]), encoding='utf-8', newline='\n')
        parts.append({**plain['parts'][i], 'file': f'{stem}/{pid}.svg'})
    info = dict(viewBox=vb, root=plain['root'], foot=round(foot, 2),
                note='the elite look of the foe: the same pieces, pivots and scale as its plain rig. viewBox is the plain one grown up and '
                     'evenly to both sides; foot = how far it goes below the plain one', parts=parts)
    (OUT / 'parts' / f'{stem}.json').write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
    print(f'parts/{stem}: {len(parts)} pieces, viewBox {vb} (plain {plain["viewBox"]}), {len(A.layers)} layers')


# ---------------------------------------------------------------- main: writes every file in the output folder
if __name__ == '__main__':
    # the hero and the enemies cut into paper puppets: each one writes its sprite and its parts (outlines in PUPPETS)
    puppet_parts('hero', 'hero.svg')
    passive_parts()   # the 6 passives as pieces on the hero: after puppet_parts('hero'), which writes hero.json
    accessory_parts()   # the bone crown and the horns: after passive_parts(), which writes the note this one extends
    puppet_parts('crawler')
    puppet_parts('flyer')
    puppet_parts('brute')
    puppet_parts('spitter')
    for name in ELITE_DRAW:
        elite_parts(name)
    generate(spit, 15, 'spit.svg')
    floor()
    # XP crystals: 0.27 / 0.33 / 0.42 of the hero (1.5x the first size)
    generate(gem_small, 27, 'gem-small.svg')
    generate(gem_medium, 33, 'gem-medium.svg')
    generate(gem_large, 42, 'gem-large.svg')
    # pickups: sizes in units (the hero is 100); tiny ones keep the 1 px outline minimum, like the crystals
    generate(heal, 30, 'item-heal.svg')
    generate(magnet, 30, 'item-magnet.svg')
    generate(chest, 45, 'item-chest.svg')
    generate(ichor, 27, 'item-ichor.svg')         # 0.27 like the small gem: at 0.2 it vanished and the outline weighed 11%
    generate(bomb, 48, 'item-bomb.svg')           # 0.48: rare and urgent, so it is the biggest pickup next to the chest
    generate(bone_shard, 31, 'bone-shard.svg')    # 0.31: the drawing fills the Bone Orbit's hit circle (radius 10)
    x0, x1, y0, y1 = vein_pool(1, 0).bbox()   # the pool is sized by its width (0.7): height that gives a 70 wide viewBox
    generate(vein_pool, 70 * (1 + 2 * MARGIN) / ((x1 - x0) / (y1 - y0) + 2 * MARGIN), 'vein-pool.svg')
    for i, (name, draw) in enumerate(ICONS):   # the 6 weapons first, then the 6 passives
        icon(draw, name, 211 + 2 * i, passive=i >= 6)
    for i, (name, draw) in enumerate(EVOLVED_ICONS):   # the evolved weapons, in the same order as the 6 weapons
        icon(draw, name, 241 + 2 * i, evolved=True)
    for i, (name, draw, passive, evolved) in enumerate(LATER_ICONS):
        icon(draw, name, 281 + 2 * i, passive=passive, evolved=evolved)
    # The final boss, 3.5 x the hero; outline 2.7% of the drawing (viewBox / 1.08), like the hero
    puppet_parts('matriarch')
    # The title logo, a UI piece out of the one scale: viewBox 300 tall (~530 wide, drawn ~400-700 px wide);
    # outline 2.7% of the drawing, like the hero
    generate(logo, 300, 'logo.svg', OUTLINE_PCT * 300 / (1 + 2 * MARGIN))
