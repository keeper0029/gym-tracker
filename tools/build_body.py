"""Builds body2.bin from BodyParts3D (CC BY 4.0, The Database Center for Life Science).

  pip install numpy scipy numba scikit-image trimesh fast-simplification
  python3 tools/build_body.py <folder> body2.bin [smooth]        about a minute

<folder> holds, from https://dbarchive.biosciencedbc.jp/data/bodyparts3d/ :
  o/   the .obj files of LATEST/isa_BP3D_4.0_obj_99.zip     isa_element_parts.txt, partof_element_parts.txt
  o3/  the .obj files of 20110915/BodyParts3D_3.0_obj_99.zip   parts_list_e.txt saved as pl20110915.txt
Release 4.0 has no lats or abs, so those two come from release 3.0 of the same body.

How it works: the scan is a pile of separate muscles with gaps between them. Every piece is turned into 2 mm voxels, the gaps
are filled, head, hands and feet are blended in from the skin, and one closed surface is taken from the result. That surface is
then cut along smooth borders into the parts the app colors. Only the half with x >= 0 is built; the viewer mirrors it.
smooth: 0 shows the muscles, 1 the plain skin shape.
"""
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import fast_simplification
import numba as nb
import numpy as np
import trimesh
from scipy import ndimage as nd
from scipy.special import erfinv
from skimage.measure import label, marching_cubes

from pack_body import pack

SIDE = r"(left |right )"
# part id: (patterns for names in release 4.0, patterns for release 3.0)
PARTS = {
    "chest": ([r".* part of S pectoralis major"], []),
    "frontDelt": ([r"clavicular part of S deltoid"], []),
    "sideDelt": ([r"acromial part of S deltoid"], []),
    "rearDelt": ([r"spinal part of S deltoid"], []),
    "biceps": ([r"(long|short) head of S biceps brachii", r"S brachialis"], []),
    "triceps": ([r"(long|lateral|medial) head of S triceps brachii", r"S anconeus"], []),
    "forearms": ([r"S brachioradialis", r"S (extensor|flexor) carpi .*", r"S extensor digitorum", r"S extensor digiti minimi",
                  r"S flexor digitorum (superficialis|profundus)", r"S palmaris longus", r".*S pronator teres",
                  r"S (abductor|extensor|flexor) pollicis longus", r"S extensor pollicis brevis"], []),
    "lats": ([r"S teres major"], [r"S latissimus dorsi"]),
    "upperBack": ([r"(transverse|ascending) part of S trapezius", r"S rhomboid (major|minor)", r"S infraspinatus muscle", r"S teres minor"], []),
    "traps": ([r"descending part of S trapezius"], []),
    "lowerBack": ([r"S iliocostalis (lumborum|thoracis)", r"S longissimus thoracis", r"S spinalis thoracis"], []),
    "abs": ([], [r"S rectus abdominis"]),
    "obliques": ([r"S external oblique"], []),
    "glutes": ([r"S gluteus maximus"], []),
    "sideGlutes": ([r"S gluteus (medius|minimus)", r"S tensor fasciae latae"], []),
    "quads": ([r"S rectus femoris", r"S vastus (lateralis|medialis|intermedius)"], []),
    "hamstrings": ([r"(long|short) head of S biceps femoris", r"S semi(tendinosus|membranosus)"], []),
    "adductors": ([r"S adductor (longus|brevis|magnus)", r"S gracilis", r"S pectineus"], []),
    "calves": ([r"(lateral|medial) head of S gastrocnemius", r"S soleus"], []),
}
# Sartorius is left out: it crosses the thigh as a thin strap, and takes the color of the muscle next to it
BASE_MUSCLES = [r"S tibialis anterior", r"S fibularis (longus|brevis)", r"S extensor digitorum longus",
                r"S serratus anterior", r"S sternocleidomastoid", r"S coracobrachialis",
                r"S omohyoid", r"S splenius capitis", r"S semispinalis capitis", r"S scalenus .*", r"S sternohyoid"]
