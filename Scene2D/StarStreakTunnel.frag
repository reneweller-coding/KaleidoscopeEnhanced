#version 330 core
/*****************************************************************************\
 *                              StarStreakTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STAR STREAK TUNNEL: the jump to light speed -- thousands of stars stretch into streaks that race outward from
 *  the centre, each streak coloured from the photograph (which lines a faint tunnel behind them), longer and
 *  brighter the faster we go; the streaks come in waves, a soft glow sits at the vanishing point, and the whole
 *  starfield slowly rolls.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioSpread     -> streak length (the sense of speed)
 *    audioKick       -> the streaks flare (light)
 *    audioPhase      -> the starfield rolls (integrated)
 *    audioMode       -> colour: blue-white in minor, the photo's warm colours in major
 *    audioSwell      -> the tunnel behind shows (slow)
 *
 *  Knobs: densityP (stars), widthP (streak width), tunnelP (tunnel brightness), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float widthP;   ///< Width knob, 0..1.
uniform float tunnelP;  ///< Tunnel knob: tunnel brightness, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float r = max( length( p ), 1e-4 );
    float a = atan( p.y, p.x ) + 0.02 * sceneTime + 0.2 * audioPhase;
    float travel = 0.5 * sceneTime + 4.0 * audioAdvance;
    // The tunnel behind (faint).
    float z = 0.4 / r;
    vec2  cs = vec2( cos( a ), sin( a ) );
    float fw = max( length( fwidth( cs ) ) / 3.14159265, fwidth( z ) * 0.3 ) * 1024.0;
    vec3  tun = imgLod( vec2( a / 3.14159265, ( z + travel ) * 0.3 ), clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) );
    vec3  col = tun * ( 0.04 + 0.2 * clamp( tunnelP, 0.0, 1.0 ) ) * ( 0.5 + swell ) * exp( -z * 0.1 );
    // Streaks: angular bins (even count), several stars per bin at their own depths.
    float N = 2.0 * floor( 60.0 + 80.0 * clamp( densityP, 0.0, 1.0 ) );
    float sa = a / 6.2831853 * N;
    float bin = floor( sa );
    float fa = fract( sa ) - 0.5;
    float len = 0.6 + 2.0 * clamp( audioSpread, 0.0, 1.0 );
    float w_a = ( 0.08 + 0.2 * clamp( widthP, 0.0, 1.0 ) );
    for ( int k = -1; k <= 1; ++k )
    {
        float b = mod( bin + float( k ), N );
        for ( int s = 0; s < 3; ++s )
        {
            float fs = float( s );
            float h = hash21( vec2( b, fs ) );
            float off = ( hash21( vec2( b, fs + 7.0 ) ) - 0.5 ) * 0.7; // angular offset inside the bin
            // Star depth cycles toward us; screen radius r = 0.4 / z.
            float zc = mod( h * 6.0 - travel * ( 0.8 + 0.4 * hash21( vec2( b, fs + 3.0 ) ) ), 6.0 ) + 0.3;
            float r0 = 0.4 / zc;                                                           // head
            float r1 = 0.4 / ( zc + len * ( 0.5 + 0.5 * hash21( vec2( b, fs + 5.0 ) ) ) ); // tail
            float along = smoothstep( r1, r0, r ) * step( r, r0 + 0.002 );
            float fade = smoothstep( 0.3, 0.6, zc ) * smoothstep( 6.3, 4.5, zc ); // born far, gone before the wrap
            float d_a = abs( fa - float( k ) - off ) / max( w_a, 1e-3 );
            float lat = exp( -d_a * d_a * 2.0 );
            vec3  sc = mix( vec3( 0.7, 0.85, 1.0 ),
                            glowColour( imgLod( vec2( b / N, h ), 3.0 ), vec2( b, fs ), hueP * 0.159 ),
                            0.3 + 0.6 * mode );
            col += sc * lat * along * along * fade * ( 0.8 + 1.2 * kick ) * ( 0.5 + 0.8 / ( zc + 0.5 ) );
        }
    }
    // Glow at the vanishing point.
    vec3 gc = glowColour( imgLod( vec2( 0.5 ), 6.0 ), vec2( travel * 0.02, 0.0 ), hueP * 0.159 );
    col += gc * exp( -r * 12.0 ) * ( 0.6 + 0.8 * swell );
    // x2.50 (17.10.2026): the screen showed 0.018 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    finish( col * 2.50 );
}
