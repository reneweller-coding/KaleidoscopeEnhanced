# -*- coding: utf-8 -*-
"""Jumps in a rendered clip: frames whose change against the previous frame stands out of its neighbourhood.

Per frame the mean absolute difference to the previous one (grey, 320x180).  A spike is a difference of more than
4 times the median of the 30 frames around it (and above a floor of 0.5/255): one frame that changes much more than
the motion around it -- what a jump of the geometry looks like.
"""
import subprocess
import sys

import numpy as np

W, H = 320, 180
for path in sys.argv[1:]:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", "scale=%d:%d,format=gray" % (W, H), "-f",
                          "rawvideo", "-"], capture_output=True).stdout
    f = np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.float32)
    d = np.abs(f[1:] - f[:-1]).mean(axis=(1, 2))
    spikes = []
    for i in range(len(d)):
        a, b = max(0, i - 15), min(len(d), i + 16)
        med = float(np.median(np.concatenate([d[a:i], d[i + 1:b]])))
        if d[i] > 0.5 and d[i] > 4.0 * max(med, 0.05):
            spikes.append((i + 1, float(d[i]), med))
    print("%s: %d frames, median change %.3f, spikes %d" % (path.replace("\\", "/").rsplit("/", 1)[-1], len(f),
                                                            float(np.median(d)), len(spikes)))
    for i, v, m in spikes[:12]:
        print("    frame %4d (t %.2f s): %.2f against %.2f around it (x%.0f)" % (i, i / 30.0, v, m, v / max(m, 0.05)))
