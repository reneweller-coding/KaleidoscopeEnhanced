#version 330 core
/*****************************************************************************\
 *                              TextureAuroraVolume.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE AURORA VOLUME: standing beneath an aurora and looking up -- great curtains of green and violet light
 *  hang overhead in deep perspective, their folds rippling and rolling across the sky, rays streaming down from
 *  them toward us, a corona where the rays converge straight above; stars shine through, and the colours are tinted
 *  by the photograph.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the curtains roll (integrated, jump-free)
 *    audioSpread     -> the curtains spread across the sky
 *    audioBass       -> the curtains brighten (light)
 *    audioMode       -> colours: green-violet in minor, red-gold in major (tint)
 *    audioRoughness  -> the fine rays shift (bounded)
 *    audioSwell      -> the corona (slow)
 *
 *  Knobs: curtainP (curtain count), rayP (ray density), photoP (photo tint), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float curtainP; ///< Curtain knob: curtain count, 0..1.
uniform float rayP;     ///< Ray knob: ray density, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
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
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.05 * sceneTime + 0.35 * audioAdvance;
    // Looking up: radial distance from the zenith = elevation.
    float r = length( p );
    float a = atan( p.y, p.x );
    vec2  u = vec2( cos( a ), sin( a ) );
    vec3  col = vec3( 0.005, 0.01, 0.03 ) * ( 1.0 + r );
    // Stars.
    vec2 sg = p * 60.0;
    vec2 si = floor( sg );
    col += vec3( 0.8, 0.85, 1.0 ) * smoothstep( 0.2, 0.02, length( fract( sg ) - 0.25 - 0.5 * hash22( si ) ) )
           * step( 0.93, hash21( si ) ) * 0.4;
    // Curtains: bands in the sky plane (projected), folds rolling along them.
    float n_c = 2.0 + 3.0 * clamp( curtainP, 0.0, 1.0 );
    vec3  green = mix( vec3( 0.2, 1.0, 0.45 ), vec3( 1.0, 0.35, 0.2 ), mode );
    vec3  violet = mix( vec3( 0.55, 0.3, 1.0 ), vec3( 1.0, 0.8, 0.3 ), mode );
    vec3  tint = glowColour( imgLod( p * 0.3 + 0.5, 5.0 ), p, hueP * 0.159 );
    green = mix( green, tint, 0.25 * clamp( photoP, 0.0, 1.0 ) );
    float spread = 0.5 + 0.7 * clamp( audioSpread, 0.0, 1.0 );
    for ( int k = 0; k < 5; ++k )
    {
        float fk = float( k );
        float on = smoothstep( fk - 0.5, fk + 0.5, n_c - 0.5 );
        if ( on <= 0.0 )
            break;
        // A curtain: a wavy line across the sky, seen in perspective (the plane sits above us).
        float off = ( fk - ( n_c - 1.0 ) * 0.5 ) * 0.35 * spread;
        float fold = 0.12 * sin( p.x * 3.0 + T * ( 1.0 + 0.3 * fk ) + fk * 2.0 )
                     + 0.06 * sin( p.x * 7.0 - T * 1.7 + fk );
        float d = p.y - off - fold;
        // Curtain height: bright lower edge, fading upward (toward the zenith side).
        float lower = smoothstep( -0.01, 0.02, d ) * exp( -max( d, 0.0 ) * ( 6.0 - 2.0 * swell ) );
        // Rays along the curtain: vertical streaks flickering.
        // (The roughness was a factor of the rays' pace: the clock times its change moved every ray at once,
        // 03.12.2026.  It shifts them by a bounded amount now.)
        float rays = 0.6
                     + 0.4
                           * valueNoise2( vec2( p.x * ( 30.0 + 40.0 * clamp( rayP, 0.0, 1.0 ) ) + fk * 7.0,
                                                T * 3.5 + 1.5 * rough ) );
        float I = lower * rays;
        vec3  c = mix( green, violet, smoothstep( 0.02, 0.25, d ) );
        col += c * I * ( 0.5 + 0.7 * bass ) * on;
    }
    // Corona near the zenith: rays converging.
    float corona = exp( -r * 5.0 ) * ( 0.3 + 0.7 * pow( 0.5 + 0.5 * cos( a * 12.0 + T * 2.0 ), 3.0 ) );
    col += green * corona * ( 0.1 + 0.5 * swell );
    finish( col );
}
