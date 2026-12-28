#version 330 core
/*****************************************************************************\
 *                              SubstrateCracks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUBSTRATE CRACKS: in the manner of Jared Tarbell's "Substrate" -- straight lines grow across the plane like
 *  cracks, each starting from an existing line at a right angle and running until it hits another, carving the
 *  space into an architectural city map of rectangles and slivers; soft watercolour sand trails along one side of
 *  each crack in colours sampled from the photograph; the map slowly redraws itself region by region.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the cracks grow and the map redraws (integrated, jump-free)
 *    audioSpread     -> crack density
 *    audioKick       -> the crack lines darken (light)
 *    audioMode       -> the paper: white in major, dark with light lines in minor (blend)
 *    audioRoughness  -> the angle of the cracks varies more
 *    audioSwell      -> the colour trails widen (slow)
 *
 *  Knobs: scaleP (map scale), trailP (colour trail width), photoP (photo colours), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float scaleP; ///< Scale knob.
uniform float trailP; ///< Trail knob: colour trail width, 0..1.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
}
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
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

/**  A region's sand colour: the photo's colour at the region's own place, in the scene's tint.
 *
 * @param id  The region. (in)
 *
 * @return
 *   The colour.
 *
 * One function for both pictures of the level that fades in (main()): the modulation moves each number of the source
 * on its own (ShaderModScan), and written out twice only one copy moved -- the two pictures differed by it, and the
 * picture jumped whenever a level came or went (ChairTilingZoom on the review bench: the whole frame 18 % brighter
 * from one frame to the next, 03.12.2026).
 **/
vec3 regionTint( vec2 id )
{
    vec3 pc = imgLod( hash22( id ) * 0.8 + 0.1, 3.0 );
    return glowColour( pc, id * 0.01, hueP * 0.159 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = smoothstep( 0.3, 0.7, clamp( audioMode, 0.0, 1.0 ) );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    // Recursive axis-aligned (slightly tilted) subdivision gives the crack map:
    // each region is split by a crack at a random position, recursively.
    float S = 1.0 + 1.5 * clamp( scaleP, 0.0, 1.0 );
    float tilt = 0.3 + 0.2 * rough * sin( 0.01 * sceneTime );
    vec2  q = rot2( tilt ) * p * S + vec2( 0.01 * sceneTime, 0.0 );
    vec2  lo = floor( q ), hi = lo + 1.0;
    vec2  id = lo;
    float T = 0.05 * sceneTime + 0.3 * audioAdvance;
    float depth = 4.0 + 3.0 * clamp( audioSpread, 0.0, 1.0 );
    float dmin = 9.0;
    float side = 0.0;
    float trail_d = 9.0;
    vec2  trail_id = id;
    // The deepest level fades in: its crack grows out of its start and its two halves take their own colours by
    // w_last.  As `if (float(k) >= depth) break` it came and went whole, from one frame to the next, whenever the
    // sound's spread crossed a third or two thirds -- every region of the picture split or merged at once (2.5 s
    // into the Ambient show that Tools/fade_screen.py measured, 02.12.2026).
    vec2  id_par = id;     // the region before the level that is fading in ...
    float trail_par = 9.0; // ... and its trail
    float w_last = 1.0;
    for ( int k = 0; k < 7; ++k )
    {
        float w = clamp( depth - float( k ), 0.0, 1.0 );
        if ( w <= 0.0 )
            break;
        id_par = id;
        trail_par = trail_d;
        w_last = w;
        float h = hash21( id + float( k ) * 13.1 );
        vec2  sz = hi - lo;
        bool  vert = sz.x > sz.y ? h < 0.8 : h < 0.2;
        // Crack growth: each crack appears over time (continuous): its extent grows from its start.
        float birth = fract( T * 0.3 + hash21( id + 7.0 + float( k ) ) );
        float s = 0.3 + 0.4 * hash21( id + float( k ) * 3.7 );
        if ( vert )
        {
            float x = mix( lo.x, hi.x, s );
            float grown = smoothstep( 0.0, 0.3, birth ) * smoothstep( 1.0, 0.9, birth ) * w;
            float y_end = mix( lo.y, hi.y, grown );
            float d = abs( q.x - x ) + max( q.y - y_end, 0.0 ) * 10.0;
            if ( d < dmin )
            {
                dmin = d;
                side = sign( q.x - x );
            }
            if ( q.x < x )
            {
                hi.x = x;
                id = id * 2.0 + vec2( 1.0, 0.0 );
                trail_d = min( trail_d, x - q.x );
            }
            else
            {
                lo.x = x;
                id = id * 2.0 + vec2( 2.0, 0.0 );
            }
        }
        else
        {
            float y = mix( lo.y, hi.y, s );
            float grown = smoothstep( 0.0, 0.3, birth ) * smoothstep( 1.0, 0.9, birth ) * w;
            float x_end = mix( lo.x, hi.x, grown );
            float d = abs( q.y - y ) + max( q.x - x_end, 0.0 ) * 10.0;
            if ( d < dmin )
            {
                dmin = d;
                side = sign( q.y - y );
            }
            if ( q.y < y )
            {
                hi.y = y;
                id = id * 2.0 + vec2( 0.0, 1.0 );
                trail_d = min( trail_d, y - q.y );
            }
            else
            {
                lo.y = y;
                id = id * 2.0 + vec2( 0.0, 2.0 );
            }
        }
        id = mod( id, 997.0 );
    }
    dmin = min( dmin,
                min( min( q.x - floor( q.x ), ceil( q.x ) - q.x ), min( q.y - floor( q.y ), ceil( q.y ) - q.y ) ) );
    float px = fwidth( q.x ) * 1.2;
    float crack = smoothstep( px * 1.5, 0.0, dmin );
    // Sand-painted colour trail on one side of each crack.
    vec3 pc = regionTint( id );
    if ( w_last < 1.0 )
    { // the level that is fading in: from its parent's colour and trail to its own
        pc = mix( regionTint( id_par ), pc, w_last );
        trail_d = mix( trail_par, trail_d, w_last );
    }
    float tw = 0.02 + 0.06 * clamp( trailP, 0.0, 1.0 ) * ( 0.6 + 0.8 * swell );
    float grain = valueNoise2( p * 700.0 ); // sand grain (smooth noise, no pixel grid)
    float trail = exp( -trail_d / tw ) * step( grain, exp( -trail_d / tw ) * 0.9 );
    vec3  paper = vec3( 0.96, 0.95, 0.92 );
    paper = groundOf( p, paper, 0.9 );
    vec3 light_v = mix( paper, pc * 0.9, trail * clamp( photoP + 0.3, 0.0, 1.3 ) * 0.7 );
    light_v = mix( light_v, vec3( 0.05 ) * ( 1.0 - 0.5 * kick ), crack );
    vec3 dark_v = mix( vec3( 0.03, 0.03, 0.04 ), pc * 0.8, trail * 0.7 );
    dark_v = mix( dark_v, vec3( 0.9 ) * ( 1.0 + 0.3 * kick ), crack );
    finish( mix( dark_v, light_v, mode ) );
}
