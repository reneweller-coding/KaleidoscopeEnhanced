//@doc
 * @brief KALEIDO STAR GLASS: three straight cuts through the object chamber, and the mirrors make stars of
 * them.  The chamber's glass is cut along three lines that turn and slide slowly; each of the four panes
 * shows a part of the photo of its own, and the panes turn against each other.  A line that meets a mirror
 * at an angle is thrown back at the same angle, so in the field of reflections the cuts close to stars of
 * six, eight or twelve points, to rings of kites, hexagons and strapwork, as in the tilings of Isfahan and
 * Granada -- and while the cuts move, the points grow, the stars open to rosettes, touch and hand their
 * corners on to each other.  Every line of the figure is straight and every corner exact, whatever the cuts
 * do; the lead between the panes is thin, with a bevel of light along it.
 *
 * Audio Reactivity (structure, not only light):
 *   sceneAdvance     -> the cuts turn and slide: the stars open and close (integrated)
 *   audioPhase       -> the photo turns in the panes, neighbours against each other (integrated)
 *   audioHarmAdvance -> chord changes carry the panes on to other parts of the photo (integrated)
 *   audioBassSlow, audioMidSlow, audioHighSlow ->
 *                        the light of the panes, a register for each
 *   voiceP           -> the voices' roles behind the mirrors (mirrorVoices()), so that every star shows
 *                       them: kick, snare, hi-hat, melody, stereo, build-up and bar phase each light a part
 *                       of the chamber; 0 = none
 *
 * Knobs: tubeP (the triangle: stars of six, of eight or of twelve), cellP (their size), cutP (where the
 * cuts begin), pieceP (how much of the photo a pane shows), leadP (how wide the lead is), secondP (above
 * two thirds one pane shows the second photo), hueP.  Distinct from TextureGirihChambers, whose star tiling
 * is drawn and fixed.
//@params tubeP cellP cutP pieceP leadP secondP
//@audio audioHarmAdvance audioBassSlow audioMidSlow audioHighSlow
//@body
/**  How far a place lies in front of a cut.
 *
 * @param q  The place in the chamber, a disc of radius 1. (in)
 * @param a  The cut's angle. (in)
 * @param b  How far it lies from the middle. (in)
 *
 * @return
 *   The distance, negative behind the cut.
 **/
float cutAt(vec2 q, float a, float b) { return dot(q, vec2(cos(a), sin(a))) - b; }

void main()
{
    vec2 p = screenP();
    int tube = int(min(floor(3.0 * tubeP), 2.0));
    float d = mix(0.27, 0.44, cellP) * (tube == 1 ? 0.85 : 1.0);
    vec4 r = mirrorMove(mirrorRay(p), 1.0, 0.009 * sceneTime, vec2(0.0));
    r = mirrorTriangle(r, tube, d);
    vec3 axis = mirrorAxis(tube, d), mean = mirrorMean();
    vec2 q = (r.xy - axis.xy) / axis.z;
    float s = 0.050 * sceneTime + 0.7 * sceneAdvance + 6.2831853 * cutP;
    float e1 = cutAt(q, 0.3 + 0.9 * sin(s), 0.22 * sin(0.83 * s + 0.5));
    float e2 = cutAt(q, 2.2 + 0.8 * sin(0.73 * s + 1.0), 0.22 * sin(0.91 * s + 2.5));
    float e3 = cutAt(q, 4.1 + 0.9 * sin(0.61 * s + 3.0), 0.22 * sin(0.77 * s + 4.5));
    // the first cut goes right through, the other two each through one of its halves
    int pane = e1 > 0.0 ? (e2 > 0.0 ? 0 : 1) : (e3 > 0.0 ? 2 : 3);
    float e = axis.z * min(abs(e1), e1 > 0.0 ? abs(e2) : abs(e3)), k = float(pane);
    float turn = (pane == 0 || pane == 2 ? 1.0 : -1.0) * (0.03 * sceneTime + 0.18 * audioPhase) + 1.7 * k;
    vec2 wander = vec2(0.021, 0.017) * sceneTime + 0.35 * audioHarmAdvance + 6.28 * vec2(cellP, cutP);
    float piece = mirrorPiece(axis.z, pieceP);
    // one light for all the panes: exposed for what the four of them show
    vec3 seen = vec3(0.0);
    for (int i = 0; i < 4; ++i) seen += 0.25 * mirrorGlance(piece, wander + vec2(2.3, 1.3) * float(i));
    mean = mix(mean, seen, 0.7);
    vec4 u = mirrorChamber(r, axis, piece, turn, wander + vec2(2.3, 1.3) * k);
    vec3 col = pane == 1 && secondP > 0.667 ? mirrorOther(u) : mirrorShine(mirrorPhoto(u, mean), mean);
    float voice = pane == 0 ? audioMidSlow : pane == 1 ? audioHighSlow : pane == 2 ? audioBassSlow : 0.5 * (audioBassSlow + audioMidSlow);
    col *= mix(0.70, 1.12, clamp(voice, 0.0, 1.0));
    float lead = mix(0.0016, 0.0045, leadP);
    col *= (1.0 + 0.45 * exp(-max(e - lead, 0.0) / 0.009)) * (1.0 - 0.92 * mirrorLine(r, e, lead));
    finish(mirrorVoices(col, r, axis, axis.z));
}