# Bones fill the body from inside
BONES = [r"sternum", r"rib", r"costal cartilage", r"thoracic vertebra", r"lumbar vertebra", r"hip bone", r"sacrum",
                r"scapula", r"clavicle", r"humerus", r"femur", r"patella", r"tibia", r"fibula"]


def names(root):
    v4, v3 = {}, {}
    for f in ("isa_element_parts.txt", "partof_element_parts.txt"):
        for line in (root / f).read_text().splitlines()[1:]:
            _, name, part = line.split("\t")
            v4.setdefault(name, set()).add(root / "o" / f"{part}.obj")
    for line in (root / "pl20110915.txt").read_text().splitlines()[1:]:
        c = line.split("\t")
        v3.setdefault(c[1], set()).add(root / "o3" / f"{c[0]}.obj")
    return v4, v3


def find(table, patterns):
    out = set()
    for p in patterns:
        hits = [n for n in table if re.fullmatch(p.replace("S ", SIDE), n)]
        if len(hits) < (2 if "S " in p else 1):
            print("  few matches:", p, hits)
        for n in hits:
            out |= table[n]
    return sorted(out)


def load(path):
    m = trimesh.load(path, process=False, force="mesh")
    m = trimesh.Trimesh(m.vertices, m.faces, process=False)
    m.merge_vertices(merge_norm=True, merge_tex=True)
    v = np.asarray(m.vertices) / 1000                           # mm, Z up, facing -Y  ->  m, Y up, facing +Z
    return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]]), np.asarray(m.faces)


# ---- voxels ----
H = .002                                        # voxel size in meters
PAD = 12                                        # voxels past the middle, so x = 0 is not an edge of the grid
LO, N = np.array([-PAD * H, -.09, -.06]), (186, 872, 162)
X, Y, Z = np.ogrid[:N[0], :N[1], :N[2]]
X, Y, Z = LO[0] + X * H, LO[1] + Y * H, LO[2] + Z * H


@nb.njit(nogil=True)
def rays(v, f, nx, ny, hits, zs):
    """Where a ray along z through each (x, y) column crosses the mesh."""
    for t in range(len(f)):
        ax, ay, az = v[f[t, 0]]
        bx, by, bz = v[f[t, 1]]
        cx, cy, cz = v[f[t, 2]]
        d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if d == 0:
            continue
        for i in range(max(0, int(np.ceil(min(ax, bx, cx)))), min(nx - 1, int(np.floor(max(ax, bx, cx)))) + 1):
            for j in range(max(0, int(np.ceil(min(ay, by, cy)))), min(ny - 1, int(np.floor(max(ay, by, cy)))) + 1):
                u = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / d
                w = ((bx - ax) * (j - ay) - (by - ay) * (i - ax)) / d
                k = hits[i, j]
                if u >= 0 and w >= 0 and u + w <= 1 and k < zs.shape[2]:
                    zs[i, j, k] = az + u * (bz - az) + w * (cz - az)
                    hits[i, j] = k + 1


