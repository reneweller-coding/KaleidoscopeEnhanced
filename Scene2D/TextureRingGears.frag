#version 330 core
/*****************************************************************************\
 *                              TextureRingGears.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE RING GEARS: an endless clockwork of meshing gears -- gear wheels of many sizes, cut from the photograph
 *  like enamelled brass plates, interlock across the whole view, each turning at the speed its tooth count demands
 *  (big ones slow, small ones fast, neighbours in opposite directions), with spokes, hubs and a polished rim; the
 *  mechanism never stops.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the gears turn (integrated, jump-free)
 *    audioSpread     -> the gear scale
 *    audioKick       -> the rims flash (light)
 *    audioMode       -> metal: steel in minor, brass in major
 *    audioSwell      -> the enamel colour (slow)
 *    audioHigh       -> glints on the teeth (light)
 *
 *  Knobs: toothP (tooth count), spokeP (spoke count), enamelP (photo enamel), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.

uniform float toothP;  ///< Tooth knob: tooth count, 0..1.
uniform float spokeP;  ///< Spoke knob: spoke count, 0..1.
uniform float enamelP; ///< Enamel knob: photo enamel, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float S = 3.0 + 2.0 * clamp( audioSpread, 0.0, 1.0 );
    // Gears on a checkerboard: every cell a gear; neighbours mesh and turn opposite.
    vec2  g = p * S;
    vec2  gi = floor( g );
    vec2  l = fract( g ) - 0.5;
    float parity = mod( gi.x + gi.y, 2.0 );
    float dir = parity < 0.5 ? 1.0 : -1.0;
    float teeth = 2.0 * floor( 6.0 + 6.0 * clamp( toothP, 0.0, 1.0 ) );
    float T = 0.3 * sceneTime + 2.0 * audioAdvance;
    // Offset of half a tooth on the odd gears so the teeth mesh.
    float ang = atan( l.y, l.x ) + dir * T / teeth * 6.0 + parity * 3.14159265 / teeth;
    float r = length( l );
    float R = 0.5; // pitch radius: neighbours mesh
    float tooth = 0.05 * smoothstep( -0.3, 0.3, cos( ang * teeth ) );
    float outer = R - 0.028 + tooth;
    float px = fwidth( g.x ) * 1.2;
    float body = smoothstep( outer + px, outer - px, r );
    // Spokes and hub.
    float ns = floor( 3.0 + 4.0 * clamp( spokeP, 0.0, 1.0 ) );
    float sa = abs( fract( ang * ns / 6.2831853 ) - 0.5 ) * 6.2831853 / ns * r;
    float spoke = smoothstep( 0.035 + px, 0.035 - px, sa );
    float rim_band = smoothstep( 0.3 - px, 0.3 + px, r );
    float hub = smoothstep( 0.1 + px, 0.1 - px, r );
    float solid = body * max( max( rim_band, spoke ), hub );
    // Enamel inside: the photo, turning with the gear.
    vec2 luv = rot2( -( dir * T / teeth * 6.0 ) ) * l;
    vec2 uv = ( gi + 0.5 ) / S * 0.6 + 0.5 + luv * 0.3;
    vec3 ph = imgK( uv, 1.0 );
    vec3 metal = mix( vec3( 0.6, 0.62, 0.66 ), vec3( 0.85, 0.62, 0.3 ), mode );
    vec3 enamel = mix( metal * ( 0.5 + 0.6 * luma( ph ) ),
                       glowColour( ph, gi, hueP * 0.159 ) * ( 0.5 + 0.5 * luma( ph ) ),
                       clamp( enamelP, 0.0, 1.0 ) * ( 0.5 + 0.5 * swell ) );
    // The windows between the spokes show the enamel; the solid parts are metal.
    vec3 col = vec3( 0.02, 0.02, 0.025 ) + imgLod( p * 0.5 + 0.5, 5.0 ) * 0.04;
    col = mix( col, enamel * 0.8, body * ( 1.0 - solid ) );
    vec3 met_c = metal * ( 0.55 + 0.45 * sin( ang * 2.0 + 1.0 ) * 0.5 + 0.25 );
    col = mix( col, met_c, solid );
    // Rim polish and teeth glints.
    float rim_line = exp( -abs( r - outer + 0.01 ) / ( px * 1.5 ) ) * body;
    col += mix( metal, vec3( 1.0 ), 0.5 ) * rim_line * ( 0.2 + 0.8 * kick );
    col += vec3( 1.0 ) * pow( max( 0.0, cos( ang * teeth ) ), 30.0 ) * smoothstep( outer - 0.03, outer, r ) * body * hi
           * 0.6;
    // Axle.
    col = mix( col, vec3( 0.05 ), smoothstep( 0.035, 0.025, r ) );
    finish( col );
}
