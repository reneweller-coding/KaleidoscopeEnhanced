#version 330 core
/*****************************************************************************\
 *                              TextureLightningPaths.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE LIGHTNING PATHS: electricity crawling through the photograph -- branching bolts of blue-white lightning
 *  run along the dark cracks and valleys of the texture, as if the photo were a slab of stone charged from within:
 *  the bolts flicker along their paths, fork into finer branches, and light up the surrounding stone in cold
 *  violet, then fade and strike again elsewhere.
 *
 *  The surface itself is dark, only lit by the discharges and a faint afterglow along the paths.  Endless,
 *  mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioKick       -> a discharge (light only)
 *    audioAdvance    -> the discharges wander to new paths (integrated)
 *    audioSpread     -> how many of the fine branches carry current
 *    audioRoughness  -> the bolts jitter along their paths
 *    audioMode       -> the colour: violet in minor, cyan-white in major
 *    audioSwell      -> the afterglow along the paths (slow)
 *
 *  Knobs: scaleP, branchP (branch density), stoneP (how much stone is lit), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float scaleP;  ///< Scale knob.
uniform float branchP; ///< Branching knob, 0..1.
uniform float stoneP;  ///< Stone knob: how much stone is lit, 0..1.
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

/**  A thin line along the isoline n = 0.5 of a field, of pixel width w.
 *
 * @param n     The field value. (in)
 * @param grad  Its gradient. (in)
 * @param w     Width in pixels. (in)
 *
 * @return
 *   The line's intensity, 0..1.
 **/
float isoLine( float n, vec2 grad, float w )
{
    return exp( -pow( abs( n - 0.5 ) / ( length( grad ) * w + 1e-4 ), 2.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float sc = 1.2 + 1.5 * clamp( scaleP, 0.0, 1.0 );
    vec2  q = p * sc;
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.002, 0.0015 ) * sceneTime;
    // The field whose isolines are the bolts: noise warped by the photo, so
    // the bolts follow the photo's structure.
    float T = 0.05 * sceneTime + 0.5 * audioAdvance;
    vec2  warp = vec2( luma( imgLod( uv, 4.0 ) ), luma( imgLod( uv + 0.37, 4.0 ) ) ) - 0.5;
    vec2  wq = q + warp * 1.5
               + 0.02 * rough
                     * vec2( valueNoise2( q * 60.0 + sceneTime * 12.0 ), valueNoise2( q * 60.0 - sceneTime * 12.0 ) );
    float e = 0.002;
    float n1 = fbm( wq + vec2( T, 0.0 ) );
    vec2  g1 = vec2( fbm( wq + vec2( T + e, 0.0 ) ) - n1, fbm( wq + vec2( T, e ) ) - n1 ) / e;
    float n2 = fbm( wq * 2.3 + 7.0 - vec2( 0.0, T ) );
    vec2  g2 = vec2( fbm( ( wq + vec2( e, 0.0 ) ) * 2.3 + 7.0 - vec2( 0.0, T ) ) - n2,
                     fbm( ( wq + vec2( 0.0, e ) ) * 2.3 + 7.0 - vec2( 0.0, T ) ) - n2 )
               / e;
    float px = sc / resolution.y;
    float trunk = isoLine( n1, g1, px * 1.2 );
    // Branches only near the trunk (they fork off it).
    float near_trunk = exp( -pow( abs( n1 - 0.5 ) / 0.06, 2.0 ) );
    float branch = isoLine( n2, g2, px * 0.8 ) * near_trunk * ( 0.3 + 0.7 * clamp( branchP, 0.0, 1.0 ) )
                   * ( 0.4 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
    // Which stretches are live now: a wandering charge; flicker along the bolt.
    float charge = smoothstep( 0.3, 0.6, fbm3( p * 1.2 + vec2( 0.09 * sceneTime + audioAdvance, 0.0 ) ) );
    float flick = 0.6 + 0.4 * valueNoise2( vec2( sceneTime * 9.0, n1 * 30.0 ) );
    float I = charge * flick * ( 0.5 + 1.6 * kick );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  bolt_c = mix( vec3( 0.65, 0.5, 1.0 ), vec3( 0.6, 0.95, 1.0 ), mode );
    bolt_c = mix( bolt_c, glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ), 0.15 );
    // The dark stone (the photo), lit around the live bolts.
    vec3 stone = imgLod( uv, 1.0 ) * 0.14;
    vec3 col = stone * ( 1.0 + 3.0 * clamp( stoneP, 0.0, 1.0 ) * near_trunk * I );
    col += bolt_c * exp( -pow( abs( n1 - 0.5 ) / 0.04, 2.0 ) ) * I * 0.6; // glow around the bolt
    col += mix( bolt_c, vec3( 1.0 ), 0.6 ) * ( trunk + branch * 0.8 ) * I * 2.4;
    col += bolt_c * trunk * 0.08 * ( 0.4 + 0.8 * swell ); // faint afterglow everywhere
    finish( col );
}
