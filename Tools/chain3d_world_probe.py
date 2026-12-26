"""Which of the 3D chain lab's worlds look poor from its camera -> Engine/chain3d_worlds.tsv (read by the app).

The lab rolls a world from three stages -- space (20 classes), fold core (22) and body (22), 9680 combinations.  Many
of them showed mostly haze (the world nearly empty round the flight) or a fine-grained carpet (a surface turning
at pixel scale everywhere: the fold cores that iterate the bodies down to dust).  For every combination this probe
casts rays like the lab's camera does: from twelve positions along 450 units of the flight path (every other one
looking as from a side window, the tube carved only near the camera; the worlds rolled round the flight axis change
along it), 8 directions each in the gazes' cone (yaw +-0.95, pitch +-0.6), each with a neighbour
5 pixels away, marched through the lab's own world (Scene2D/ChainLab3D.frag's fieldK, the world at half size, the
tube, the thinning, the near carve) exactly as the lab marches.  Per world:

  miss   share of rays that hit nothing within 30 -- the haze
  bump   share of neighbour pairs on one surface whose normals differ by more than 37 degrees -- the carpet
  dark   the largest miss share of one camera position -- a stretch of the flight in nothing but haze (the worlds
         rolled round the flight axis march to a standstill where the path comes near the axis), or a turn of the
         folds that leaves the cells empty: every position has another turn (since 24.12.2026; with one turn for all,
         worlds that were empty for half of the turn passed as full ones)

poorness = max(miss, 2.5 * bump, dark - 0.25).  Haze is depth, up to a point; crumbs are not: bump counted once until
26.12.2026 (the line 0.4 then caught 16 of 19 rolls that looked poor and moved 4 of 16 good ones, 17.10.2026), and in
films of whole visits half of the worlds it let pass were still a carpet of crumbs.  With the same rolls and twice as
strict a line there stood large shapes.  Two and a half times: a surface may turn between one pair of neighbours in six.
EffectShader keeps the lab off them (WorldLine 0.4) when it rolls one -- preferring a replacement clearly below
(WorldClear 0.3) -- or walks to one (KALEIDO_NO_WORLD_FILTER switches that off).

The whole probe is one PresetEditor --render (a 22 x 440 frame, every pixel a world; the editor's
command-line render shows no window on the screen and takes no focus).  Positions are the energy order of the classes
(the shader's pickStage), as the app's classPos().

    python Tools/chain3d_world_probe.py          (after changing ChainLab3D's world, camera or march)

The slice lab (ChainSlice3D) shows a cut through the same worlds, and what makes a cut poor is something else: a world
whose space is stretched along one direction (the hyperbolic half-space, the double helix, the log-cylindrical Droste)
draws the photo out into parallel stripes, whatever the chain does with it.  Its probe (23.12.2026) lays twelve planes
(the gazes, along the flight, each through another variant of the classes) with 16 points each through every world, takes the photo point's slope along the
picture's two directions (a pixel of a 540-line picture apart) and counts

  stripe  share of points where the photo is stretched more than 3.5 times as far one way as the other
          (over the worse half of the planes: some variants of a class twist more than others)
  fine    share of points where more than about 25 photos lie across the picture -- grain
  flat    share of points where less than a quarter of the photo does -- one tone
  crumb   how often the cut goes in or out of a body on strips of an eighth of the picture's height (24 points, sixteen
          strips on six planes; 1 = twelve times a strip) -- thin walls that a fold core repeats down to dust

slice poorness = max(1.6 * stripe, 0.8 * fine, flat, 3 * crumb), against the same line 0.4: the striped stretches looked
at by eye had stripe 0.40 .. 0.93, the good ones 0.01 .. 0.15.  Four spaces of the twenty hold nearly all the striped
worlds.  crumb (24.12.2026) came from 36 worlds measured in films of the lab: the photo's structure in the picture falls
with it (rank correlation -0.86, stripe, fine and flat did not see it), the seven worlds that were a carpet had
0.14 .. 0.25, the 26 good ones 0 .. 0.11.  28 % of the worlds lie above the line (without crumb 19 %).

    python Tools/chain3d_world_probe.py slice    (after changing ChainSlice3D's world or view -> Engine/chain3d_slices.tsv)
"""
import io
import os
import subprocess
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "Engine", "chain3d_worlds.tsv")
OUT_SLICE = os.path.join(ROOT, "Engine", "chain3d_slices.tsv")
NS, NC, NB = 20, 22, 22
POOR = 0.4

