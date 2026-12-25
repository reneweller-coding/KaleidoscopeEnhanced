# -*- coding: utf-8 -*-
"""A kaleidoscope or mush?  How well a picture repeats under its own best symmetry, and how finely it is drawn.

    python Tools/picture_symmetry.py [--out TABLE.tsv] FILE | FOLDER | @LIST ...

Three numbers per picture, best looked at together:
  symm   the largest correlation of the picture with one of its images: over every reflection (any axis), the turns by a
         half to a twelfth (any centre) and the shifts, on what of both lies in the frame (at least 42 % of it), measured
         on the structure between two scales with the contrast evened out.  An exact kaleidoscope of straight mirrors has
         0.95 and more, a photo or a warp 0.2 to 0.4.  Round mirrors turn a figure inside out instead of moving it: they
         count only as far as straight axes run between them.
  fine   the contrast of the finest drawing against that of the whole picture: a photo that is stretched, magnified or
         read too coarsely loses it.
  score  a line through both, laid between the 16 beautiful and 38 mushy stills of the 2D lab's mirror chains that were
         judged by eye on 25.12.2026 (above 0: a kaleidoscope).

What this cannot see is whether the motif is worth it: a wallpaper of empty paper is as symmetric as one of petals.  See
docs/engine-internals.md, "real kaleidoscopes"."""
import glob, io, math, os, sys
import numpy as np
from PIL import Image
from scipy import fft, ndimage

W, H = 240, 135                              # the grid of the correlation
SHARE = 0.42                                 # the least overlap of the picture and its image
RULE = (4.0, 9.0, -5.3)                      # score = RULE[0] * symm + RULE[1] * fine + RULE[2]


def structure(rgb):
    """The drawing between two scales, its local contrast evened out half way."""
    g = np.stack([ndimage.gaussian_filter(rgb[..., c], 1.2, mode="nearest") - ndimage.gaussian_filter(rgb[..., c], 12.0, mode="nearest")
                  for c in range(3)], -1)
    local = np.sqrt(ndimage.gaussian_filter((g * g).sum(-1), 18.0, mode="nearest"))
    return (g / (local[..., None] + 0.35 * local.mean() + 1e-4)).astype(np.float32)


class Images:
    """Compares a picture with its turned and mirrored images, every shift at once."""

    def __init__(self, g):
        self.g, (self.h, self.w) = g, g.shape[:2]
        self.n = int(math.ceil(math.hypot(self.h, self.w)))                 # a turned image fits whole into this square
        self.size = (fft.next_fast_len(self.h + self.n, True), fft.next_fast_len(self.w + self.n, True))
        self.spec = [self.to(g[..., c]) for c in range(3)]
        self.power, self.mask = self.to((g * g).sum(-1)), self.to(np.ones((self.h, self.w), np.float32))

    def to(self, x):
        return fft.rfft2(x, self.size, workers=1)

    def back(self, x):
        return fft.irfft2(x, self.size, workers=1)

    def best(self, angle, mirrored, least=0.0):
        """The best correlation with the image turned by angle (after a flip); shifts shorter than least do not count."""
        y, x = np.mgrid[0:self.n, 0:self.n].astype(np.float32) - (self.n - 1) / 2
        c, s = math.cos(angle), math.sin(angle)
        u, v = c * x + s * y + (self.w - 1) / 2, (-1 if mirrored else 1) * (c * y - s * x) + (self.h - 1) / 2
        inside = ((u >= 0) & (u <= self.w - 1) & (v >= 0) & (v <= self.h - 1)).astype(np.float32)
        im = np.stack([ndimage.map_coordinates(self.g[..., k], [v, u], order=1) * inside for k in range(3)], -1)
        both = self.back(sum(self.spec[k] * np.conj(self.to(im[..., k])) for k in range(3)))
        m = np.conj(self.to(inside))
        shared = self.back(self.mask * m)
        a, b = self.back(self.power * m), self.back(self.mask * np.conj(self.to((im * im).sum(-1))))
        r = np.where(shared > SHARE * self.h * self.w, both / np.sqrt(np.maximum(a * b, 1e-6)), -1.0)
        if least > 0.0:
            far = [((np.arange(k) + (self.n - e) / 2 + k / 2) % k) - k / 2 for k, e in zip(self.size, (self.h, self.w))]
            r[np.hypot(far[0][:, None], far[1][None]) < least] = -1.0
        return float(r.max())


def symmetry(rgb):
    """(the best correlation, its kind, the axis' angle in degrees or the n of the 1/n turn) of a picture of 2 W x 2 H."""
    im = Images(structure(0.25 * (rgb[::2, ::2] + rgb[1::2, ::2] + rgb[::2, 1::2] + rgb[1::2, 1::2])))
    axes = sorted(((im.best(math.radians(6.0 * k), True), 3.0 * k) for k in range(60)), reverse=True)[:4]
    axes += [(im.best(math.radians(2.0 * (a + d)), True), a + d) for _, a in axes for d in (-1.0, -0.5, 0.5, 1.0)]
    found = [max(axes) + ("mirror",), (im.best(0.0, False, 0.13 * H), 0.0, "shift")]
    found += [(im.best(2.0 * math.pi / n, False), float(n), "turn") for n in (2, 3, 4, 5, 6, 7, 8, 9, 10, 12)]
    r, what, kind = max(found)
    return r, kind, what


def fineness(grey):
    """The contrast of the finest drawing against that of the whole, on 480 x 270."""
    d = ndimage.gaussian_filter(grey, 0.7) - ndimage.gaussian_filter(grey, 2.5)
    return float(np.sqrt(ndimage.gaussian_filter(d * d, 8.0)).mean() / (grey.std() + 1e-3))


def main():
    args, out = sys.argv[1:], None
    if args[:1] == ["--out"]:
        out, args = io.open(args[1], "w", encoding="utf-8"), args[2:]
    if not args:
        raise SystemExit(__doc__)
    files = []
    for a in args:
        if a.startswith("@"):
            files += [l.strip() for l in io.open(a[1:], encoding="utf-8") if l.strip()]
        elif os.path.isdir(a):
            files += sorted(f for e in ("jpg", "png") for f in glob.glob(os.path.join(a, "*." + e)))
        else:
            files.append(a)
    for f in files:
        im = Image.open(f).convert("RGB").resize((2 * W, 2 * H), Image.LANCZOS)
        r, kind, what = symmetry(np.asarray(im, np.float32) / 255.0)
        q = fineness(np.asarray(im.convert("L"), np.float32) / 255.0)
        line = "%s\t%.3f\t%.3f\t%+.2f\t%s %g" % (os.path.basename(f), r, q, RULE[0] * r + RULE[1] * q + RULE[2], kind, what)
        print(line, flush=True)
        if out:
            out.write(line + "\n")


if __name__ == "__main__":
    main()
