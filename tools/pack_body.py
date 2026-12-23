"""Writes body.bin, the format body3d.js reads. Units: about 1.8 tall, Y up, facing +Z, centered on 0."""
import json, struct
import numpy as np


# Where to look from, in degrees: 0 = front, 90 = the body's left side, 180 = back
VIEW = {"chest": 15, "frontDelt": 30, "sideDelt": 80, "rearDelt": 145, "biceps": 25, "triceps": 150, "forearms": 40, "lats": 150,
        "upperBack": 180, "traps": 180, "lowerBack": 180, "abs": 0, "obliques": 50, "glutes": 165, "sideGlutes": 100, "quads": 20,
        "hamstrings": 180, "adductors": -5, "calves": 165}


def pack(parts, path):
    """parts: list of (part id, vertices Nx3, unit normals Nx3, faces Mx3). Ids with a focus entry are tappable."""
    ids = list(dict.fromkeys(p[0] for p in parts))
    every = np.vstack([p[1] for p in parts])
    lo, hi = every.min(0), every.max(0)
    mid, size = (lo + hi) / 2, (hi - lo) / 2 / 32767
    pos, nor, idx, focus, at = [], [], [], {}, 0
    for pid, v, n, f in parts:
        q = np.round((v - mid) / size)
        pos.append(np.column_stack([q, np.full(len(v), ids.index(pid))]).astype("<i2"))
        nor.append(np.column_stack([np.round(n * 127), np.zeros(len(v))]).astype("i1"))
        idx.append((f + at).astype("<u2"))
        at += len(v)
    for pid in ids:
        if pid == "base":
            continue
        # Camera target: the +X side of a paired muscle, seen from its VIEW angle
        v = np.vstack([p[1] for p in parts if p[0] == pid])
        keep = v[:, 0] > 0
        c = (v[keep].min(0) + v[keep].max(0)) / 2
        turn = np.radians(VIEW.get(pid, 0))
        focus[pid] = {"at": [round(float(x), 3) for x in c], "dir": [round(float(np.sin(turn)), 3), 0, round(float(np.cos(turn)), 3)],
                      "r": round(float(np.linalg.norm(v[keep].max(0) - v[keep].min(0)) / 2), 3)}
    assert at < 65536, "too many points for 16-bit indices"
    head = json.dumps({"verts": at, "tris": int(sum(map(len, idx))), "mid": mid.tolist(), "size": size.tolist(),
                       "height": float(hi[1] - lo[1]), "width": float(hi[0] - lo[0]), "parts": ids, "focus": focus}).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as out:
        out.write(struct.pack("<I", len(head)) + head)
        for block in (*pos, *nor, *idx):
            out.write(block.tobytes())