PROBE = r"""
float gXs, gXc, gXb;
// The lab's fieldD with the world's classes as arguments (fieldK) instead of the knobs.
float probeD(vec3 p)
{
    gDR = 1.0;
    float d = fieldK(p * gWorldK, gXs, gXc, gXb, 0) / gWorldK;
    float r = length(p.xy - camPathXY(p.z));
    float thin = gThin * (1.0 - smoothstep(0.0, 1.4, r));
    if (gSide > 0.0) thin *= 1.0 - gSide * smoothstep(3.0, 6.0, abs(p.z - gCam.z));
    d += thin;
    float tube = max(gTube - r, -1.0);
    if (gSide > 0.0) tube = mix(tube, -1.0, gSide * smoothstep(3.0, 6.0, abs(p.z - gCam.z)));
    return max(smaxK(d, 0.8 * tube, 0.15), 0.3 - length(p - gCam));
}
vec3 probeN(vec3 p)
{
    const vec2 e = vec2(0.0015, -0.0015);
    return normalize(e.xyy * probeD(p + e.xyy) + e.yyx * probeD(p + e.yyx) + e.yxy * probeD(p + e.yxy) + e.xxx * probeD(p + e.xxx));
}
float march(vec3 ro, vec3 rd)
{
    float t = 0.05;
    for (int i = 0; i < 100; ++i) {
        float d = probeD(ro + rd * t);
        if (abs(d) < 0.0015 * t) return t;
        t += d * 0.8;
        if (t > 30.0) break;
    }
    return -1.0;
}
void main()
{
    ivec2 ip = ivec2(gl_FragCoord.xy);
    int ci = ip.x, si = ip.y / 22, bi = ip.y - si * 22;
    if (ci >= 22 || si >= 20) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    gXs = (float(si) + 0.5) / 20.0; gXc = (float(ci) + 0.5) / 22.0; gXb = (float(bi) + 0.5) / 22.0;
    gT = 10.0; gSpread = 0.4; gMw = 0.0;
    gWorldK = 2.0; gPathAmp = 1.0 / gWorldK; gThin = 0.25; gTube = 0.45;   // as the lab's main sets them
    int nRay = 0, nMiss = 0, nSmooth = 0, nBump = 0;
    float dark = 0.0;
    for (int c = 0; c < 12; ++c) {
        vec3 ro;
        mat3 cf = camFrame(37.0 + 41.3 * float(c), ro);
        gCam = ro;
        gRot = 0.3 + 1.7 * float(c);   // every position another turn of the folds (one turn for all until 24.12.2026)
        gSide = (c % 2 == 1) ? 1.0 : 0.0;
        int cMiss = 0;
        for (int k = 0; k < 8; ++k) {
            vec2 h = hash22(vec2(float(k) * 1.37 + float(c) * 7.1, float(k) * 0.71 + 3.3));
            vec2 a = vec2((h.x * 2.0 - 1.0) * 0.95, (h.y * 2.0 - 1.0) * 0.6);
            vec3 v = normalize(vec3(sin(a.x) * cos(a.y), sin(a.y), cos(a.x) * cos(a.y)));
            vec3 v2 = normalize(v + vec3(0.004, 0.0, 0.0));
            float t1 = march(ro, cf * v), t2 = march(ro, cf * v2);
            ++nRay;
            if (t1 < 0.0) { ++nMiss; ++cMiss; }
            if (t1 > 0.0 && t2 > 0.0 && abs(t1 - t2) <= 0.25 * min(t1, t2)) {
                ++nSmooth;
                if (dot(probeN(ro + cf * v * t1), probeN(ro + cf * v2 * t2)) < 0.8) ++nBump;
            }
        }
        dark = max(dark, float(cMiss) / 8.0);
    }
    fragColor = vec4(float(nMiss) / float(nRay), float(nBump) / max(float(nSmooth), 1.0), dark, 1.0);
}
"""


