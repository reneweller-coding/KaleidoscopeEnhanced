//@doc
 * @brief KALEIDO CHORD GLASS: the harmony as a leaded window.  Twelve panes stand between the mirrors, one
 * for every pitch class, each cut from a place of the photo of its own, in the order of fifths: what
 * sounds well together lies side by side.  A pane grows and lights up while its note sounds, and pushes its
 * neighbours back; the others go dark.  So every chord is a star of its own, and when the chord changes the
 * light walks through the lead from pane to pane into the next one.  Every pane is thick glass with a
 * ground border, in which the photo stands a little shifted and a lamp that goes round is caught.
 *
 * Audio Reactivity (structure, not only light):
 *   audioChromaSlow -> the size and the light of each pane and the glow round it (the harmony over about a second: the raw
 *                     one turns within a few frames, and the whole window jumped with it)
 *   audioPhase     -> the panes wander round behind the mirrors (integrated)
 *   sceneAdvance   -> the photo turns in every pane (integrated)
 *   audioKick      -> a gleam runs over the lead
 *   voiceP         -> the voices' roles behind the mirrors (mirrorVoices()): kick, snare, hi-hat, melody,
 *                     stereo, build-up and bar phase each light a part of the chamber; 0 = none
 *
 * Knobs: tubeP (which mirrors), cellP (how large the pattern is), pieceP (how much of the photo is in a
 * pane), leadP (thin or thick lead), cutP (how broad the ground border is), hueP.  Distinct from
 * ChromaRoseWindow and ChromaKaleidoscope, whose twelve fields stand round a wheel and hold a colour instead of the photo.
//@params tubeP cellP pieceP leadP cutP
//@audio audioChromaSlow[12] audioKick
//@body
/** How many panes there are: one for each pitch class. */
const int Notes = 12;
/** The panes: the middle, the square of the radius with which it pushes, and how much it sounds. */
vec4 gPane[Notes];

/**  Between the mirrors: where a place on the screen lies there.
 *
 * @param r     The ray. (in)
 * @param tube  Which mirrors: 0..2 the three triangles, 3..5 two mirrors. (in)
 * @param d     The triangle's size. (in)
 *
 * @return
 *   The ray between the mirrors.
 **/
vec4 mirrorsAt(vec4 r, int tube, float d)
{
    return tube < 3 ? mirrorTriangle(r, tube, d) : mirrorWedge(r, tube == 3 ? 5.0 : tube == 4 ? 6.0 : 8.0);
}

void main()
{
    vec2 p = rot2(0.007 * sceneTime) * screenP();
    float corner = 0.5 * length(vec2(resolution.x / resolution.y, 1.0)), d = mix(0.46, 0.74, cellP), px = 1.0 / resolution.y;
    int tube = int(min(floor(6.0 * tubeP), 5.0));
    vec3 axis = tube < 3 ? mirrorAxis(tube, d) : corner * vec3(0.5, 0.2, 0.56), mean = mirrorMean();
    vec4 r = mirrorsAt(mirrorRay(p), tube, d);
    float top = 0.05, way = 0.021 * sceneTime + 0.10 * audioPhase;
    for (int i = 0; i < Notes; ++i) top = max(top, audioChromaSlow[i]);
    for (int i = 0; i < Notes; ++i) {
        float a = 0.5235988 * float(i) + way, on = smoothstep(0.12, 0.85, audioChromaSlow[(7 * i) % 12] / (top + 0.03));
        vec2 c = axis.xy + axis.z * (0.60 + 0.30 * cos(3.0 * a - 1.7 * way + 0.6)) * vec2(cos(a), sin(a));
        gPane[i] = vec4(mirrorsAt(mirrorRay(c), tube, d).xy, 0.075 * axis.z * axis.z * on, on);
    }
    // the pane we are in, and how far its lead is: the borders of a power diagram, rounded in the corners
    int at = 0;
    float best = 1e9;
    for (int i = 0; i < Notes; ++i) {
        vec2 q = r.xy - gPane[i].xy;
        float e = dot(q, q) - gPane[i].z;
        if (e < best) { best = e; at = i; }
    }
    float soft = 0.032 * axis.z, sum = 0.0;
    vec2 lean = vec2(0.0);
    vec3 aura = vec3(0.0);
    float k = mirrorPiece(0.5 * axis.z, mix(0.15, 0.75, pieceP));
    for (int i = 0; i < Notes; ++i) {
        vec2 q = r.xy - gPane[i].xy;
        if (gPane[i].w > 0.04) {
            vec2 h = vec2(hash21(vec2(float(i), 3.7)), hash21(vec2(float(i), 8.1)));
            vec3 c = imgLod(0.5 + (0.495 - k) * sin(40.0 * h + 0.013 * sceneTime), 6.5);
            aura += c * c / max(luma(c), 0.08) * (gPane[i].w - 0.04) * exp(-dot(q, q) / (0.10 * axis.z * axis.z));
        }
        if (i == at) continue;
        vec2 b = gPane[i].xy - gPane[at].xy;
        float l = max(length(b), 1e-4), f = exp(-0.5 * (dot(q, q) - gPane[i].z - best) / (l * soft));
        sum += f;
        lean += f * b / l;
    }
    float e = -soft * log(max(sum, 1e-6)), on = gPane[at].w, lead = mix(0.0035, 0.0080, leadP), cut = axis.z * mix(0.03, 0.09, cutP), px1 = 0.8 * px;
    lean /= max(sum, 1e-6);
    float facet = smoothstep(px1, -px1, e - lead - cut), lamp = dot(lean, vec2(cos(0.13 * sceneTime), sin(0.13 * sceneTime)));
    vec2 h = vec2(hash21(vec2(float(at), 3.7)), hash21(vec2(float(at), 8.1)));
    vec4 u = mirrorChamber(vec4(r.xy - gPane[at].xy + 0.9 * cut * facet * lean, r.z, r.w), vec3(0.0, 0.0, 0.5 * axis.z), k, 6.2831853 * h.x + 0.03 * sceneTime * (h.y > 0.5 ? 1.0 : -1.0) + 0.5 * sceneAdvance, 40.0 * h + 0.013 * sceneTime);
    vec3 glass = mirrorShine(mirrorPhoto(u, mean), mean);
    glass *= mix(vec3(1.0), 1.6 * glass / max(max(glass.r, max(glass.g, glass.b)), 0.08), 0.35);
    vec3 col = glass * mix(0.22, 1.20, on) * (1.0 + facet * (0.45 * lamp - 0.12)) + aura * facet * 0.30 * pow(max(lamp, 0.0), 3.0);
    // the lead, a round bar in the light of the panes beside it
    float bar = smoothstep(px, -px, e - lead), round_ = sqrt(max(1.0 - pow(e / lead, 2.0), 0.0));
    vec3 metal = (vec3(0.05) + 0.5 * aura * (0.4 + 0.6 * clamp(audioKick, 0.0, 1.0))) * (0.35 + 0.65 * round_);
    col = mix(col, metal, bar);
    col += 0.20 * aura;
    col /= 1.0 + 0.35 * max(luma(col) - 0.55, 0.0);
    finish(mirrorVoices(col, r, axis, axis.z));
}
