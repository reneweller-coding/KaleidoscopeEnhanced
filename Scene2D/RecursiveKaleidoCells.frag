#version 330 core
/*****************************************************************************\
 *                              RecursiveKaleidoCells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RECURSIVE KALEIDO CELLS: a kaleidoscope whose cells are kaleidoscopes, in a smaller scale, again and again:
 *  rosettes within rosettes, an iterated fold in which every level mirrors the picture into wedges, scales it up
 *  and moves it to a new heart, so that the picture is made of rosettes of rosettes down to the smallest.
 *
 *  The photo is on every level.  The depth follows the spectral spread (the finest rosettes, drawn by the hi-hat's
 *  band, fade in), the turn of the levels the phase of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread     -> the depth of the recursion (the finest level fading in)
 *    audioPhase      -> the levels turn (integrated)
 *
 *  Knobs: wedgeP (the number of wedges), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

uniform float wedgeP; ///< Wedge knob: the number of wedges, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  The iterated kaleidoscope with a given number of levels.
 *
 * @param p    The pixel. (in)
 * @param dep  The number of levels. (in)
 *
 * @return
 *   The colour.
 **/
vec3 iterKaleido( vec2 p, int dep )
{
    float n = 4.0 + 2.0 * floor( 3.0 * clamp( wedgeP, 0.0, 1.0 ) );
    float w = 6.2831853 / n;
    vec2  q = p * 1.3;
    float glow = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= dep )
            break;
        float r = length( q ), a = atan( q.y, q.x );
        float fa = a - floor( a / w ) * w;
        float fold = abs( fa - 0.5 * w );
        q = r * vec2( cos( fold ), sin( fold ) );
        q = q * 1.9 - vec2( 0.55, 0.0 );
        q = rot2( 0.04 * audioPhase * ( 1.0 + 0.5 * float( i ) ) + 0.02 * sceneTime ) * q;
        glow += exp( -8.0 * abs( q.y ) );
    }
    vec3 c = imgLod( q * 0.5 * 0.8 + 0.5, 0.8 );
    return c * ( 0.8 + 0.08 * glow );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float D = 2.0 + 3.0 * clamp( audioSpread, 0.0, 1.0 );
    int   d0 = int( floor( D ) );
    finish( mix( iterKaleido( p, d0 ), iterKaleido( p, d0 + 1 ), smoothstep( 0.0, 1.0, fract( D ) ) ) * 1.05 );
}