SLICE_PROBE = r"""
void main()
{
    ivec2 ip = ivec2(gl_FragCoord.xy);
    int ci = ip.x, si = ip.y / 22, bi = ip.y - si * 22;
    if (ci >= 22 || si >= 20) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    float xc = (float(ci) + 0.5) / 22.0;
    gRot = 0.3; gSpread = 0.4; gMw = 0.0; gWorldK = 2.0; gPathAmp = 0.5; gThin = 0.25;   // as the lab's main sets them
    float sView = 2.0 * sliceZoom(ordco(pickStage(xc, 22))), sDz = 0.4 * sView, h = sView / 540.0;
    int n = 0, fine = 0, flatN = 0, striped[12];
    for (int c = 0; c < 12; ++c) {
        float tm = 11.0 + 47.0 * float(c);
        gT = 0.3 * tm;
        striped[c] = 0;
        // every plane another variant of the classes: how strongly a space twists is a variant's
        float xs = (float(si) + fract(0.04 + 0.0833 * float(c))) / 20.0;
        xc = (float(ci) + fract(0.21 + 0.4167 * float(c))) / 22.0;
        float xb = (float(bi) + fract(0.37 + 0.5833 * float(c))) / 22.0;
        vec3 sN, sX, sY;
        vec3 N = normalize(sliceAxis(float(c), tm)); vec3 x0 = normalize(cross(vec3(0.31, 0.83, 0.47), N)), y0 = cross(N, x0);
        float a = 0.015 * tm; sX = cos(a) * x0 + sin(a) * y0; sY = cos(a) * y0 - sin(a) * x0; sN = N;
        vec3 sc0 = vec3(0.0, 0.0, 0.25 * camFlight(gT));
        gCam = sc0 - vec3(0.0, 0.0, 6.0);
        for (int k = 0; k < 16; ++k) {
            vec2 r = hash22(vec2(float(k) * 1.37 + float(c) * 7.1, float(k) * 0.71 + 3.3));
            vec2 p = vec2((r.x - 0.5) * 1.7, r.y - 0.5);
            vec3 q = vec3(0.0); vec3 g0 = vec3(0.0);
            for (int i = 0; i < 4; ++i) {
                vec3 rd = normalize(sN + (sX * p.x + sY * p.y) * 0.25);
                q = sc0 + (sX * p.x + sY * p.y) * sView - rd + rd * (1.0 + sDz * float(i));
                gDR = 1.0;
                float d = fieldK(q * gWorldK, xs, xc, xb, 0); g0 = gP;
                if (d < 0.0) break;
            }
            fieldK((q + sX * h) * gWorldK, xs, xc, xb, 0); vec3 ju = (gP - g0) / h;
            fieldK((q + sY * h) * gWorldK, xs, xc, xb, 0); vec3 jv = (gP - g0) / h;
            float A = dot(ju, ju), B = dot(jv, jv), C = dot(ju, jv), m = 0.5 * (A + B), w = sqrt(0.25 * (A - B) * (A - B) + C * C);
            float s1 = sqrt(m + w), s2 = sqrt(max(m - w, 0.0));
            ++n;
            if (s1 * sView < 0.6) ++flatN;                 // less than a quarter of the photo over the whole picture
            else if (s1 > 3.5 * s2) ++striped[c];
            if (s1 * sView > 60.0) ++fine;
        }
    }
    // the worse half of the planes: a class whose strong variants stripe is striped half of the time it is rolled
    int stripe = 0;
    for (int k = 0; k < 6; ++k) {
        int w = 0;
        for (int c = 1; c < 12; ++c) if (striped[c] > striped[w]) w = c;
        stripe += striped[w];
        striped[w] = -1;
    }
    fragColor = vec4(float(stripe) / (0.5 * float(n)), float(fine) / float(n), float(flatN) / float(n), 1.0);
}
"""


CRUMB_PROBE = r"""
float gXs, gXc, gXb;
float cutD(vec3 p) { gDR = 1.0; return fieldK(p * gWorldK, gXs, gXc, gXb, 0) / gWorldK; }
void main()
{
    ivec2 ip = ivec2(gl_FragCoord.xy);
    int ci = ip.x, si = ip.y / 22, bi = ip.y - si * 22;
    if (ci >= 22 || si >= 20) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    gXs = (float(si) + 0.5) / 20.0; gXc = (float(ci) + 0.5) / 22.0; gXb = (float(bi) + 0.5) / 22.0;
    gRot = 0.3; gSpread = 0.4; gMw = 0.0; gWorldK = 2.0; gPathAmp = 0.5; gThin = 0.25;
    float sView = 2.0 * sliceZoom(ordco(pickStage(gXc, 22)));
    int n = 0, edges = 0;
    for (int c = 0; c < 6; ++c) {
        float tm = 11.0 + 97.0 * float(c);
        gT = 0.3 * tm; gRot = 0.3 + 1.7 * float(c);
        vec3 N = normalize(sliceAxis(float(c), tm)); vec3 x0 = normalize(cross(vec3(0.31, 0.83, 0.47), N)), y0 = cross(N, x0);
        float a = 0.015 * tm; vec3 sX = cos(a) * x0 + sin(a) * y0, sY = cos(a) * y0 - sin(a) * x0;
        vec3 sc0 = vec3(0.0, 0.0, 0.25 * camFlight(gT));
        gCam = sc0 - vec3(0.0, 0.0, 6.0);
        // sixteen strips of 24 points, 1/200 of the picture's height apart: how often the cut goes in and out of a body
        for (int k = 0; k < 16; ++k) {
            vec2 r = hash22(vec2(float(k) * 1.37 + float(c) * 7.1, float(k) * 0.71 + 3.3));
            vec2 p = vec2((r.x - 0.5) * 1.7, r.y - 0.5);
            float was = 0.0;
            for (int i = 0; i < 24; ++i) {
                vec2 pi = p + vec2(0.005 * float(i), 0.0);
                float s = step(cutD(sc0 + (sX * pi.x + sY * pi.y) * sView), 0.0);
                if (i > 0 && s != was) ++edges;
                was = s;
            }
            ++n;
        }
    }
    fragColor = vec4(float(edges) / (12.0 * float(n)), 0.0, 0.0, 1.0);
}
"""


