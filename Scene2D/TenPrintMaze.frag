#version 330 core
/*****************************************************************************\
 *                              TenPrintMaze.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEN PRINT MAZE: the famous one-line maze, alive -- every cell holds a diagonal, "/" or "\", and together they
 *  form an endless labyrinth; the diagonals slowly rotate from one to the other in waves (cross-faded smoothly,
 *  never jumping), so corridors open and close across the maze; the lines glow in the photograph's colours, and
 *  pulses of light race along them.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flip waves and the pulses (integrated, jump-free)
 *    audioSpread     -> the flip waves spread
 *    audioKick       -> the pulses flare (light)
 *    audioMode       -> glowing lines on black in minor, dark lines on light in major (blend)
 *    audioRoughness  -> line width varies
 *    audioSwell      -> the photo in the cells (slow)
 *
 *  Knobs: cellP (cell size), lineP (line width), photoP (photo colours), hueP.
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

uniform float cellP;  ///< Cell size knob, 0..1.
uniform float lineP;  ///< Line knob: line width, 0..1.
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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
    float S = 8.0 + 12.0 * ( 1.0 - clamp( cellP, 0.0, 1.0 ) );
    vec2  g = p * S + vec2( 0.1, 0.05 ) * sceneTime;
    vec2  gi = floor( g );
    vec2  f = fract( g );
    float T = 0.2 * sceneTime + 1.2 * audioAdvance;
    float w = ( 0.05 + 0.08 * clamp( lineP, 0.0, 1.0 ) ) * ( 1.0 + rough * 0.5 * ( fbm3( p * 3.0 ) - 0.5 ) );
    float px = fwidth( g.x ) * 1.2;
    // Lines of this cell and its neighbours (segments with round ends, so the
    // maze's corridors join without gaps); each cell's diagonal is a cross-fade
    // of both orientations driven by a slow wave.
    float line = 0.0, dmin = 1e3, along = 0.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 c = gi + vec2( i, j );
            // The flip waves lie on the screen, not on the drifting cells: the cells' number grows with the drift, and
            // its product with the spread moved the waves by the clock times every change of it (03.12.2026).
            float wave = sin( dot( c - vec2( 0.1, 0.05 ) * sceneTime, vec2( 0.21, 0.13 ) )
                                  * ( 1.0 + clamp( audioSpread, 0.0, 1.0 ) )
                              - T + hash21( c ) * 2.0 );
            float o = smoothstep( -0.3, 0.3, wave );
            float d1 = sdSeg( g, c, c + 1.0 );
            float d2 = sdSeg( g, c + vec2( 1.0, 0.0 ), c + vec2( 0.0, 1.0 ) );
            float lc = mix( smoothstep( w + px, w - px, d1 ), smoothstep( w + px, w - px, d2 ), o );
            if ( lc > line )
            {
                line = lc;
                along = dot( g - c, mix( vec2( 0.5 ), vec2( 0.5, -0.5 ), o ) ) + dot( c, vec2( 0.5 ) );
            }
            dmin = min( dmin, mix( d1, d2, o ) );
        }
    // Pulses along the lines.
    float pulse = pow( max( 0.0, sin( along * 3.0 - T * 3.0 ) ), 12.0 );
    vec2  uv = p * 0.5 + 0.5; // continuous: no cell checker
    vec3  ph = imgLod( uv, 2.0 );
    vec3  lc = glowColour( ph, p * 2.0, hueP * 0.159 );
    vec3  glow_lines = lc * line * ( 0.7 + ( 0.8 + 1.5 * kick ) * pulse ) + lc * exp( -min( dmin, 0.5 ) / 0.06 ) * 0.15;
    vec3  bg = ph * ( 0.04 + 0.2 * swell * clamp( photoP + 0.3, 0.0, 1.3 ) );
    vec3  dark = glow_lines + bg;
    vec3  light = mix( vec3( 0.94, 0.92, 0.88 ) * ( 0.8 + 0.3 * ph * clamp( photoP, 0.0, 1.0 ) ), lc * 0.25, line )
                  + lc * pulse * line * kick * 0.5;
    finish( mix( dark, light, mode ) );
}
