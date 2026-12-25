#version 330 core
/*****************************************************************************\
 *                              IkedaDataStreams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  IKEDA DATA STREAMS: a data-art cascade in the spirit of Ryoji Ikeda -- the whole view is ruled into horizontal
 *  lanes of racing barcodes, binary strips and thin bars flickering at different speeds and resolutions, black and
 *  white with rare accents of colour; the lanes' density and brightness are driven by the photograph scanned line
 *  by line, so its picture emerges ghostlike from the data flood.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the data streams (integrated, jump-free)
 *    audioSpread     -> how strongly the photo shapes the data
 *    audioKick       -> the whole field flashes inverse (light)
 *    audioMode       -> white on black in minor, black on white in major (blend)
 *    audioHigh       -> the fine bars sparkle (light)
 *    audioRoughness  -> the lanes jitter to and fro (bounded)
 *
 *  Knobs: laneP (lane height variety), photoP (how much the photo shapes the data), accentP (colour accents), hueP.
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
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float laneP;   ///< Lane knob: lane height variety, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float accentP; ///< Accent knob: colour accents, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float mode = smoothstep( 0.45, 0.55, clamp( audioMode, 0.0, 1.0 ) ); // short flip, no long grey blend
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    // A fixed lane count: with the count on the spread every lane's number moved, and a place whose lane changed
    // took another lane's pace, bars and data at once -- whole lanes switching wherever the spread moved
    // (03.12.2026).
    float n_l = 40.0;
    // Lanes of varying height: warp y with a stepped-free noise so lanes differ.
    float y = p.y * n_l + clamp( laneP, 0.0, 1.0 ) * 3.0 * fbm3( vec2( p.y * 3.0, 1.0 ) );
    float lane = floor( y );
    float ly = fract( y );
    float h = hash11( lane * 0.731 + 3.0 );
    // A lane's pace is fixed; the roughness jitters it to and fro by a bounded way.  (As a factor of the pace the
    // roughness and its slow sine moved every lane by the clock times their change, 03.12.2026.)
    float speed = ( 0.5 + 3.0 * h * h ) * ( h > 0.5 ? 1.0 : -1.0 );
    float jit = 0.08 * rough * sin( 0.3 * sceneTime + h * 9.0 ) * speed;
    float res = 40.0 + 400.0 * hash11( lane * 1.9 ); // bars per unit
    float T = 0.5 * sceneTime + 3.0 * audioAdvance;
    float x = ( p.x + T * speed * 0.1 + jit ) * res;
    float bi = floor( x );
    // The photo, scanned: the lane's brightness at this x decides the bar density.
    vec2  uv = vec2( p.x * 0.5 + 0.5, ( lane + 0.5 ) / n_l * 0.5 + 0.5 );
    float lum = luma( imgLod( uv, 2.0 ) );
    float thr = mix( 0.5, 1.0 - lum,
                     clamp( clamp( photoP, 0.0, 1.0 ) * ( 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 ) ), 0.0, 1.0 ) );
    float bar = step( thr, hash21( vec2( bi, lane ) ) );
    // Some lanes are solid thin lines, some binary blocks, some fine bars.
    float kind = hash11( lane * 3.3 );
    if ( kind > 0.85 )
        bar = step( 0.5, ly ) * step( ly, 0.6 ); // a hairline
    // Anti-alias fine bars toward their mean.
    float px = fwidth( x );
    bar = mix( bar, 1.0 - thr, smoothstep( 0.5, 1.5, px ) );
    // Gaps between lanes.
    bar *= smoothstep( 0.0, 0.08, ly ) * smoothstep( 1.0, 0.92, ly );
    // Sparkle on fine bars.
    bar += hi * step( 0.995, hash21( vec2( bi, lane + 0.5 ) ) ) * 0.5;
    vec3 fg = vec3( 1.0 ), bg = vec3( 0.0 );
    vec3 col = mix( mix( bg, fg, bar ), mix( fg, bg, bar ) * 0.95, mode );
    // Rare colour accents on some lanes.
    float acc = step( 1.0 - 0.1 * clamp( accentP, 0.0, 1.0 ), hash11( lane * 7.1 ) );
    vec3  ac = glowColour( imgLod( uv, 4.0 ), vec2( lane, 0.0 ), hueP * 0.159 );
    col = mix( col, ac * bar, acc );
    // Kick: an inverse flash rolling down the screen.
    float flash = kick * exp( -pow( p.y + 0.9 - fract( 0.5 * sceneTime ) * 1.8, 2.0 ) * 30.0 );
    col = mix( col, vec3( 1.0 ) - col, clamp( flash, 0.0, 1.0 ) );
    finish( col );
}
