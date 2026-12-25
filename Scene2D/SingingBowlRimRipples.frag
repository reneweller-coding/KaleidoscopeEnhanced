#version 330 core
/*****************************************************************************\
 *                              SingingBowlRimRipples.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SINGING BOWL RIM RIPPLES: a singing bowl whose rim sounds: standing waves with four, six or eight nodes run
 *  round the rim, and in the filling ripples and drop jumps arise; the photo appears in the water inside.
 *
 *  The node count glides by cross-fading two neighbouring modes, and the water surface bends the photo like a lens.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the mode glides between four, six and eight nodes (integrated)
 *    audioSwell       -> the height of the ripples
 *
 *  Knobs: sizeP (the size of the bowl), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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

/**  The gradient of one mode of the bowl's water surface (cos of n angles, radial power law).
 *
 * @param p  The point. (in)
 * @param n  The number of angular nodes. (in)
 * @param t  The time. (in)
 * @param R  The bowl's radius. (in)
 *
 * @return
 *   The gradient.
 **/
vec2 modeGrad( vec2 p, float n, float t, float R )
{
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x );
    float x = r / R;
    float f = pow( x, n * 0.5 );
    float df = 0.5 * n * pow( x, n * 0.5 - 1.0 ) / R;
    float c = cos( n * th - t );
    float s = sin( n * th - t );
    vec2  rh = p / r;
    vec2  th_h = vec2( -rh.y, rh.x );
    return df * c * rh + f * ( -n * s ) / r * th_h;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float R = 0.43 + 0.08 * clamp( sizeP, 0.0, 1.0 );
    float ph = 0.05 * audioHarmAdvance + 0.015 * sceneTime;
    float e = 0.5 - 0.5 * cos( 6.2831853 * fract( ph ) * 0.5 );
    float n0 = 4.0 + 2.0 * mod( floor( ph ), 3.0 );
    float n1 = 4.0 + 2.0 * mod( floor( ph ) + 1.0, 3.0 );
    float f = smoothstep( 0.1, 0.9, fract( ph ) );
    float t = 2.0 * sceneTime;
    float amp = 0.02 + 0.05 * clamp( audioSwell, 0.0, 1.0 );
    // (each mode swings at a pace of its own number, before and after it takes over)
    vec2  g = mix( modeGrad( p, n0, t * ( 0.7 + 0.07 * n0 ), R ), modeGrad( p, n1, t * ( 0.7 + 0.07 * n1 ), R ), f );
    float r = length( p );
    float cap = sin( 70.0 * r - 3.0 * sceneTime ) * exp( -3.0 * abs( r - R * 0.8 ) ) * 0.004;
    vec2  uv = p * 0.85 + 0.5 + amp * g + cap * p / max( r, 1e-3 ) * 4.0;
    vec3  water = imgLod( uv, 0.5 );
    float spec = pow( max( 0.0, dot( normalize( vec3( -amp * g * 6.0, 1.0 ) ), normalize( vec3( 0.4, 0.5, 0.8 ) ) ) ),
                      18.0 );
    water = water * 1.05 + spec * 0.3;
    float inside = 1.0 - smoothstep( R * 0.97, R, r );
    float rim = smoothstep( R * 0.97, R, r ) * ( 1.0 - smoothstep( R * 1.05, R * 1.1, r ) );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.18;
    vec3  metal = vec3( 0.75, 0.6, 0.35 ) * ( 0.5 + 0.5 * sin( 8.0 * atan( p.y, p.x ) + 2.0 * sceneTime * 0.1 ) );
    vec3  col = bg + water * inside + metal * rim * 0.8;
    finish( col );
}
