#version 330 core
/*****************************************************************************\
 *                              ConeDeficitSeams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONE DEFICIT SEAMS: a flat cone of changing angle: a wedge is cut out of the plane and the edges are glued, and
 *  the photo stands in fans around the apex; at an angle that is not a fraction of a whole turn the last fan is cut
 *  short and the seams overlap.
 *
 *  The cone angle glides with the harmony through the broken values (five-sevenths, three-fifths ...), the picture
 *  turns with the phase of the music.  Round the seam each fan shows the photo continued across the glued edge, so
 *  the picture is whole inside every fan.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the cone angle glides with the chords
 *    audioPhase      -> the turn (integrated)
 *
 *  Knobs: zoomP (the zoom into the photo), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float zoomP; ///< Zoom knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p ) + 0.0005, a = atan( p.y, p.x );
    float frac0 = 0.45 + 0.4 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float al = 6.2831853 * frac0;
    float rot = 0.12 * audioPhase + 0.02 * sceneTime;
    // Reckoned from the first seam on: the way round ends at that seam again, wherever it has turned to.  (The angle's
    // own jump stood still at the left of the picture and cut through whatever fan turned past it.)
    float round1 = mod( a - rot, 6.2831853 );
    float fan_i = floor( round1 / al );
    float th = round1 - fan_i * al;
    float z = 0.8 * ( 0.5 + 1.2 * clamp( zoomP, 0.0, 1.0 ) );
    vec2  q = r * vec2( cos( th ), sin( th ) ) * z;
    vec3  c = imgLod( q + 0.5, 0.6 );
    float seam = exp( -pow( min( th, min( al - th, 6.2831853 - round1 ) ) * r / 0.012, 2.0 ) );
    float shade = 0.85 + 0.15 * cos( fan_i * 2.0 );
    finish( c * shade * ( 1.0 - 0.5 * seam ) * 1.08 );
}
