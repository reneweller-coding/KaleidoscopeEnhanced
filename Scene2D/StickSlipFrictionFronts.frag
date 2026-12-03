#version 330 core
/*****************************************************************************\
 *                              StickSlipFrictionFronts.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STICK SLIP FRICTION FRONTS: stick-slip fronts: two surfaces that rub against each other stick and slip as fronts
 *  that run along the joint; the photo is shifted along the joint and tears in steps whose edges are soft.
 *
 *  Three joints cross the picture; along each, a smooth sawtooth of displacement runs, so the part above slides one
 *  way and the part below the other, in small steps.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the friction: the size of the slips
 *    audioSpread  -> the number of fronts along the joint (smoothed)
 *
 *  Knobs: sizeP (the width of the joints' influence), hueP.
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

/**  A smooth sawtooth made of five harmonics.
 *
 * @param ph  The phase in cycles. (in)
 *
 * @return
 *   The value 0..1.
 **/
float saw6( float ph )
{
    float s = 0.0;
    for ( int n = 1; n <= 5; ++n )
        s += sin( 6.2831853 * float( n ) * ph ) / float( n );
    return 0.5 - s / 3.1415927;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  q = p;
    float A = 0.04 + 0.08 * clamp( audioSwell, 0.0, 1.0 );
    float nf = 2.0 + 3.0 * clamp( audioSpread, 0.0, 1.0 );
    float wd = 0.08 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float shade = 1.0;
    for ( int j = 0; j < 3; ++j )
    {
        float fj = float( j );
        float y0 = ( fj - 1.0 ) * 0.32 + 0.04 * sin( 0.05 * sceneTime + fj * 2.0 + 3.0 * p.x );
        float side = smoothstep( -wd * 0.5, wd * 0.5, p.y - y0 );
        float ph = nf * p.x * 0.5 - 0.04 * sceneTime * ( 1.0 + 0.3 * fj ) + 0.3 * fj;
        float sh = A * ( saw6( ph ) - 0.5 ) * 2.0;
        q.x += ( side - 0.5 ) * 2.0 * sh * ( 1.0 - smoothstep( 0.0, 1.3, abs( p.y - y0 ) * 2.0 ) );
        shade *= 1.0 - 0.45 * exp( -pow( ( p.y - y0 ) / 0.008, 2.0 ) );
    }
    vec3 c = imgLod( q * 0.85 + 0.5, 0.5 );
    finish( c * shade * 1.1 );
}
