"""Writes body2.bin, the format body3d.js reads. Units: about 1.8 tall, Y up, facing +Z, centered on 0."""
import json, struct
import numpy as np


# Where to look from, in degrees: 0 = front, 90 = the body's left side, 180 = back
VIEW = {"chest": 15, "frontDelt": 30, "sideDelt": 80, "rearDelt": 145, "biceps": 25, "triceps": 150, "forearms": 40, "lats": 150,
        "upperBack": 180, "traps": 180, "lowerBack": 180, "abs": 0, "obliques": 50, "glutes": 165, "sideGlutes": 100, "quads": 20,
        "hamstrings": 180, "adductors": -5, "calves": 165}


def pack(ids, v, n, f, part, ao, edge, path):
    """Half a body (x >= 0); the viewer mirrors it. v in meters, n unit normals, f triangles, part = index into ids per point,
    ao = 0..1 how open to the light, edge = mm to the nearest border between two muscles, 8 at most."""
    hi, lo = v.max(0), v.min(0)
    lo[0] = -hi[0]
    mid, size = (lo + hi) / 2, (hi - lo) / 2 / 32767
    pos = np.column_stack([np.round((v - mid) / size), part * 256 + np.round(np.clip(edge / 8, 0, 1) * 255)]).astype("<i2")
    nor = np.round(np.column_stack([n, ao]) * 127).astype("i1")
    focus = {}
    for i, pid in enumerate(ids):
        if pid == "base":
            continue
        # Camera target: the +X side of a paired muscle, seen from its VIEW angle
        p = v[part == i]
        c, turn = (p.min(0) + p.max(0)) / 2, np.radians(VIEW.get(pid, 0))
        focus[pid] = {"at": [round(float(x), 3) for x in c], "dir": [round(float(np.sin(turn)), 3), 0, round(float(np.cos(turn)), 3)],
                      "r": round(float(np.linalg.norm(p.max(0) - p.min(0)) / 2), 3)}
    assert len(v) < 32768, "too many points: both halves must fit 16-bit indices"
    head = json.dumps({"verts": len(v), "tris": len(f), "mid": mid.tolist(), "size": size.tolist(), "height": float(hi[1] - lo[1]),
                       "width": float(hi[0] - lo[0]), "parts": ids, "focus": focus}).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as out:
        out.write(struct.pack("<I", len(head)) + head)
        for block in (pos, nor, f.astype("<u2")):
            out.write(block.tobytes())
