#version 330 core
/*****************************************************************************\
 *                              NdebeleColourBlockFrames.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NDEBELE COLOUR BLOCK FRAMES: colour blocks in the manner of Ndebele wall painting: strictly geometric frames in
 *  strong fields, nested in one another; the photo is distributed over the fields, and the frames shift by
 *  fractions of their width.
 *
 *  Every cell holds up to six nested frames, each in a saturated colour taken from the photo, separated by white
 *  lines; the frames' centres move slowly against each other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the frames shift against each other (integrated)
 *    audioSwell   -> the number of frames in force glides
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
    float S = 0.4 + 0.3 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    vec2  ci = floor( q + 0.5 );
    vec2  f = ( q - ci );
    float depth = 3.0 + 3.0 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = vec3( 0.95, 0.93, 0.88 );
    float t = 0.03 * audioAdvance + 0.04 * sceneTime;
    for ( int i = 0; i < 7; ++i )
    {
        float fi = float( i );
        if ( fi >= depth + 1.0 )
            break;
        vec2  off = 0.06 * vec2( sin( t + 1.3 * fi + ci.x ), cos( 0.8 * t + 1.7 * fi + ci.y ) ) * fi / 3.0;
        vec2  h = hash22( ci * 7.0 + fi );
        float hx = 0.47 * pow( 0.76, fi );
        float hy = hx * ( 0.7 + 0.3 * h.x );
        vec2  d = abs( f - off ) - vec2( hx, hy );
        float inside = 1.0 - smoothstep( -0.002, 0.004, max( d.x, d.y ) );
        vec3  c = imgLod( ( ( ci + 0.5 * ( h - 0.5 ) ) * S + off * S + vec2( 0.0 ) ) * 0.85 + 0.5 + 0.25 * ( h - 0.5 ),
                          1.8 );
        c = mix( vec3( luma( c ) ), c, 1.7 );
        float w = clamp( depth - fi, 0.0, 1.0 );
        col = mix( col, c * 1.15, inside * w );
        float rim = ( 1.0 - smoothstep( 0.0, 0.01, abs( max( d.x, d.y ) + 0.012 ) ) ) * inside;
        col = mix( col, vec3( 0.97 ), rim * 0.8 * w );
    }
    finish( col );
}
