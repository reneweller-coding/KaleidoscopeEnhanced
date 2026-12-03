#version 330 core
/*****************************************************************************\
 *                              DropletCoalescenceBridges.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DROPLET COALESCENCE BRIDGES: coalescence of droplets: bridges arise and grow, the drops pull together; the
 *  picture is a field of drops on the photo that touch and merge in a continual cycle.
 *
 *  A lattice of drop pairs, each pair moving together and apart again as the phrase runs; the metaball field of the
 *  two makes the bridge, every drop is a little lens that shows the photo magnified and upside down.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the cycle of approaching, merging and parting (periodic)
 *    audioSwell     -> the size of the drops
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
    float S = 0.17 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float field = 0.0;
    vec2  cen = vec2( 0.0 );
    float wsum = 0.0;
    float rsz = 0.2 + 0.08 * clamp( audioSwell, 0.0, 1.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  c0 = cj + 0.5 + 0.15 * ( h - 0.5 ) * 2.0;
            float ph = fract( audioPhrasePos * 2.0 + h.x );
            float app = 0.5 - 0.5 * cos( 6.2831853 * ph );
            vec2  dir = vec2( cos( 6.2831853 * h.y ), sin( 6.2831853 * h.y ) );
            float sep = mix( 0.5, 0.06, app );
            for ( int s = 0; s < 2; ++s )
            {
                vec2  pt = c0 + ( s == 0 ? 1.0 : -1.0 ) * 0.5 * sep * dir;
                float rr = rsz * ( 0.8 + 0.4 * h.x );
                vec2  d = g - pt;
                float f = exp( -dot( d, d ) / ( rr * rr ) * 1.6 );
                field += f;
                cen += pt * f;
                wsum += f;
            }
        }
    cen /= max( wsum, 1e-3 );
    float inside = smoothstep( 0.42, 0.5, field );
    vec2  loc = ( g - cen );
    vec2  uv = p * 0.85 + 0.5;
    vec2  magn = ( cen * S ) * 0.85 + 0.5 - ( g - cen ) * S * 0.85 * 1.3;
    vec3  lens = imgLod( magn, 0.6 );
    lens = mix( vec3( luma( lens ) ), lens, 1.3 );
    vec3  bg = imgLod( uv, 0.7 );
    float edge = smoothstep( 0.42, 0.5, field ) * ( 1.0 - smoothstep( 0.5, 0.7, field ) );
    float lit = 0.8
                + 0.4 * clamp( dot( normalize( vec3( loc, 0.8 ) ), normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0, 1.0 );
    vec3  col = mix( bg * 0.65, lens * lit * 1.2, inside ) + vec3( 1.0 ) * edge * 0.15;
    finish( col );
}
