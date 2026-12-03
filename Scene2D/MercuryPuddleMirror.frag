#version 330 core
/*****************************************************************************\
 *                              MercuryPuddleMirror.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MERCURY PUDDLE MIRROR: a field of mercury drops as mirrors: the photo bulges in every drop, and drops run
 *  together into larger ones that spread the picture wide; the metal between them is dark, the edges of the drops
 *  catch a bright rim.
 *
 *  The drops drift and merge as the music swells.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the drops' size (they merge as they grow)
 *    audioAdvance    -> the drops drift (integrated)
 *
 *  Knobs: dropsP (how many drops), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float dropsP; ///< Drops knob: how many drops, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
    float t = 0.05 * sceneTime + 0.4 * audioAdvance;
    int   n = 9 + int( 7.0 * clamp( dropsP, 0.0, 1.0 ) );
    float F = 0.0;
    vec2  g = vec2( 0.0 );
    float R = 0.15 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    for ( int i = 0; i < 16; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        vec2  c = vec2( 1.5 * ( hash11( fi * 3.1 ) - 0.5 ) + 0.12 * sin( t + fi ),
                        0.8 * ( hash11( fi * 7.3 ) - 0.5 ) + 0.1 * cos( 0.8 * t + 2.0 * fi ) );
        vec2  d = p - c;
        float k = exp( -dot( d, d ) / ( R * R ) );
        F += k;
        g += -2.0 * d / ( R * R ) * k;
    }
    float inside = smoothstep( 0.25, 0.4, F );
    vec3  nrm = normalize( vec3( -g * 0.22, 1.0 ) );
    vec3  rf = reflect( vec3( 0.0, 0.0, -1.0 ), nrm );
    vec3  col = imgLod( rf.xy * 0.7 + 0.5, 0.6 ) * ( 0.7 + 0.5 * nrm.z ) * inside;
    float rim = smoothstep( 0.2, 0.3, F ) * ( 1.0 - smoothstep( 0.4, 0.6, F ) );
    col += rim * 0.5;
    col += ( 1.0 - inside ) * imgLod( p * 0.8 + 0.5, 3.0 ) * 0.32;
    finish( col * 1.05 );
}
