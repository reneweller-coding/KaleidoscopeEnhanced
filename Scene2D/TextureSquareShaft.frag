#version 330 core
/*****************************************************************************\
 *                              TextureSquareShaft.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SQUARE SHAFT: flying down an endless square shaft whose four walls are lined with the photograph -- the
 *  shaft twists slowly around its axis as it goes deeper, so the corners spiral away into the distance; the corners
 *  are lit by lines of light with pulses racing along them, square frames of light rush past, and the far end
 *  glows.
 *
 *  Each wall is shaded by its own angle to a slowly circling light.  The walls continue beyond the frame;
 *  mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight down the shaft (integrated, jump-free)
 *    audioPhase      -> the shaft's roll (integrated)
 *    audioSpread     -> how strongly the shaft twists with depth
 *    audioKick       -> pulses on the corner lines and frames (light)
 *    audioMode       -> the light: cool in minor, warm in major
 *    audioSwell      -> the glow at the far end (slow)
 *
 *  Knobs: twistP, frameP (frame spacing), wallZoomP, hueP.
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

uniform float twistP;    ///< Twist knob, 0..1.
uniform float frameP;    ///< Frame knob: frame spacing, 0..1.
uniform float wallZoomP; ///< Wall zoom knob, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float travel = 0.4 * sceneTime + 3.0 * audioAdvance;
    float roll = 0.03 * sceneTime + 0.3 * audioPhase;
    float tw = ( 0.04 + 0.12 * clamp( twistP, 0.0, 1.0 ) ) * ( 0.5 + clamp( audioSpread, 0.0, 1.0 ) );
    // Depth by fixed point: the square's rotation depends on its depth.
    float z = 1.0 / max( length( p ), 1e-3 );
    vec2  r = p;
    for ( int i = 0; i < 4; ++i )
    {
        r = rot2( roll + tw * z ) * p;
        z = 0.5 / max( max( abs( r.x ), abs( r.y ) ), 1e-3 );
    }
    // Which wall, and where along it: a perimeter coordinate that runs on
    // continuously around the four walls (0..8).
    float per;
    if ( abs( r.x ) > abs( r.y ) )
        per = r.x > 0.0 ? 1.0 + r.y / abs( r.x ) : 5.0 - r.y / abs( r.x );
    else
        per = r.y > 0.0 ? 3.0 - r.x / abs( r.y ) : 7.0 + r.x / abs( r.y );
    per = mod( per + 1.0, 8.0 );      // wall k spans [2k, 2k+2]
    float wall = floor( per * 0.5 );  // (space, not time)
    float s = per - 2.0 * wall - 1.0; // -1..1 across the wall
    // The photo on the walls (mirror period 2 -> the wrap at 8 is seamless).
    float wz = 0.3 + 0.5 * clamp( wallZoomP, 0.0, 1.0 );
    vec2  uv = vec2( per * 0.5, ( z + travel ) * wz ); // 8 * 0.5 = 4: whole mirror periods
    float fw_p = min( fwidth( per ), fwidth( mod( per + 4.0, 8.0 ) ) );
    float fw = max( fw_p * 0.5, fwidth( z ) * wz ) * 1024.0;
    vec3  wall_c = imgLod( uv, clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) );
    // Wall shading from a slowly circling light.
    float wa = wall * 1.5707963 + roll;
    float light_a = 0.2 * sceneTime;
    float shade = 0.7 + 0.35 * cos( wa - light_a );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  lc = mix( vec3( 0.6, 0.8, 1.1 ), vec3( 1.15, 0.85, 0.55 ), mode );
    vec3  glow_c = glowColour( imgLod( vec2( 0.5 + 0.1 * sin( 0.02 * sceneTime ), 0.5 ), 6.0 ),
                               vec2( travel * 0.05, 0.0 ), hueP * 0.159 );
    vec3  col = wall_c * shade * lc * 1.2;
    // Corner lines with pulses racing along.
    float px = fw_p * 1.5 + 1e-4;
    float corner = exp( -pow( ( 1.0 - abs( s ) ) / px, 2.0 ) * 0.5 );
    float pulse = pow( 0.5 + 0.5 * sin( ( z + travel ) * 1.5 - 4.0 * sceneTime + wall * 1.3 ), 8.0 );
    col += glow_c * corner * ( 0.4 + ( 1.0 + 1.5 * kick ) * pulse );
    // Frames of light every few units.
    float fs = 0.8 + 1.6 * clamp( frameP, 0.0, 1.0 );
    float fz = ( z + travel ) / fs;
    float fd = abs( fract( fz ) - 0.5 ) * 2.0; // 1 at a frame
    float frame = smoothstep( 1.0 - fwidth( fz ) * 3.0, 1.0, fd );
    col += mix( glow_c, vec3( 1.0 ), 0.3 ) * frame * ( 0.5 + 1.2 * kick );
    // Depth fog to the glowing end.
    float fog = exp( -z * 0.18 );
    vec3  end_c = glow_c * ( 0.25 + 0.6 * swell );
    col = mix( end_c, col, fog );
    col += end_c * exp( -length( p ) * 12.0 ) * 1.5;
    finish( col );
}
