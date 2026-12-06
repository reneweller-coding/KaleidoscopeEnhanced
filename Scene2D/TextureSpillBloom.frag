#version 330 core
/*****************************************************************************\
 *                              TextureSpillBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SPILL BLOOM: watercolour spilled on wet paper, blooming -- the photograph's colours flow into the wet
 *  sheet as soft cauliflower blooms ("backruns"), each bloom pushing pigment to its edge where it dries into a
 *  dark, crisp, lacy line, paler pigment left inside; blooms keep opening into each other, and granulating pigment
 *  settles into the paper's grain.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the blooms spread (integrated, jump-free)
 *    audioHarmAdvance -> the blooms' clock steps on with every chord change
 *    audioSpread     -> bloom size
 *    audioRoughness  -> the bloom edges get more cauliflower-like
 *    audioSwell      -> pigment strength (slow)
 *    audioMode       -> the pigment set warms in major
 *
 *  Knobs: bloomsP, granP (granulation), edgeP (edge darkness), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMode;        ///< Mode of the music: 0 minor .. 1 major.

uniform float bloomsP; ///< Blooms knob, 0..1.
uniform float granP;   ///< Gran knob: granulation, 0..1.
uniform float edgeP;   ///< Edge knob: edge darkness, 0..1.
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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.035 * sceneTime + 0.3 * audioAdvance + 0.04 * audioHarmAdvance;
    vec3  paper = vec3( 0.96, 0.95, 0.91 ) * ( 0.96 + 0.04 * valueNoise2( p * 250.0 ) );
    vec3  col = paper;
    float edge_acc = 0.0;
    float size = 0.5 + 0.4 * clamp( audioSpread, 0.0, 1.0 );
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L );
        float gen = floor( T + fl / 3.0 );
        float life = fract( T + fl / 3.0 );
        vec2  q = p / size + hash22( vec2( gen, fl ) ) * 9.0;
        vec2  gi = floor( q );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 id = gi + vec2( i, j );
                // A bloom is there by its lot against the knob -- over a band: the knob is modulated, and a bloom
                // whose lot it crossed stood in the picture, or was gone, from one frame to the next (03.12.2026).
                float there = smoothstep( -0.03, 0.03,
                                          0.4 + 0.4 * clamp( bloomsP, 0.0, 1.0 ) - hash21( id + gen * 2.3 ) );
                if ( there <= 0.0 )
                    continue;
                vec2  c = id + 0.5 + 0.3 * ( hash22( id + gen ) - 0.5 );
                vec2  d = q - c;
                float ang = atan( d.y, d.x );
                vec2  dv = vec2( cos( ang ), sin( ang ) );
                // Cauliflower edge: noise on the circle at two scales.
                float R = ( 0.2 + 0.6 * smoothstep( 0.0, 0.7, life ) ) * ( 0.7 + 0.4 * hash21( id + 4.0 ) );
                float edge_n = 0.15 * ( fbm3( dv * 2.0 + id ) - 0.5 )
                               + ( 0.05 + 0.1 * rough ) * ( fbm3( dv * 7.0 + id + 3.0 ) - 0.5 );
                float r = length( d ) / R + edge_n;
                float inside = smoothstep( 1.0, 0.96, r );
                vec3  ph = imgLod( id * 0.09 + gen * 0.13 + 0.5, 4.0 );
                // The pigment is the photo's hue where the photo has one and the knob's where it is grey, mixed as
                // colours over a band of the saturation.  Chosen by `satOf( ph ) > 0.2`, a bloom changed its colour
                // in one frame when a photo's cross-fade carried the sample across the threshold (the review bench
                // with the scene alone for 78 s, 03.12.2026).
                float hm = 0.05 * clamp( audioMode, 0.0, 1.0 );
                vec2  sv = vec2( 0.5 + 0.35 * swell, 0.9 );
                vec3  pig = mix( hsv2rgb( vec3( fract( hueP * 0.159 + hash21( id ) * 0.4 + hm ), sv ) ),
                                 hsv2rgb( vec3( fract( hueOf( ph ) + hm ), sv ) ),
                                 smoothstep( 0.12, 0.28, satOf( ph ) ) );
                // Pale inside, darker toward the rim (pigment pushed out).
                float load = mix( 0.35, 0.8, smoothstep( 0.2, 0.95, r ) );
                float fade = smoothstep( 0.0, 0.06, life ) * smoothstep( 1.0, 0.75, life ) * there;
                col = mix( col, col * mix( vec3( 1.0 ), pig, load ), inside * fade );
                edge_acc = max( edge_acc, exp( -pow( ( r - 0.98 ) / 0.02, 2.0 ) ) * fade );
            }
    }
    // Dried edges.
    col *= 1.0 - ( 0.3 + 0.4 * clamp( edgeP, 0.0, 1.0 ) ) * edge_acc;
    // Granulation: pigment settling in the paper grain.
    float gran = valueNoise2( p * 180.0 ) * valueNoise2( p * 60.0 + 3.0 );
    col *= 1.0 - 0.25 * clamp( granP, 0.0, 1.0 ) * gran * ( 1.0 - luma( col ) );
    finish( col );
}
