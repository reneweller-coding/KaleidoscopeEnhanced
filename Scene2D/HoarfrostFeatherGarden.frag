#version 330 core
/*****************************************************************************\
 *                              HoarfrostFeatherGarden.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOARFROST FEATHER GARDEN: hoarfrost: feather-shaped ice crystals that grow on twigs and surfaces, each
 *  branching; the photo lies under the frost, and the frost grows against the wind.
 *
 *  A lattice of stems, each tilted; side branches leave every stem at a slant on both sides, with finer branches on
 *  those; the stems grow to a length that breathes, and the frost is white with a faint tint of the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the growth: how long the stems are
 *    audioSpread  -> the number of side branches (smoothed)
 *
 *  Knobs: sizeP (the size of the crystals), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
    float S = 0.22 + 0.16 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec2  f = fract( g ) - 0.5;
    vec3  base = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  col = base * 0.8;
    float frost = 0.0;
    float L = ( 0.55 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 0.8 + 0.2 * sin( 0.1 * sceneTime ) );
    float pitch = 0.11 - 0.04 * clamp( audioSpread, 0.0, 1.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            float ang = 1.2 + 0.8 * ( h.x - 0.5 ) + 0.0;
            vec2  ax = vec2( cos( ang ), sin( ang ) );
            vec2  nx = vec2( -ax.y, ax.x );
            vec2  q = ( g - cj - 0.5 - ( h - 0.5 ) * 0.3 );
            float a = dot( q, ax ) + 0.45;
            float b = dot( q, nx );
            float stem = 1.0 - smoothstep( 0.0, 0.02, abs( b ) );
            float on = step( 0.0, a ) * step( a, L * 0.9 );
            float k = a / pitch;
            float fk = fract( k );
            float br = abs( abs( b ) - fk * pitch * 1.6 * ( 1.0 - a / ( L * 0.95 ) ) * 2.2 );
            float side = ( 1.0 - smoothstep( 0.0, 0.022, br ) ) * step( 0.0, abs( b ) )
                         * step( abs( b ), 0.3 * ( 1.0 - a / L ) ) * on;
            float fine = ( 1.0 - smoothstep( 0.0, 0.008, abs( fract( abs( b ) / 0.03 + 0.5 * k ) - 0.5 ) * 0.03 ) )
                         * 0.0;
            frost = max( frost, max( stem * on, side ) );
        }
    vec3 ice = mix( vec3( 0.85, 0.93, 1.0 ), base * 1.3, 0.25 );
    col = mix( col, ice, frost * 0.95 );
    col += vec3( 0.5, 0.65, 0.9 ) * smoothstep( 0.2, 0.0, frost ) * 0.0;
    finish( col * 1.1 );
}
