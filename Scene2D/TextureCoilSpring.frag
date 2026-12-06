#version 330 core
/*****************************************************************************\
 *                              TextureCoilSpring.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE COIL SPRING: flying through the inside of an endless coil -- a thick helical ribbon, wrapped in the
 *  photograph, winds around us turn after turn into the distance, lit from inside so its inner face glows and its
 *  edges catch the light; through the gaps between the turns a second, slower coil turns in the opposite direction
 *  further out, and behind it a dim glow.
 *
 *  The coil stretches and compresses like a spring as we fly.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the coils turn (integrated)
 *    audioSpread     -> the spring stretches (wider gaps)
 *    audioKick       -> the edges flash (light)
 *    audioMode       -> the light: cool in minor, warm in major
 *    audioSwell      -> the glow behind (slow)
 *
 *  Knobs: turnsP (turn density), widthP (ribbon width), outerP (outer coil), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float turnsP; ///< Turns knob: turn density, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float outerP; ///< Outer knob: outer coil, 0..1.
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

/**  One helical ribbon at radius R: returns (coverage, along, across) at depth z.
 *
 * @param z      Depth. (in)
 * @param a      Angle (radians). (in)
 * @param pitch  Pitch of the coil. (in)
 * @param width  Width of the ribbon. (in)
 * @param turn   Turn phase. (in)
 *
 * @return
 *   Coverage (x), turn coordinate (y), position within the turn (z).
 **/
vec3 coil( float z, float a, float pitch, float width, float turn )
{
    float u = z / pitch - ( a + turn ) / 6.2831853; // turn coordinate (continuous across the atan cut)
    float f = fract( u );
    float c = abs( f - 0.5 ) * 2.0; // 0 at the ribbon's centre line
    return vec3( c, u, f );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float r = max( length( p ), 1e-4 );
    float a = atan( p.y, p.x );
    vec2  cs = vec2( cos( a ), sin( a ) );
    float travel = 0.5 * sceneTime + 3.0 * audioAdvance;
    float turn = 0.05 * sceneTime + 0.4 * audioPhase;
    float pitch = ( 0.5 + 0.8 * ( 1.0 - clamp( turnsP, 0.0, 1.0 ) ) )
                  * ( 0.8 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) + 0.1 * sin( 0.2 * sceneTime ) );
    float width = 0.35 + 0.35 * clamp( widthP, 0.0, 1.0 );
    // The flight counts in turns of a fixed pitch: the coil's place is z / pitch + travel / pitch0.  (Divided by
    // the breathing pitch, the travel -- hundreds after some minutes -- turned the coil by the travel times every
    // change of the spread and of the slow sine in it: a new picture within a frame, 03.12.2026.)
    float pitch0 = ( 0.5 + 0.8 * ( 1.0 - clamp( turnsP, 0.0, 1.0 ) ) ) * 1.05;
    vec3  lc = mix( vec3( 0.7, 0.85, 1.1 ), vec3( 1.15, 0.88, 0.65 ), mode );
    vec3  gc = glowColour( imgLod( vec2( 0.5 + 0.1 * sin( 0.02 * sceneTime ), 0.5 ), 6.0 ), vec2( travel * 0.03, 0.0 ),
                           hueP * 0.159 );
    // Inner coil at radius 1.
    float z1 = 0.5 / r;
    vec3  c1 = coil( z1 + travel * pitch / pitch0, a, pitch, width, turn );
    float px1 = ( fwidth( z1 ) / pitch + length( fwidth( cs ) ) / 6.2831853 ) * 2.0 + 1e-4;
    float on1 = smoothstep( width + px1, width - px1, c1.x );
    vec2  uv1 = vec2( a / 3.14159265, ( z1 / pitch + travel / pitch0 ) * 0.25 ); // continuous across the atan cut
    float fw1 = max( length( fwidth( cs ) ) / 3.14159265, fwidth( z1 ) / pitch * 0.25 ) * 1024.0;
    vec3  rib = imgLod( uv1 + vec2( 0.0, ( c1.z - 0.5 ) * 0.1 ), clamp( log2( max( fw1, 1.0 ) ), 0.0, 9.0 ) );
    float prof = sqrt( max( 0.0, 1.0 - ( c1.x / width ) * ( c1.x / width ) ) );
    vec3  rib_c = rib * lc * ( 0.4 + 0.8 * prof ) * exp( -z1 * 0.08 );
    float edge = exp( -abs( c1.x - width ) / ( px1 * 1.5 ) );
    rib_c += mix( gc, vec3( 1.0 ), 0.5 ) * edge * ( 0.25 + 1.0 * kick ) * exp( -z1 * 0.08 );
    // Outer coil at radius 2 (seen through the gaps), counter-rotating, slower.
    float z2 = 1.0 / r;
    vec3  c2 = coil( z2 + travel * 0.6 * pitch / pitch0, -a, pitch * 1.3, width, -turn * 0.7 );
    float px2 = ( fwidth( z2 ) / pitch + length( fwidth( cs ) ) / 6.2831853 ) * 2.0 + 1e-4;
    float on2 = smoothstep( width + px2, width - px2, c2.x ) * clamp( outerP + 0.2, 0.0, 1.0 );
    vec3  rib2 = imgLod( vec2( -a / 3.14159265, ( z2 / pitch + travel * 0.6 / pitch0 ) * 0.2 + 0.5 ),
                         clamp( log2( max( fw1, 1.0 ) ) + 1.0, 0.0, 9.0 ) );
    vec3  rib_2c = rib2 * lc * 0.45 * exp( -z2 * 0.1 );
    vec3  back = gc * ( 0.08 + 0.5 * swell ) * exp( -r * 2.0 );
    vec3  col = mix( back, rib_2c, on2 );
    col = mix( col, rib_c, on1 );
    col += gc * exp( -r * 14.0 ) * ( 0.4 + swell );
    finish( col );
}
