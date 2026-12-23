"""Writes body.bin, the format body3d.js reads. Units: about 1.8 tall, Y up, facing +Z, centered on 0."""
import json, struct
import numpy as np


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
        idx.append((f + at).astype("<u4"))
        at += len(v)
    for pid in ids:
        if pid == "base":
            continue
        # Camera target: the +X side of a paired muscle, seen along its area-weighted outward direction
        v = np.vstack([p[1] for p in parts if p[0] == pid])
        n = np.vstack([p[2] for p in parts if p[0] == pid])
        keep = v[:, 0] > 0
        c = (v[keep].min(0) + v[keep].max(0)) / 2
        out = n[keep][(n[keep] * (v[keep] - [np.median(v[keep, 0]) * .5, 0, 0])).sum(1) > 0].mean(0)
        focus[pid] = {"at": [round(float(x), 3) for x in c], "dir": [round(float(x), 3) for x in out],
                      "r": round(float(np.linalg.norm(v[keep].max(0) - v[keep].min(0)) / 2), 3)}
    head = json.dumps({"verts": at, "tris": int(sum(map(len, idx))), "mid": mid.tolist(), "size": size.tolist(),
                       "height": float(hi[1] - lo[1]), "width": float(hi[0] - lo[0]), "parts": ids, "focus": focus}).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as out:
        out.write(struct.pack("<I", len(head)) + head)
        for block in (*pos, *nor, *idx):
            out.write(block.tobytes())
