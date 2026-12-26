#version 330 core
/*****************************************************************************\
 *                              TextureCrystalLatticeFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CRYSTAL LATTICE FLIGHT: gliding through the inside of a vast crystal lattice -- an endless
 *  three-dimensional grid of glowing struts meeting at bright nodes, receding in perfect perspective in all
 *  directions, the struts sheathed in the photograph's colours, the whole lattice slowly rolling as we fly
 *  diagonally through it; fog swallows the far rows in the photo's tint.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the lattice rolls (integrated)
 *    audioSpread     -> strut thickness
 *    audioKick       -> the nodes flash (light)
 *    audioMode       -> the light: cool in minor, warm in major
 *    audioSwell      -> the fog (slow)
 *
 *  Knobs: cellP (cell size), glowP (strut glow), fogP (base fog), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP; ///< Cell size knob, 0..1.
uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float fogP;  ///< Fog knob: base fog, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float mode = clamp( audioMode, 0.0, 1.0 );
    float roll = 0.02 * sceneTime + 0.2 * audioPhase;
    vec3  rd = normalize( vec3( p, 1.3 ) );
    rd.xy = rot2( roll ) * rd.xy;
    rd.xz = rot2( 0.35 ) * rd.xz;
    rd.yz = rot2( 0.25 ) * rd.yz;
    float travel = 0.6 * sceneTime + 4.0 * audioAdvance;
    float cs = 1.0 + 0.8 * clamp( cellP, 0.0, 1.0 );
    // The eye flies down a channel of the lattice: the struts run through the cells' middles, so along z at x and y
    // near a whole number of cells nothing is nearer than a fifth of a cell.  On the slanted line ( 0.3, 0.2, 1 )
    // it went through the struts: one filled the frame, then the eye was inside it and out the other side -- the
    // picture another one for ten frames (the rechecks of the catalogue bench, 03.12.2026).
    vec3  ro = vec3( 0.2 * cs * sin( 0.13 * travel ), 0.2 * cs * cos( 0.11 * travel ), travel );
    float r = ( 0.03 + 0.05 * clamp( audioSpread, 0.0, 1.0 ) ) * cs;
    // Sphere-trace the lattice of struts along the three axes.
    float t = 0.05;
    float dmin = 1e3;
    float t_hit = -1.0;
    vec3  hp = ro;
    for ( int i = 0; i < 64; ++i )
    {
        hp = ro + rd * t;
        vec3  q = mod( hp, cs ) - cs * 0.5;
        vec3  a = abs( q );
        float dx = length( q.yz ), dy = length( q.xz ), dz = length( q.xy );
        float d = min( dx, min( dy, dz ) ) - r;
        dmin = min( dmin, d / t );
        if ( d < 0.001 * t )
        {
            t_hit = t;
            break;
        }
        t += d * 0.9;
        if ( t > 40.0 )
            break;
    }
    vec3  lc = mix( vec3( 0.7, 0.85, 1.1 ), vec3( 1.15, 0.9, 0.7 ), mode );
    vec3  gc = glowColour( imgLod( vec2( 0.5 + 0.1 * sin( 0.02 * sceneTime ), 0.5 ), 6.0 ), vec2( travel * 0.02, 0.0 ),
                           hueP * 0.159 );
    float fog_k = ( 0.05 + 0.08 * clamp( fogP, 0.0, 1.0 ) ) * ( 0.7 + 0.8 * swell );
    vec3  col = gc * 0.06;
    if ( t_hit > 0.0 )
    {
        vec3 q = mod( hp, cs ) - cs * 0.5;
        // Which strut: the axis we are closest to.
        float dx = length( q.yz ), dy = length( q.xz ), dz = length( q.xy );
        vec3  n;
        vec2  uv;
        if ( dx < dy && dx < dz )
        {
            n = normalize( vec3( 0.0, q.yz ) );
            uv = vec2( hp.x, atan( q.z, q.y ) );
        }
        else if ( dy < dz )
        {
            n = normalize( vec3( q.x, 0.0, q.z ) );
            uv = vec2( hp.y, atan( q.z, q.x ) );
        }
        else
        {
            n = normalize( vec3( q.xy, 0.0 ) );
            uv = vec2( hp.z, atan( q.y, q.x ) );
        }
        vec3  ph = imgLod( vec2( uv.x * 0.15 + 0.5, uv.y / 3.14159265 ),
                           clamp( log2( t_hit * 2.0 ), 0.0, 7.0 ) ); // angle/pi: the atan cut meets the mirror fold
        float diff = 0.4 + 0.6 * max( dot( n, normalize( vec3( 0.4, 0.8, -0.3 ) ) ), 0.0 );
        vec3  sc = ph * lc * diff;
        // Nodes: bright where all three axes meet.
        float node = exp( -length( q ) / ( r * 3.0 ) );
        // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
        sc += gc * node * ( 0.8 + 0.8 * kick );
        sc += gc * ( 0.1 + 0.4 * clamp( glowP, 0.0, 1.0 ) ) * pow( 1.0 - abs( dot( n, -rd ) ), 3.0 );
        col = mix( sc, gc * 0.25, 1.0 - exp( -t_hit * fog_k ) );
    }
    else
    {
        col = gc * 0.25;
    }
    // Glow halo around near-misses.
    col += gc * exp( -max( dmin, 0.0 ) * 60.0 ) * 0.12 * ( 0.3 + clamp( glowP, 0.0, 1.0 ) );
    finish( col );
}
