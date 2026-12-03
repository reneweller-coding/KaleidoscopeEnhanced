#version 330 core
/*****************************************************************************\
 *                              SeicheBasinResonance.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SEICHE BASIN RESONANCE: seiches, the standing waves of a basin: the modes of a rectangular basin with the
 *  frequencies of their wave numbers, which overlap and beat with one another; the photo sloshes to and fro in the
 *  basin with the water, its colour shifting along the slope of the surface and its light dipping where the water
 *  is low.
 *
 *  The mode frequencies are those of the harmonics (the partials of a note), the amplitudes follow the swell of the
 *  music, and the pattern of beats is the sum of the nearly equal frequencies.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the partials' frequencies drift with the chords
 *    audioSwell      -> the amplitude of the sloshing
 *
 *  Knobs: modeP (how many modes), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float modeP; ///< Mode knob: how many modes, 0..1.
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
    float asp = resolution.x / resolution.y;
    vec2  q = vec2( p.x / asp + 0.5, 0.5 - p.y );
    float tt = 0.6 * sceneTime;
    float f0 = 0.5 * ( 1.0 + 0.06 * sin( 0.45 * audioHarmAdvance ) );
    float A = 0.15 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    float nm = 3.0 + 5.0 * clamp( modeP, 0.0, 1.0 );
    vec2  D = vec2( 0.0 );
    float eta = 0.0;
    for ( int i = 0; i < 8; ++i )
    {
        float fi = float( i );
        float m = 1.0 + mod( fi * 2.0, 4.0 );
        float n = floor( fi * 0.5 );
        float w = f0 * ( 1.0 + 0.55 * sqrt( m * m * 0.4 + n * n ) * 2.0 + 0.0 * fi );
        float wt = clamp( nm - fi, 0.0, 1.0 );
        float a = A * wt / ( 1.0 + 0.5 * fi );
        float cx = cos( 3.1415927 * m * q.x ), cy = cos( 3.1415927 * n * q.y );
        float sx = sin( 3.1415927 * m * q.x );
        float ct = cos( 6.2831853 * w * tt + fi );
        float st = sin( 6.2831853 * w * tt + fi );
        eta += a * cx * cy * ct;
        D.x += a * 0.5 * sx * cy * st;
        D.y += a * 0.3 * cx * sin( 3.1415927 * n * q.y ) * st * ( n > 0.5 ? 1.0 : 0.0 );
    }
    vec3 c = imgLod( ( p + D * 1.5 ) * 0.8 + 0.5, 0.7 );
    finish( c * ( 0.9 + 1.2 * eta ) * 1.05 );
}