@nb.njit(nogil=True)
def fill(hits, zs, out):
    for i in range(hits.shape[0]):
        for j in range(hits.shape[1]):
            z = np.sort(zs[i, j, :hits[i, j]])
            for m in range(0, len(z) - 1, 2):
                for q in range(max(0, int(np.floor(z[m] + .5))), min(out.shape[2] - 1, int(np.floor(z[m + 1] + .5))) + 1):
                    share = min(z[m + 1], q + .5) - max(z[m], q - .5)
                    if share > 0:
                        out[i // 2, j // 2, q] += share * .25


def voxels(files):
    """Share of each voxel that is inside any of the files, 0..1. Two by two rays per voxel, exact along z."""
    out = np.zeros(N, np.float32)
    for path in files:
        v, f = load(path)
        if v[:, 0].max() < 0:
            continue
        g = (v - LO) / H * [2, 2, 1] + [.50013, .50017, 0]
        hits = np.zeros((N[0] * 2, N[1] * 2), np.int32)
        zs, one = np.zeros((*hits.shape, 24), np.float32), np.zeros(N, np.float32)
        rays(g, f.astype(np.int64), *hits.shape, hits, zs)
        fill(hits, zs, one)
        np.maximum(out, np.minimum(one, 1), out=out)
    return out


def mirror(a):
    a[:PAD] = a[2 * PAD:PAD:-1]
    return a


def distance(inside):
    """Meters to the surface, negative inside."""
    with ThreadPoolExecutor(2) as ex:
        o, i = ex.map(lambda q: nd.distance_transform_edt(q).astype(np.float32), (~inside, inside))
    return (o - i) * H


def ramp(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---- shape ----
ABS_EDGE = .074                         # meters from the middle
CHEST_LOW = 1.15                        # strands of the chest run on below this, behind the edge of the ribs
EAR = (.0755, 1.535, .062)              # the scan has no ears, so they are added here


def skin_shape(skin):
    """The skin is a thin shell, open at the nostrils and eyes. Let the air in only as far as the skin itself."""
    shell, head = skin > .02, Y > 1.42
    gap = nd.distance_transform_edt(~shell) * H
    air = label(np.where(head, gap > .009, gap > .003), connectivity=1)
    air = air == air[-1, -1, -1]
    air = nd.binary_dilation(air & head, iterations=6, mask=~shell) | nd.binary_dilation(air & ~head, iterations=2, mask=~shell)
    return nd.gaussian_filter(distance(mirror(~air)) + .0015, 1.3)


def tidy(vol):
    """Fixes to single muscles, in place."""
    # The obliques end in a sheet that hides the abs. Bring the abs forward to it, and drop the sheet there.
    def front(a):
        m = a > .4
        return np.where(m.any(2), N[2] - 1 - np.argmax(m[:, :, ::-1], axis=2), -1)
    fa, fo = front(vol["abs"]), front(np.where(Z > .08, vol["obliques"], 0))
    both = (fa > 0) & (fo > 0)
    rows = [j for j in range(N[1]) if both[:, j].sum() > 4]
    gap = np.interp(np.arange(N[1]), rows, [max(0, np.median((fo - fa)[both[:, j], j])) for j in rows])
    for j, g in enumerate(nd.gaussian_filter1d(gap, 6)):
        if vol["abs"][:, j].any():
            vol["abs"][:, j] = nd.shift(vol["abs"][:, j], (0, g), order=1)
    sheet = np.where((X < ABS_EDGE) & (Z > .10), 0, vol["obliques"])
    sheet = nd.grey_dilation(sheet, footprint=nd.generate_binary_structure(3, 1))       # paper thin in the scan
    vol["obliques"] = np.where((X < ABS_EDGE - .004) & (Z >= .10), 0, np.clip(nd.gaussian_filter(sheet * 2, .8), 0, 1))
    vol["chest"] = np.where(Y < CHEST_LOW, 0, vol["chest"])


def ball(c, r, tilt=.2):
    y, z = Y - c[1], Z - c[2]
    y, z = y * np.cos(tilt) - z * np.sin(tilt), y * np.sin(tilt) + z * np.cos(tilt)
    return (np.sqrt(((X - c[0] + .35 * z) / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2) - 1) * min(r)


def body_shape(vol, skin, smooth):
    """One closed body, as distances to its surface."""
    solid = mirror(np.maximum.reduce([v for k, v in vol.items() if k != "skin"])) > .5
    raw = distance(solid)
    closed = distance(raw < .012) + .012                                               # gaps between muscles filled
    body = np.minimum(nd.gaussian_filter(raw, 1.1), nd.gaussian_filter(closed, 2.) + .0015)
    # The belly wall as one sheet across the wide gaps beside and between the abs, solid behind it
    y0, y1, x1, z0 = int((.80 - LO[1]) / H), int((1.22 - LO[1]) / H), PAD + 60, 60
    m = solid[:x1, y0:y1, z0:]
    wall = np.where(m.any(2), m.shape[2] - 1 - np.argmax(m[:, :, ::-1], axis=2), 0).astype(np.float32)
    wall = nd.gaussian_filter(nd.grey_closing(wall, size=(23, 1)), 1.5) * H + Z[0, 0, z0] - .0025
    y, x = Y[:, y0:y1, 0], X[:x1, :, 0]
    wall -= .05 * (1 - ramp(y, .80, .84) * (1 - ramp(y, 1.17, 1.21)) * (1 - ramp(x, .075, .095)))
    body[:x1, y0:y1, z0:] = np.minimum(body[:x1, y0:y1, z0:], Z[:, :, z0:] - wall[:, :, None])
    # Never deeper under the skin than this
    hips = ramp(X, .09, .14) * (X < .2) * ramp(Y, .70, .78) * (1 - ramp(Y, .92, .98))
    body = np.minimum(body, skin + .022 - .012 * ramp(Y, 1.30, 1.36) - .010 * hips)
    # How much of the plain skin shape shows: all of it on head, hands and feet
    most = lambda *a: np.maximum.reduce(np.broadcast_arrays(*a))
    ends = most(ramp(X, .17, .20) * (1 - ramp(Y, .78, .88)), 1 - ramp(Y, .05, .13), ramp(Y, 1.34, 1.43))
    knee = np.exp(-((Y - .415) / .04) ** 2) * (X < .17) * .5
    hip = .45 * (X < .2) * ramp(X, .09, .13) * ramp(Y, .70, .80) * (1 - ramp(Y, .90, .97))
    groin = (1 - ramp(X, .05, .085)) * ramp(Y, .56, .68) * (1 - ramp(Y, .86, .90)) * ramp(Z, .06, .09)
    share = most(ends, knee, hip, smooth) * (1 - groin)                                # plain front, as in the muscles
    if smooth:
        body = np.minimum(body, skin + .012 + .03 * groin)
    body = (1 - share) * body + share * (skin + .007 * (1 - ends))
    ear = np.maximum(ball(EAR, (.008, .031, .019)), -ball(np.add(EAR, (.009, .003, .002)), (.007, .021, .011)))
    h = np.clip(.5 + .5 * (body - ear) / .004, 0, 1)
    body = mirror(nd.gaussian_filter((body * (1 - h) + ear * h - .004 * h * (1 - h)).astype(np.float32), .7))
    air = label(body > 0, connectivity=1)
    body[(body > 0) & (air != air[-1, -1, -1])] = -.003                                # no hollows inside
    bits = label(body < 0, connectivity=1)
    body[(body < 0) & (bits != np.bincount(bits.ravel())[1:].argmax() + 1)] = .003     # no loose bits outside
    return body


# ---- parts ----
def part_map(vol, ids):
    """For every voxel, the number of the muscle nearest to it."""
    v = dict(vol)
    v["base"] = np.maximum(v["base"], np.where((Y < .47) & (X < .17), v["bones"], 0))
    for k, low in (("quads", .452), ("hamstrings", .415), ("adductors", .455)):        # tendons that run on past the knee
        v[k] = v[k] * (Y > low)
    # The lats end in a flat sheet over the lower back. What you see and train there is the lower back.
    low = (X < .058 * np.clip((1.13 - Y) / .09, 0, 1) ** .7) & (v["lats"] > 0)
    v["lowerBack"], v["lats"] = np.where(low, 1, v["lowerBack"]), np.where(low, 0, v["lats"])
    near, best = np.full(N, -1, np.int16), np.full(N, .4, np.float32)
    for i, k in enumerate(ids):
        m = v[k] > best
        near[m], best[m] = i, v[k][m]
    near = near[tuple(nd.distance_transform_edt(near < 0, return_distances=False, return_indices=True))]
    ends = (ramp(X, .17, .20) * (Y < .815) > .5) | (Y < .09) | (Y > 1.445)
    near[np.broadcast_to(ends, N)] = ids.index("base")
    return mirror(near)


def cut(v, f, score):
    """Splits the triangles where the best scoring part changes, so borders are smooth lines and not the edges of triangles."""
    part, points, parts, seen = score.argmax(1), [], [], {}

    def add(p, which):
        points.append(p)
        parts.append(which)
        return len(v) + len(points) - 1

    def border(a, b, which):
        i, j = min(a, b), max(a, b)
        if (i, j, which) not in seen:
            d = score[[i, j], part[i]] - score[[i, j], part[j]]
            seen[i, j, which] = add(v[i] + (v[j] - v[i]) * np.clip(d[0] / (d[0] - d[1] + 1e-9), .03, .97), which)
        return seen[i, j, which]

    same = (part[f] == part[f[:, :1]]).all(1)
    out = [f[same]]
    for tri in f[~same]:
        p = part[tri]
        if len(set(p)) == 3:
            for q in range(3):
                a, b, c = np.roll(tri, -q)
                mid = add(v[tri].mean(0), p[q])
                out.append([(a, border(a, b, p[q]), mid), (a, mid, border(a, c, p[q]))])
        else:
            a, b, c = np.roll(tri, -next(q for q in range(3) if (p == p[q]).sum() == 1))
            e, g = border(a, b, part[b]), border(a, c, part[b])
            out.append([(a, border(a, b, part[a]), border(a, c, part[a])), (e, b, c), (e, c, g)])
    top = np.sort(score, 1)
    lead = np.r_[top[:, -1] - top[:, -2], np.zeros(len(points))]
    return np.vstack([v, points]), np.vstack(out), np.r_[part, parts], lead


TRIS = 44000                                    # for the half, before cutting
SOFT = 3.4                                      # voxels: how much the borders are smoothed


def surface(body, near, ids):
    def look(a, p):
        return nd.map_coordinates(a, (p + [PAD, 0, 0]).T, order=1, mode="nearest")
    v, f, _, _ = marching_cubes(body[PAD:], 0)
    v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=1 - TRIS / len(f), agg=7)
    v[:, 0] = np.where(v[:, 0] < .3, 0, v[:, 0])                                       # the halves meet exactly
    with ThreadPoolExecutor(4) as ex:
        score = np.stack(list(ex.map(lambda i: look(nd.gaussian_filter((near == i).astype(np.float32), SOFT, truncate=2.5), v), range(len(ids)))), 1)
    v, f, part, lead = cut(v, f, score)
    n = np.stack([look(g, v) for g in np.gradient(nd.gaussian_filter(body, .6))], 1)
    n[v[:, 0] == 0, 0] = 0
    n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9
    # Openness: how much body there is just outside each point, close by and further off
    shade = 0
    for size, out, k in ((4, 2.5, 1.9), (10, 6, 1.1)):
        a = look(nd.gaussian_filter((body < 0).astype(np.float32), size), v + n * out)
        shade = shade + k * np.maximum(a - np.percentile(a, 40), 0)
    ao = np.clip(1 - shade, .15, 1)
    p = (v + [PAD, 0, 0]) * H + LO
    ao += (1 - ao) * .55 * ramp(p[:, 1], 1.44, 1.5)                                    # softer on the face
    edge = erfinv(np.clip(lead, 0, .9999)) * np.sqrt(2) * SOFT * H * 1000              # mm to the border
    if (np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]) * n[f[:, 0]]).sum() < 0:
        f = f[:, ::-1]
    used, f = np.unique(f, return_inverse=True)
    return p[used], n[used], f.reshape(-1, 3), part[used], ao[used], edge[used]


if __name__ == "__main__":
    root, smooth = Path(sys.argv[1]), float(sys.argv[3]) if len(sys.argv) > 3 else 0
    v4, v3 = names(root)
    files = {k: find(v4, p4) + find(v3, p3) for k, (p4, p3) in PARTS.items()}
    files |= {"base": find(v4, BASE_MUSCLES), "sartorius": find(v4, [r"S sartorius"]), "bones": find(v4, BONES), "skin": sorted(v4["skin"])}
    with ThreadPoolExecutor(4) as ex:
        vol = dict(zip(files, ex.map(voxels, files.values())))
    tidy(vol)
    ids = [*PARTS, "base"]
    v, n, f, part, ao, edge = surface(body_shape(vol, skin_shape(vol["skin"]), smooth), part_map(vol, ids), ids)
    v = v - [0, (v[:, 1].min() + v[:, 1].max()) / 2, .085]
    pack(ids, v, n, f, part, ao, edge, sys.argv[2])
    print(len(v), "points,", len(f), "triangles in the half,", Path(sys.argv[2]).stat().st_size, "bytes")
