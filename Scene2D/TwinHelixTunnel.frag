#version 330 core
/*****************************************************************************\
 *                              TwinHelixTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWIN HELIX TUNNEL: flying down a tunnel wound from two bands of the photograph -- two broad ribbons spiral along
 *  the wall in opposite senses, crossing over and under each other, each carrying the photo along its length; in
 *  the diamond-shaped gaps between them glows light from behind the wall, and bright seams run along the ribbon
 *  edges.
 *
 *  An endless polar field like Tunnel, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the ribbons turn against each other (integrated)
 *    audioSpread     -> throat depth
 *    audioMode       -> the light in the gaps: cool in minor, warm in major
 *    audioBass       -> the light in the gaps (light)
 *    audioHigh       -> the edge seams glint (light)
 *
 *  Knobs: pitchP (winding pitch), widthP (ribbon width), photoP, hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioBass;      ///< Bass band level (60-150 Hz), 0..1.
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * 3.0;
    float bass = clamp( audioBass, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float r = length( p );
    float a = atan( p.y, p.x );
    float throat = 0.5 * ( 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    float z = throat / max( r, 1e-3 );
    float u = z + 0.35 * sceneTime + 1.5 * audioAdvance;
    float pitch = 1.0 + 1.5 * clamp( pitchP, 0.0, 1.0 );
    float w = 0.28 + 0.15 * clamp( widthP, 0.0, 1.0 );
    float turn = 0.03 * sceneTime + 0.3 * audioPhase;
    // Two ribbons: coordinate along each helix (s) and across it (t).
    // With 2 starts each, the angle wrap moves t by an integer: seamless.
    float t1 = a / 6.2831853 * 6.0 - u * pitch * 1.5 + turn;
    float t2 = a / 6.2831853 * 6.0 + u * pitch * 1.5 - turn;
    float d1 = abs( fract( t1 ) - 0.5 ), d2 = abs( fract( t2 ) - 0.5 );
    float da = length( fwidth( vec2( cos( a ), sin( a ) ) ) ); // angle cut safe
    float fw = max( da * 6.0 / 6.2831853 + fwidth( u ) * pitch * 1.5, 0.002 ) * 1.5;
    float in1 = smoothstep( w + fw, w - fw, d1 );
    float in2 = smoothstep( w + fw, w - fw, d2 );
    // Over/under: alternate at each crossing (checkerboard of crossings).
    float cr = mod( floor( t1 + 0.5 ) + floor( t2 + 0.5 ), 2.0 ); // (t jumps by 6 at the cut: parity unchanged)
    float lod = clamp( log2( max( fwidth( u ) * 1024.0 * 0.4, 1.0 ) ), 0.0, 8.0 );
    // six ribbons a turn make two photos, one there and one back: with 0.3 a ribbon was cut at the angle's jump
    vec3  r1 = imgLod( vec2( t1 / 3.0, u * 0.2 ), lod );
    vec3  r2 = imgLod( vec2( t2 / 3.0 + 0.5, u * 0.2 + 0.3 ), lod );
    float photo = 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 );
    vec3  tint1 = glowColour( r1, vec2( cos( a ), sin( a ) ), hueP * 0.159 );
    vec3  tint2 = glowColour( r2, vec2( sin( a ), cos( a ) ) + 1.0, hueP * 0.159 + 0.3 );
    r1 = mix( tint1 * 0.6, r1, photo ) * ( 0.5 + 0.5 * ( 1.0 - d1 / w ) );
    r2 = mix( tint2 * 0.6, r2, photo ) * ( 0.5 + 0.5 * ( 1.0 - d2 / w ) );
    // Light glowing through the gaps.
    vec3 gap_c = mix( vec3( 0.3, 0.6, 1.0 ), vec3( 1.0, 0.6, 0.3 ), clamp( audioMode, 0.0, 1.0 ) )
                 * ( 0.35 + 0.9 * bass );
    vec3 col = gap_c
               * ( 0.5
                   + 0.5
                         * mix( valueNoise2( vec2( a * 3.0, u ) ), valueNoise2( vec2( ( a - 6.2831853 ) * 3.0, u ) ),
                                seamW( a ) ) );
    if ( cr > 0.5 )
    {
        col = mix( col, r2, in2 );
        col = mix( col, r1 * ( 1.0 - 0.4 * in2 ), in1 );
    }
    else
    {
        col = mix( col, r1, in1 );
        col = mix( col, r2 * ( 1.0 - 0.4 * in1 ), in2 );
    }
    // Edge seams.
    col += vec3( 1.0, 0.95, 0.85 )
           * ( smoothstep( fw * 2.0, 0.0, abs( d1 - w ) ) + smoothstep( fw * 2.0, 0.0, abs( d2 - w ) ) )
           * ( 0.15 + 0.6 * hi );
    // Depth: far end glows.
    col = mix( col, gap_c * 0.6, smoothstep( 2.0, 8.0, z ) );
    col += gap_c * exp( -r * 2.5 ) * 0.5;
    finish( col );
}
