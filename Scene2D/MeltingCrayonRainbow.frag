#version 330 core
/*****************************************************************************\
 *                              MeltingCrayonRainbow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MELTING CRAYON RAINBOW: rows of wax crayons melting down a canvas under a hot-air blower -- along the top of
 *  each band a row of crayons in the photograph's colours, and from each one a glossy rivulet of molten wax runs
 *  down, splitting and splattering, the runs of neighbouring colours braiding together; the drips grow slowly
 *  longer, the bands repeat so the plane is endless.
 *
 *  Mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the wax runs (integrated, jump-free)
 *    audioSpread     -> the runs splay sideways
 *    audioKick       -> the wet wax gleams (light)
 *    audioMode       -> the canvas: black in minor, white in major (blend)
 *    audioRoughness  -> splatter
 *    audioSwell      -> the runs grow longer (slow)
 *
 *  Knobs: crayonP (crayons per band), bandP (band height), photoP (photo colours vs rainbow), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float crayonP; ///< Crayon knob: crayons per band, 0..1.
uniform float bandP;   ///< Band knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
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
    float mode = smoothstep( 0.3, 0.7, clamp( audioMode, 0.0, 1.0 ) );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float bh = 0.7 + 0.6 * clamp( bandP, 0.0, 1.0 );
    float yb = -p.y / bh + 0.3;
    float band = floor( yb );
    float fy = fract( yb ); // 0 at the crayon row, 1 at the band bottom
    float n_c = 12.0 + 16.0 * clamp( crayonP, 0.0, 1.0 );
    float x = p.x * n_c * 0.5 + band * 0.37;
    float ci = floor( x );
    float fx = fract( x ) - 0.5;
    float T = 0.05 * sceneTime + 0.3 * audioAdvance;
    vec3  canvas = mix( vec3( 0.03 ), vec3( 0.95, 0.94, 0.9 ), mode );
    vec3  col = canvas;
    // Crayon colour: rainbow order across, or the photo's colours.
    vec3 rain = hsv2rgb( vec3( fract( ci / n_c + hueP * 0.159 ), 0.85, 0.95 ) );
    vec3 pc = glowColour( imgLod( vec2( ci / n_c * 2.0 + 0.2, band * 0.23 + 0.3 ), 3.0 ), vec2( ci, band ),
                          hueP * 0.159 );
    vec3 cc = mix( rain, pc, clamp( photoP, 0.0, 1.0 ) * 0.8 );
    // Runs: each crayon's rivulet down the band, wobbling, length growing.
    float h = hash21( vec2( ci, band ) );
    float len = ( 0.35 + 0.5 * swell ) * ( 0.5 + 0.5 * h ) * ( 0.8 + 0.2 * sin( T + h * 6.28 ) );
    float spl = 0.08 + 0.2 * clamp( audioSpread, 0.0, 1.0 );
    float wob = spl * ( fbm3( vec2( ci * 3.1, fy * 3.0 ) ) - 0.5 ) * 2.0 * fy;
    float run_w = 0.32 * ( 1.0 - 0.6 * fy / max( len, 0.05 ) ) * ( 0.8 + 0.4 * valueNoise2( vec2( ci, fy * 8.0 ) ) );
    float px = fwidth( x ) * 1.5;
    float run = smoothstep( run_w + px, run_w - px, abs( fx - wob ) ) * step( fy, len );
    // Drip head: a round bead at the end of the run.
    float head = smoothstep( 0.3 + px, 0.3 - px, length( vec2( fx - wob, ( fy - len ) * n_c * 0.5 * bh ) ) ); // round
                                                                                                              // in
                                                                                                              // screen
                                                                                                              // units
    float wax = max( run, head * step( 0.1, len ) );
    // Splatter.
    vec2  sg = vec2( x * 2.0, fy * 20.0 );
    vec2  si = floor( sg );
    float sp = smoothstep( 0.3, 0.15, length( fract( sg ) - 0.25 - 0.5 * hash22( si + band ) ) )
               * step( 0.97 - 0.06 * rough, hash21( si + band * 3.0 ) ) * step( fy, len + 0.2 );
    wax = max( wax, sp );
    // The crayon stub at the top.
    float stub = step( fy, 0.08 ) * smoothstep( 0.42, 0.38, abs( fx ) );
    vec3  wax_c = cc * ( 0.75 + 0.35 * ( 1.0 - abs( fx - wob ) / 0.35 ) );
    wax_c += vec3( 1.0 ) * pow( max( 0.0, 1.0 - abs( fx - wob + 0.1 ) / 0.1 ), 6.0 ) * ( 0.15 + 0.5 * kick ) * run;
    col = mix( col, wax_c, wax );
    col = mix( col, cc * 0.8, stub );
    finish( col );
}
