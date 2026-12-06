#version 330 core
/*****************************************************************************\
 *                              TextureLatticeTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE LATTICE TUNNEL: flying through a tube built of a steel lattice -- diagonal girders crossing in a diamond
 *  pattern, their joints studded with lights -- and through the gaps between the girders the photograph shines,
 *  lining a wider tunnel further out that moves past at its own slower pace (parallax); the lattice twists slowly
 *  as we go.
 *
 *  Endless, mirrorable; the tunnel continues beyond the frame.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the lattice twists (integrated)
 *    audioSpread     -> girder spacing (open lattice when wide)
 *    audioKick       -> the joint lights flare (light)
 *    audioMode       -> light colour: cool in minor, warm in major
 *    audioSwell      -> depth glow (slow)
 *
 *  Knobs: girderP (girder width), countP (girders around), outerP (outer tunnel brightness), hueP.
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

uniform float girderP; ///< Girder knob: girder width, 0..1.
uniform float countP;  ///< Count knob: girders around, 0..1.
uniform float outerP;  ///< Outer knob: outer tunnel brightness, 0..1.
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
    float r = max( length( p ), 1e-4 );
    float a = atan( p.y, p.x );
    float travel = 0.6 * sceneTime + 3.5 * audioAdvance;
    float twist = 0.03 * sceneTime + 0.3 * audioPhase;
    vec2  cs = vec2( cos( a ), sin( a ) );
    vec2  cfw = fwidth( cs );
    float fw_a = length( cfw );
    // Inner lattice at radius 1 (depth z1), outer wall at radius 2.2 (z2).
    float z1 = 0.5 / r;
    float z2 = 1.1 / r;
    float M = 2.0 * floor( 4.0 + 4.0 * clamp( countP, 0.0, 1.0 ) ); // girders around (even)
    float pitch = ( 0.5 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) ) * 6.2831853 / M;
    // Lattice coordinates: (angle, depth) in units where girders run diagonally.
    float u = ( a + twist ) * M / 6.2831853; // one unit per girder spacing around
    // The flight counts in girders of a fixed spacing: divided by the spacing on the spread, the travel moved every
    // girder by the travel times each change of it (03.12.2026).
    float v = z1 / ( pitch * 2.0 ) + travel / ( 0.75 * 6.2831853 / M * 2.0 );
    vec2  g1 = vec2( u + v, u - v );     // the two diagonal families
    vec2  f1 = abs( fract( g1 ) - 0.5 ); // 0.5 at the girders' centres
    float px_u = fw_a * M / 6.2831853 + fwidth( v ) + 1e-4;
    float gw = 0.05 + 0.08 * clamp( girderP, 0.0, 1.0 );
    float gir = max( smoothstep( 0.5 - gw - px_u, 0.5 - gw + px_u, f1.x ),
                     smoothstep( 0.5 - gw - px_u, 0.5 - gw + px_u, f1.y ) );
    // Joints where the two families cross.
    vec2  jn = abs( fract( g1 + 0.5 ) - 0.5 );
    float jd = length( jn );
    float joint = smoothstep( 0.12 + px_u, 0.12 - px_u, jd );
    // Outer tunnel: the photo, moving slower (further away).
    vec2  ouv = vec2( a / 3.14159265, ( z2 + travel * 0.6 ) * 0.25 );
    float fw = max( fw_a / 3.14159265, fwidth( z2 ) * 0.25 ) * 1024.0;
    vec3  outer = imgLod( ouv, clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) ) * ( 0.5 + 0.8 * clamp( outerP, 0.0, 1.0 ) );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  lc = mix( vec3( 0.6, 0.8, 1.1 ), vec3( 1.15, 0.85, 0.55 ), mode );
    vec3  gc = glowColour( imgLod( vec2( 0.5 + 0.1 * sin( 0.02 * sceneTime ), 0.5 ), 6.0 ), vec2( travel * 0.03, 0.0 ),
                           hueP * 0.159 );
    outer *= exp( -z2 * 0.1 );
    // Girders: dark steel, lit edges.
    float edge_lit = max( smoothstep( 0.5 - gw - px_u * 3.0, 0.5 - gw, f1.x )
                              * ( 1.0 - smoothstep( 0.5 - gw, 0.5 - gw + px_u * 3.0, f1.x ) ),
                          smoothstep( 0.5 - gw - px_u * 3.0, 0.5 - gw, f1.y )
                              * ( 1.0 - smoothstep( 0.5 - gw, 0.5 - gw + px_u * 3.0, f1.y ) ) );
    vec3  steel = vec3( 0.08, 0.085, 0.09 ) * lc + lc * edge_lit * 0.35;
    steel *= exp( -z1 * 0.12 );
    vec3 col = mix( outer, steel, gir );
    // Joint lights, a pulse running along the tunnel.
    float pulse = pow( 0.5 + 0.5 * sin( ( z1 + travel ) * 0.8 - 3.0 * sceneTime ), 6.0 );
    col = mix( col, gc * ( 0.7 + ( 0.8 + 1.8 * kick ) * pulse ), joint * exp( -z1 * 0.08 ) );
    col += gc * exp( -jd * 6.0 ) * 0.15 * ( 0.5 + pulse ) * exp( -z1 * 0.1 );
    // Depth glow.
    float fog = exp( -z1 * 0.1 );
    col = mix( gc * ( 0.12 + 0.5 * swell ), col, fog );
    col += gc * exp( -r * 14.0 ) * ( 0.4 + swell );
    finish( col );
}
