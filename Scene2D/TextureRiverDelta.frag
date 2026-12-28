#version 330 core
/*****************************************************************************\
 *                              TextureRiverDelta.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE RIVER DELTA: a vast river delta seen from high above -- braided channels split and rejoin across the
 *  land in branching threads, the water catching the sky in bright silver and turquoise, milky sediment plumes
 *  streaming along the channels, sandbars in pale ochre, the land between them the photograph's own colours and
 *  textures, darkened like wetland vegetation.
 *
 *  The view drifts slowly downstream. Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drift and the sediment flow (integrated)
 *    audioSpread     -> the channels widen (flood)
 *    audioKick       -> sun glints on the water (light)
 *    audioMode       -> water: steel blue in minor, turquoise in major
 *    audioRoughness  -> more small braids
 *    audioSwell      -> the sediment plumes (slow)
 *
 *  Knobs: braidP (braiding), waterP (water brightness), landP (photo on the land), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float braidP; ///< Braid knob: braiding, 0..1.
uniform float waterP; ///< Water knob: water brightness, 0..1.
uniform float landP;  ///< Land knob: photo on the land, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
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

/**  Channel mask from ridged noise: 1 in a channel.
 *
 * @param q      The point. (in)
 * @param width  Width of the channels. (in)
 *
 * @return
 *   The channel mask, 0..1.
 **/
float channels( vec2 q, float width )
{
    float n = abs( fbm3( q ) - 0.5 ) * 2.0; // 0 on the isoline
    return smoothstep( width, width * 0.4, n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  drift = vec2( 0.015, 0.0 ) * sceneTime + vec2( 0.1, 0.0 ) * audioAdvance;
    vec2  w = p + drift;
    // The delta flows along +x: stretch noise along the flow for braids.
    vec2 q = vec2( w.x * 1.2, w.y * 3.5 );
    q += 0.4 * vec2( fbm3( w * 1.5 ), fbm3( w * 1.5 + 4.0 ) );
    float flood = clamp( audioSpread, 0.0, 1.0 );
    float wid = 0.08 + 0.08 * flood;
    float ch = channels( q, wid );
    float br = 0.4 + 0.6 * clamp( braidP, 0.0, 1.0 );
    ch = max( ch, channels( q * 2.1 + 3.0, wid * 0.8 ) * br );
    ch = max( ch, channels( q * 4.3 + 7.0, wid * 0.7 ) * br * ( 0.3 + 0.7 * rough ) );
    // Sandbars: the margins of channels.
    float bar = smoothstep( 0.0, 0.3, ch ) * ( 1.0 - smoothstep( 0.5, 0.9, ch ) );
    // Land: the photo, darkened and greened like wetland.
    vec2 uv = w * 0.5 + 0.5;
    vec3 ph = imgLod( uv, 1.5 );
    vec3 land = mix( vec3( 0.08, 0.12, 0.06 ), ph * vec3( 0.55, 0.7, 0.45 ), clamp( landP, 0.0, 1.0 ) );
    land *= 0.7 + 0.3 * fbm3( w * 12.0 );
    // Water: sky reflection with sediment plumes streaming along.
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  water = mix( vec3( 0.35, 0.45, 0.6 ), vec3( 0.25, 0.65, 0.7 ), mode )
                  * ( 0.8 + 0.6 * clamp( waterP, 0.0, 1.0 ) );
    water = mix( water, water * glowColour( imgLod( uv, 6.0 ), w, hueP * 0.159 ) * 1.4, 0.15 );
    float sed = fbm( vec2( q.x * 2.0 - 0.3 * sceneTime - 2.0 * audioAdvance, q.y * 6.0 ) );
    water = mix( water, vec3( 0.75, 0.68, 0.55 ), smoothstep( 0.45, 0.8, sed ) * ( 0.3 + 0.5 * swell ) );
    // Glints of sun.
    vec2  sg = w * 70.0;
    vec2  si = floor( sg ), sf = fract( sg );
    vec2  sc = 0.25 + 0.5 * hash22( si );
    float tw = pow( max( 0.0, sin( sceneTime * ( 0.7 + hash21( si ) ) + hash21( si + 1.0 ) * 30.0 ) ), 10.0 );
    float gl = smoothstep( 0.25, 0.0, length( sf - sc ) ) * step( 0.85, hash21( si + 2.0 ) ) * tw;
    water += vec3( 1.0, 0.97, 0.9 ) * gl * ( 0.3 + 1.2 * kick );
    vec3 sand = vec3( 0.7, 0.62, 0.48 ) * ( 0.85 + 0.3 * luma( ph ) );
    sand = groundOf( p, sand, 0.85 );
    vec3 col = mix( land, sand, bar * 0.8 );
    col = mix( col, water, smoothstep( 0.45, 0.75, ch ) );
    // Faint haze of altitude.
    col = mix( col, vec3( 0.6, 0.7, 0.8 ), 0.06 );
    finish( col );
}
