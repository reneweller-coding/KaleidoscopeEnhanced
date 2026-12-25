// ---- the notes that sound ----
// audioNotes[i] is a note, as the instrument itself has said it (docs/score-notes.md): x its pitch over seven octaves
// (0 is C1, 1 is C8), y its level, z its age in seconds, w the kind of voice and, behind the point, how far it has
// faded since it ended.  Only the first audioNoteCount can show anything.  A note keeps its place in the row for life,
// and a place changes hands in the dark: so everything a scene draws of a note is multiplied by noteLight() or
// noteEmber(), and nothing jumps.  Where no instrument says its notes, the analysis guesses a few quiet ones.

/**  The pitch of a note.
 *
 * @param n  The note. (in)
 *
 * @return
 *   The pitch in semitones as MIDI counts them, with fractions: 60 is the middle C.
 **/
float notePitch(vec4 n) { return 24.0 + 84.0 * n.x; }

/**  The kind of voice that plays a note.
 *
 * @param n  The note. (in)
 *
 * @return
 *   0 any other, 1 a drone, 2 a pad, 3 a bass, 4 a lead, 5 a bell.
 **/
int noteVoice(vec4 n) { return int(n.w); }

/**  The light of a note that sounds.  When the note ends its light goes over into its ember.
 *
 * @param n  The note. (in)
 *
 * @return
 *   0..1.
 **/
float noteLight(vec4 n) { return n.y * (1.0 - fract(n.w)); }

/**  The ember of a note that has ended: it comes as the light goes, is brightest after a second, glows for four more.
 *
 * @param n  The note. (in)
 *
 * @return
 *   0..0.4.
 **/
float noteEmber(vec4 n)
{
    float f = fract(n.w);
    return n.y * f / sqrt(1.0 - f) * min(n.y / 0.015, 1.0);
}
