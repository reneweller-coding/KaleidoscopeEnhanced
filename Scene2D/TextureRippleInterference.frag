#version 330 core
/*****************************************************************************\
 *                              TextureRippleInterference.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE RIPPLE INTERFERENCE: raindrops falling on a still pond over a picture -- from every drop a train of
 *  rings spreads out, the rings cross each other and form shimmering interference patterns, and through the moving
 *  surface the photograph on the bottom wobbles and bends, while the rings catch a bright sky reflection on their
 *  crests; drops keep falling at wandering places.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the rings travel (integrated, jump-free)
 *    audioSpread     -> ring height
 *    audioKick       -> the crests flash (light)
 *    audioMode       -> the sky: cool in minor, warm evening in major
 *    audioRoughness  -> ring wavelength gets finer
 *    audioSwell      -> the pond darkens and reflects more (slow)
 *
 *  Knobs: dropP (drop density), refractP (bending of the photo), skyP (sky reflection), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float dropP;    ///< Drop knob: drop density, 0..1.
uniform float refractP; ///< Refract knob: bending of the photo, 0..1.
uniform float skyP;     ///< Sky knob: sky reflection, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float S = 1.5 + 1.5 * clamp( dropP, 0.0, 1.0 );
    vec2  g = p * S;
    vec2  gi = floor( g );
    float k = ( 40.0 + 40.0 * rough ) / S; // wave number (per cell unit)
    float T = 0.25 * sceneTime + 1.5 * audioAdvance;
    vec2  grad = vec2( 0.0 );
    float hsum = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 id = gi + vec2( i, j );
            for ( int n = 0; n < 2; ++n )
            {
                float fn = float( n );
                float h = hash21( id + fn * 7.0 );
                float cyc = T * ( 0.5 + 0.5 * h ) + h * 5.0 + fn * 0.5;
                float age = fract( cyc );
                float gen = floor( cyc );
                vec2  c = id + 0.15 + 0.7 * hash22( id + gen * 1.37 + fn * 3.0 );
                vec2  d = g - c;
                float r = length( d ) + 1e-4;
                float front = age * 1.4; // the ring train's leading edge
                float env = exp( -pow( ( r - front * 0.7 ) / 0.35, 2.0 ) ) * smoothstep( front + 0.05, front - 0.1, r );
                float amp = env * ( 1.0 - age ) * smoothstep( 0.0, 0.05, age ) / ( 1.0 + r * 3.0 );
                float ph = k * ( r - front );
                hsum += amp * sin( ph );
                grad += amp * k * cos( ph ) * d / r;
            }
        }
    float a = 0.02 + 0.03 * clamp( audioSpread, 0.0, 1.0 );
    grad *= a;
    // The photo on the pond bottom, refracted by the surface slope.
    vec2 uv = p * 0.6 + 0.5 + grad * ( 0.15 + 0.4 * clamp( refractP, 0.0, 1.0 ) ) / S
              + vec2( 0.002, 0.001 ) * sceneTime;
    vec3 bottom = imgLod( uv, 0.8 ) * ( 0.85 - 0.35 * swell );
    // Sky reflection on the slopes facing the light.
    vec3 sky = mix( vec3( 0.6, 0.75, 0.95 ), vec3( 1.0, 0.75, 0.5 ), mode );
    sky = mix( sky, glowColour( imgLod( vec2( 0.5 ), 6.0 ), p, hueP * 0.159 ), 0.2 );
    float fres = 0.05 + 0.3 * swell + 0.6 * clamp( length( grad ) * 2.0, 0.0, 1.0 );
    float crest = pow( max( 0.0, dot( normalize( vec3( -grad, 1.0 ) ), normalize( vec3( -0.4, 0.5, 0.75 ) ) ) ), 60.0 );
    vec3  col = mix( bottom, sky * 0.7, fres * ( 0.3 + 0.7 * clamp( skyP, 0.0, 1.0 ) ) );
    col += vec3( 1.0, 0.97, 0.92 ) * crest * ( 0.3 + 1.2 * kick );
    finish( col );
}