def render(lab, probe):
    """One PresetEditor frame of the lab with the probe's main: an array [row from the bottom][column][3], 0..1."""
    src = io.open(os.path.join(ROOT, "Scene2D", lab + ".frag"), encoding="utf-8").read()
    frag = os.path.join(ROOT, "_world_probe.frag")
    io.open(frag, "w", encoding="utf-8", newline="\n").write(src[:src.rindex("void main()")] + probe)
    png = os.path.join(ROOT, "_world_probe.png")
    try:
        r = subprocess.run([os.path.join(ROOT, "PresetEditor", "build", "Release", "PresetEditor.exe"), "--render",
                            "_world_probe.frag", "CombinePlain.frag", png, "22", "440", "--time", "10"],
                           cwd=os.path.join(ROOT, "Release"), capture_output=True, text=True, timeout=600)
        if "OK" not in r.stdout + r.stderr:
            sys.exit("probe shader failed:\n" + r.stdout[-2000:] + r.stderr[-2000:])
        return np.asarray(Image.open(png).convert("RGB")).astype(float)[::-1] / 255.0   # gl_FragCoord.y from the bottom
    finally:
        for f in (frag, png):
            if os.path.exists(f):
                os.remove(f)


def write(out, im, head, poorness):
    """Every world's row (positions, poorness, the measures: im's channels) under the header."""
    rows, poor = [], 0
    for si in range(NS):
        for ci in range(NC):
            for bi in range(NB):
                m = im[si * NB + bi, ci]
                p = poorness(*m)
                poor += p > POOR
                rows.append("\t".join(["%d" % v for v in (si, ci, bi)] + ["%.3f" % v for v in (p, *m)]))
    io.open(out, "w", encoding="utf-8", newline="\n").write("\n".join(head + rows) + "\n")
    print("%d worlds, %d poor (%.0f %%) -> %s" % (len(rows), poor, 100.0 * poor / len(rows), out))


def main():
    if sys.argv[1:] == ["slice"]:
        im = np.dstack([render("ChainSlice3D", SLICE_PROBE), render("ChainSlice3D", CRUMB_PROBE)[..., :1]])
        write(OUT_SLICE, im,
              ["# The slice lab's worlds as its cut shows them (Tools/chain3d_world_probe.py slice; read by EffectShader).",
               "# space core body (positions in the energy order), poorness = max(1.6 stripe, 0.8 fine, flat, 3 crumb)",
               "# (poor above %.2f), stripe (share of the cut where the photo is stretched 3.5 times as far one way as the"
               % POOR,
               "# other), fine (share with more than 25 photos across the picture), flat (share with less than a quarter of",
               "# one), crumb (how often the cut goes in and out of a body within an eighth of the picture's height)."],
              lambda stripe, fine, flat, crumb: max(1.6 * stripe, 0.8 * fine, flat, 3.0 * crumb))
        return
    write(OUT, render("ChainLab3D", PROBE),
          ["# The 3D chain lab's worlds as its camera sees them (Tools/chain3d_world_probe.py; read by EffectShader).",
           "# space core body (positions in the energy order), poorness = max(miss, 2.5 bump, dark - 0.25) (poor above"
           " %.2f)," % POOR,
           "# miss (share of rays into the haze), bump (share of neighbour pixels whose surface turns more than 37",
           "# degrees), dark (the largest miss share of one camera position)."],
          lambda miss, bump, dark: max(miss, 2.5 * bump, dark - 0.25))


if __name__ == "__main__":
    main()
