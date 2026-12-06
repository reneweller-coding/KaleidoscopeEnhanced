#version 330 core
/*****************************************************************************\
 *                              TextureFrostCreep.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE FROST CREEP: frost growing over a window pane with the photograph behind it -- feathery ice ferns creep
 *  across the glass from many seeds, branching and filling in, frosting the view into a soft blur; then they slowly
 *  melt back, the glass clears in patches and the picture shines through sharp again, until the frost returns.
 *
 *  The ferns sparkle where light catches their facets.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the frost grows and melts (integrated, jump-free)
 *    audioSpread     -> how far the frost reaches
 *    audioHigh       -> the crystals sparkle (light)
 *    audioMode       -> the light behind: cold blue in minor, warm in major
 *    audioRoughness  -> the fern branching
 *    audioSwell      -> the pane mists up (slow)
 *
 *  Knobs: fernP (fern scale), seedP (seed density), clearP (how clear the photo shows), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float fernP;  ///< Fern knob: fern scale, 0..1.
uniform float seedP;  ///< Seed knob: seed density, 0..1.
uniform float clearP; ///< Clear knob: how clear the photo shows, 0..1.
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

/**  Feathery fern field: ridged noise stretched along a seed-radial direction.
 *
 * @param w      The point. (in)
 * @param dir    Direction of the spine. (in)
 * @param scale  Scale. (in)
 * @param rough  Roughness. (in)
 *
 * @return
 *   The fern density.
 **/
float fern( vec2 w, vec2 dir, float scale, float rough )
{
    vec2  t = vec2( dot( w, dir ), dot( w, vec2( -dir.y, dir.x ) ) );
    float spine = 1.0 - abs( valueNoise2( vec2( t.x * 0.8, t.y * 3.0 ) * scale ) * 2.0 - 1.0 );
    // Barbs at 60 degrees off the spine.
    vec2  b1 = rot2( 1.05 ) * t, b2 = rot2( -1.05 ) * t;
    float barb = max( 1.0 - abs( valueNoise2( vec2( b1.x * 1.5, b1.y * 12.0 ) * scale ) * 2.0 - 1.0 ),
                      1.0 - abs( valueNoise2( vec2( b2.x * 1.5, b2.y * 12.0 ) * scale + 5.0 ) * 2.0 - 1.0 ) );
    return max( pow( spine, 8.0 ), pow( barb, 6.0 - 2.0 * rough ) * 0.8 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.003, 0.002 ) * sceneTime;
    // Seeds: a smooth growth direction (weighted away from nearby seeds)
    // and a smooth distance to them, so neighbouring ferns flow together.
    float sd = 2.0 + 3.0 * clamp( seedP, 0.0, 1.0 );
    vec2  g = p * sd;
    vec2  gi = floor( g );
    vec2  acc = vec2( 0.0 );
    float wsum = 0.0, dsum = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  c = gi + vec2( i, j ) + 0.2 + 0.6 * hash22( gi + vec2( i, j ) );
            float d = length( g - c );
            float wt = exp( -d * d * 3.0 );
            acc += wt * ( g - c ) / max( d, 1e-3 );
            wsum += wt;
            dsum += wt * d;
        }
    vec2  dir = normalize( acc + vec2( 1e-4, 0.0 ) );
    float best = dsum / max( wsum, 1e-4 );
    // The growth front advances and retreats in slow waves across the pane.
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    float grow = 0.5 + 0.5 * sin( T + 6.28 * fbm3( p * 0.6 + 2.0 ) );
    float reach = ( 0.2 + 0.9 * grow ) * ( 0.7 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) );
    float front = best + 0.25 * ( fbm3( p * 6.0 ) - 0.5 );
    float cover = smoothstep( reach, reach - 0.3, front );
    float sid = 0.0;
    float sc = 6.0 + 10.0 * ( 1.0 - clamp( fernP, 0.0, 1.0 ) );
    float f = fern( p * sc * 0.4 + sid * 7.0, dir, 3.0, rough );
    float f2 = fern( p * sc * 0.9 + sid * 3.0, rot2( 0.7 ) * dir, 3.0, rough );
    float ice = max( f, f2 * 0.7 ) * cover;
    // The pane: the photo sharp where clear, frosted (blurred, whitened) under ice.
    float clr = clamp( clearP, 0.0, 1.0 );
    vec3  sharp = imgLod( uv, 0.3 );
    vec3  blur = imgLod( uv, 4.5 );
    vec3  back = mix( sharp, blur, clamp( cover * 0.8 + 0.3 * swell, 0.0, 1.0 ) );
    vec3  tint = mix( vec3( 0.75, 0.88, 1.1 ), vec3( 1.1, 0.92, 0.75 ), mode );
    vec3  col = back * tint * ( 0.6 + 0.3 * clr );
    col = mix( col, mix( col, vec3( 0.85, 0.92, 1.0 ), 0.5 ), cover * 0.35 ); // frosted haze
    col += vec3( 0.8, 0.9, 1.0 ) * ice * 0.55;
    // Sparkling facets on the ferns.
    vec2  sg = p * 160.0;
    vec2  si = floor( sg ), sf = fract( sg );
    vec2  scn = 0.25 + 0.5 * hash22( si );
    float spk = smoothstep( 0.3, 0.0, length( sf - scn ) ) * step( 0.93, hash21( si + 3.0 ) ) * ice;
    float stw = pow( max( 0.0, sin( sceneTime * ( 1.0 + 2.0 * hash21( si ) ) + hash21( si + 1.0 ) * 30.0 ) ), 8.0 );
    col += vec3( 1.0 ) * spk * stw * ( 0.3 + 1.5 * hi );
    col = mix( col, col * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.3, 0.08 );
    finish( col );
}
