#version 330 core
/*****************************************************************************\
 *                              TextureNewtonRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE NEWTON RINGS: Newton's rings where a curved glass touches a flat -- concentric rainbow rings of
 *  interference fan out from several contact points pressed onto the photograph, the rings tightening toward the
 *  edges, their colours running through the interference orders; the glasses slowly slide and press harder, so the
 *  ring systems breathe and merge into contour-like patterns over the picture.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the glasses slide (integrated, jump-free)
 *    audioSpread     -> ring spacing (the glass curvature)
 *    audioBass       -> pressing harder (the dark centre spreads, smoothed light-level)
 *    audioMode       -> the light: white; sodium-yellow (monochrome rings) at very major moments
 *    audioKick       -> the rings brighten (light)
 *    audioSwell      -> the photo shows through (slow)
 *
 *  Knobs: contactP (contact points), orderP (visible orders), photoP (photo visibility), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float contactP; ///< Contact knob: contact points, 0..1.
uniform float orderP;   ///< Order of the chain's four stages (one of 24), 0..1.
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

/**  Interference colour of an air gap d (three wavelengths).
 *
 * @param d  The gap. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 interf( float d )
{
    return 0.5 + 0.5 * cos( 6.2831853 * d * vec3( 1.0 / 0.65, 1.0 / 0.53, 1.0 / 0.45 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float bass = clamp( audioBass, 0.0, 1.0 );
    float swell_ = clamp( audioSwell, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    // Air gap: the minimum over several spherical glasses resting on the flat.
    float curv = 3.0 + 6.0 * clamp( audioSpread, 0.0, 1.0 );
    float gap = 1e3;
    float n_c = 2.0 + 3.0 * clamp( contactP, 0.0, 1.0 );
    for ( int i = 0; i < 5; ++i )
    {
        float fi = float( i );
        float on = step( fi, n_c - 0.5 );
        if ( on < 0.5 )
            break;
        vec2  c = vec2( 0.8 * sin( T * ( 0.6 + 0.2 * fi ) + fi * 2.1 ),
                        0.45 * cos( T * ( 0.5 + 0.3 * fi ) + fi * 1.3 ) );
        float press = 0.02 + 0.05 * swell_ + 0.02 * sin( 0.2 * sceneTime + fi );
        float g = max( dot( p - c, p - c ) * curv - press, 0.0 );
        gap = min( gap, g );
    }
    // Interference: optical path twice the gap; orders fade with thickness.
    float d = gap * 2.0;
    float orders = 2.0 + 6.0 * clamp( orderP, 0.0, 1.0 );
    float vis = exp( -d / orders );
    vec3  white = interf( d );
    vec3  sodium = vec3( 1.0, 0.8, 0.2 ) * ( 0.5 + 0.5 * cos( 6.2831853 * d / 0.589 ) );
    vec3  rings = mix( white, sodium, smoothstep( 0.75, 0.95, mode ) );
    // Contact spot: dark (the half-wave phase shift).
    rings *= smoothstep( 0.0, 0.08, d );
    vec2 uv = p * 0.5 + 0.5;
    vec3 ph = imgLod( uv, 1.5 ) * ( 0.3 + 0.7 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.5 + 0.6 * swell );
    vec3 col = mix( ph, mix( ph, rings, 0.8 ) * ( 1.0 + 0.4 * kick ), vis );
    col = mix( col, col * glowColour( ph, p, hueP * 0.159 ) * 1.2, 0.05 );
    finish( col );
}
