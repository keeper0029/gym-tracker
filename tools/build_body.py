"""Builds body.bin from BodyParts3D (CC BY 4.0, The Database Center for Life Science).

  pip install numpy trimesh fast-simplification
  python3 tools/build_body.py <folder> body.bin

<folder> holds, from https://dbarchive.biosciencedbc.jp/data/bodyparts3d/ :
  o/   the .obj files of LATEST/isa_BP3D_4.0_obj_99.zip     isa_element_parts.txt, partof_element_parts.txt
  o3/  the .obj files of 20110915/BodyParts3D_3.0_obj_99.zip   parts_list_e.txt saved as pl20110915.txt
Release 4.0 has no lats or abs, so those two come from release 3.0 of the same body.
"""
import re
import sys
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh

from pack_body import pack

SIDE = r"(left |right )"
# part id: (share of the triangles, patterns for names in release 4.0, patterns for release 3.0)
PARTS = {
    "chest": (2200, [r".* part of S pectoralis major"], []),
    "frontDelt": (900, [r"clavicular part of S deltoid"], []),
    "sideDelt": (900, [r"acromial part of S deltoid"], []),
    "rearDelt": (900, [r"spinal part of S deltoid"], []),
    "biceps": (1800, [r"(long|short) head of S biceps brachii", r"S brachialis"], []),
    "triceps": (1800, [r"(long|lateral|medial) head of S triceps brachii", r"S anconeus"], []),
    "forearms": (4200, [r"S brachioradialis", r"S (extensor|flexor) carpi .*", r"S extensor digitorum", r"S extensor digiti minimi",
                        r"S flexor digitorum (superficialis|profundus)", r"S palmaris longus", r".*S pronator teres",
                        r"S (abductor|extensor|flexor) pollicis longus", r"S extensor pollicis brevis"], []),
    "lats": (2400, [r"S teres major"], [r"S latissimus dorsi"]),
    "upperBack": (2400, [r"(transverse|ascending) part of S trapezius", r"S rhomboid (major|minor)", r"S infraspinatus muscle", r"S teres minor"], []),
    "traps": (1000, [r"descending part of S trapezius"], []),
    "lowerBack": (1800, [r"S iliocostalis (lumborum|thoracis)", r"S longissimus thoracis", r"S spinalis thoracis"], []),
    "abs": (2000, [], [r"S rectus abdominis"]),
    "obliques": (2200, [r"S external oblique"], []),
    "glutes": (1600, [r"S gluteus maximus"], []),
    "sideGlutes": (1200, [r"S gluteus (medius|minimus)", r"S tensor fasciae latae"], []),
    "quads": (2600, [r"S rectus femoris", r"S vastus (lateralis|medialis|intermedius)"], []),
    "hamstrings": (2000, [r"(long|short) head of S biceps femoris", r"S semi(tendinosus|membranosus)"], []),
    "adductors": (1800, [r"S adductor (longus|brevis|magnus)", r"S gracilis", r"S pectineus"], []),
    "calves": (2000, [r"(lateral|medial) head of S gastrocnemius", r"S soleus"], []),
}
BASE_MUSCLES = (3600, [r"S sartorius", r"S tibialis anterior", r"S fibularis (longus|brevis)", r"S extensor digitorum longus",
                       r"S serratus anterior", r"S sternocleidomastoid", r"S coracobrachialis",
                       r"S omohyoid", r"S splenius capitis", r"S semispinalis capitis", r"S scalenus .*", r"S sternohyoid"], [])
# Bones fill the gaps, so you don't see the back muscles through the chest
BONES = (6000, [r"sternum", r"rib", r"costal cartilage", r"thoracic vertebra", r"lumbar vertebra", r"hip bone", r"sacrum",
                r"scapula", r"clavicle", r"humerus", r"femur", r"patella", r"tibia", r"fibula"], [])
SKIN_TRIS = 7000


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


def slim(v, f, tris):
    if len(f) > tris:
        v, f = fast_simplification.simplify(v.astype(np.float32), f, target_reduction=1 - tris / len(f))
    m = trimesh.Trimesh(v, f, process=True)
    return np.asarray(m.vertices), np.nan_to_num(np.asarray(m.vertex_normals)), np.asarray(m.faces)


def group(files, tris, cut=None):
    got = [cut(*load(p)) if cut else load(p) for p in files]
    area = [trimesh.Trimesh(v, f, process=False).area for v, f in got]
    return [slim(v, f, max(60, int(tris * a / sum(area)))) for (v, f), a in zip(got, area)]


def trim_chest(v, f):
    """Drop the strands of the chest that run on down behind the ribs' edge and poke through as specks."""
    f = f[v[f].mean(1)[:, 1] > CHEST_LOW]
    used, f = np.unique(f, return_inverse=True)
    return v[used], f.reshape(-1, 3)


def filler():
    """Dark blobs inside the belly and hips, so the thin gaps between muscles don't show the back."""
    for at, r in [((0, 1.0, .10), (.105, .19, .045)), ((0, .84, .08), (.075, .06, .035))]:
        ball = trimesh.creation.icosphere(2)
        n = ball.vertices / r
        yield ball.vertices * r + at, n / np.linalg.norm(n, axis=1)[:, None], ball.faces


def uncover_abs(v, f):
    """The obliques end in a thin sheet that hides the abs. Cut it off where the abs begin."""
    c = v[f].mean(1)
    f = f[(np.abs(c[:, 0]) > ABS_EDGE) | (c[:, 2] < .10)]
    used, f = np.unique(f, return_inverse=True)
    return v[used], f.reshape(-1, 3)


def skin_ends(root, v4):
    """Head, hands and feet only, cut from the skin where the muscles stop."""
    (path,) = v4["skin"]
    v, f = load(path)
    c = v[f].mean(1)
    keep = (c[:, 1] > HEAD) | (c[:, 1] < FEET) | ((np.abs(c[:, 0]) > .2) & (c[:, 1] < HANDS))
    f = f[keep]
    used, f = np.unique(f, return_inverse=True)
    return slim(v[used], f.reshape(-1, 3), SKIN_TRIS)


HEAD, HANDS, FEET = 1.40, .78, .06      # heights in meters
ABS_EDGE = .074                         # meters from the middle
CHEST_LOW = 1.15
CUTS = {"obliques": uncover_abs, "chest": trim_chest}

if __name__ == "__main__":
    root = Path(sys.argv[1])
    v4, v3 = names(root)
    parts = []
    for pid, (tris, p4, p3) in [*PARTS.items(), ("base", BASE_MUSCLES), ("base", BONES)]:
        meshes = group(find(v4, p4) + find(v3, p3), tris, CUTS.get(pid))
        parts += [(pid, *m) for m in meshes]
        b = np.vstack([m[0] for m in meshes])
        print(f"{pid:10} {len(meshes):3} meshes {sum(len(m[2]) for m in meshes):6} tris  {b.min(0).round(2)} {b.max(0).round(2)}")
    parts += [("base", *m) for m in filler()]
    parts.append(("base", *skin_ends(root, v4)))
    mid = np.array([0, np.mean([min(p[1][:, 1].min() for p in parts), max(p[1][:, 1].max() for p in parts)]),
                    np.median(np.vstack([p[1] for p in parts])[:, 2])])
    pack([(i, v - mid, n, f) for i, v, n, f in parts], sys.argv[2])
    print("bytes", Path(sys.argv[2]).stat().st_size)
