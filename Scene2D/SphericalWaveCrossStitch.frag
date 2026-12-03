#version 330 core
/*****************************************************************************\
 *                              SphericalWaveCrossStitch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPHERICAL WAVE CROSS STITCH: two groups of spherical waves that overlap to make a lattice, with the photo's
 *  colours on the crossings; the sources wander.
 *
 *  Four point sources in each of two groups; the cosines of the phases of each group are summed and multiplied, and
 *  the nodal grid of the two products shows up as cross stitches in the photo's colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the distance between the groups of sources follows the key: a chord change moves them
 *                        (integrated)
 *    sceneAdvance     -> the sources wander: the music carries most of it (integrated)
 *    audioKick        -> the stitches and the photo flare (light only)
 *
 *  Knobs: sizeP (the wavelength), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
    float k = 6.2831853 / ( 0.025 + 0.04 * clamp( sizeP, 0.0, 1.0 ) );
    float t = 0.025 * sceneTime + 0.5 * sceneAdvance;
    float sep = 0.3 + 0.15 * sin( 0.8 * audioHarmAdvance + 0.6 * sceneAdvance + 0.01 * sceneTime );
    float s1 = 0.0;
    float s2 = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        vec2  a = sep * vec2( -1.0, 0.0 )
                  + 0.25 * vec2( cos( t * ( 0.5 + 0.2 * fi ) + 1.6 * fi ), sin( t * ( 0.6 + 0.2 * fi ) + 2.1 * fi ) );
        vec2  b = sep * vec2( 1.0, 0.0 )
                  + 0.25 * vec2( cos( t * ( 0.55 + 0.2 * fi ) + 2.9 * fi ), sin( t * ( 0.45 + 0.2 * fi ) + 0.7 * fi ) );
        s1 += cos( k * length( p - a ) - 6.2831853 * t * 2.0 * 0.0 );
        s2 += cos( k * length( p - b ) );
    }
    float g1 = abs( s1 ) * 0.25;
    float g2 = abs( s2 ) * 0.25;
    float st = smoothstep( 0.55, 0.9, g1 ) * smoothstep( 0.55, 0.9, g2 );
    float lines = smoothstep( 0.7, 0.95, max( g1, g2 ) );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    vec3  col = c * ( 0.2 + 0.15 * kick + ( 0.7 + 0.5 * kick ) * lines + ( 1.6 + 0.8 * kick ) * st ) + vec3( 0.02 );
    finish( col );
}
