//@doc
 * @brief BUILD UP FUNNEL RELEASE: as the tension of a build-up rises the photo is drawn into a funnel that winds tighter and tighter, the centre dark and deep; at the drop the funnel opens softly
 * into a flower whose petals spread outward and fade back to the plain photo.  Only the slow tension curve and the drop's own decay drive it, no raw signal.
 *
 * Audio Reactivity (structure, not only light):
 *   audioBuildUp    -> the funnel: how deep, how tightly wound
 *   audioDrop       -> the release: the flower of petals lights up and fades (light; a twentieth of it shape)
 *   audioAdvance    -> the winding rocks to and fro while the tension holds (integrated)
 *
 * Knobs: petalP (the number of petals of the release), hueP.
//@params petalP
//@audio audioBuildUp audioDrop
//@body
void main()
{
    vec2 p = screenP();
    float r = length(p) + 0.0005, a = atan(p.y, p.x);
    float T = clamp(audioBuildUp, 0.0, 1.0), D = clamp(audioDrop, 0.0, 1.0);
    float k = floor(4.0 + 4.0 * clamp(petalP, 0.0, 1.0));
    // The winding follows the tension through an S (no pace at its start: the tension itself rises at once where
    // a build-up begins) and goes half as far as it did: at 2.4 and 3.0 the whole frame wound by three radians
    // within half a second of a snare roll's start -- six jumps on the bench with the event piece, 03.12.2026.
    // And it stays in the middle: the whole frame no longer turns with the tension (the tension rises by a tenth
    // within a third of a second where a snare roll begins; on a picture that otherwise stands still the middle's
    // winding, its pull and its blur still made seven jumps of eight times the neighbourhood on the bench, the
    // second look run of 03.12.2026) -- pull and winding fall off twice as fast with the radius and go a third
    // less far.
    float Te = T * T * (3.0 - 2.0 * T);
    float suck = 1.0 + 0.9 * Te * exp(-4.4 * r);
    // The winding rocks with the music's advance while the tension holds.  (As 0.05 * audioAdvance * T the whole
    // frame turned by the advance -- hundreds after some minutes of music -- times every change of the tension: a
    // third of a radian a frame where a snare roll began, five jumps on the bench with the event piece, 03.12.2026.)
    float swirl = (1.1 + 0.2 * sin(0.05 * audioAdvance)) * Te * exp(-6.0 * r);
    // The release: the petals as light, and a twentieth of them as shape -- the drop's pulse stands at full within
    // three frames, and at 0.45 the middle of the frame jumped outward with it.
    float petal = D * (0.5 + 0.5 * cos(k * a + 0.5 * audioAdvance)) * exp(-1.6 * r);
    float bloom = 1.0 - 0.05 * petal;
    vec2 q = rot2(swirl) * p * suck * bloom;
    vec3 c = imgLod(q * 0.8 + 0.5, 0.6 + 0.8 * Te * exp(-6.0 * r));
    float depth = 1.0 - 0.7 * T * exp(-14.0 * r * r);
    float flash = 1.0 + 0.35 * D * exp(-2.0 * r) + 0.3 * petal;
    finish(c * depth * flash * 1.08);
}
