#version 330 core
/*****************************************************************************\
 *                              HitomezashiStitch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HITOMEZASHI STITCH: Japanese hitomezashi sashiko embroidery, endlessly re-stitching itself -- white running
 *  stitches on indigo cloth along every row and column, each line starting on or off the grid according to a
 *  pattern, so that the dashes lock together into surprising closed shapes and labyrinths; the row patterns slowly
 *  change (lines fade out and are re-stitched offset), and the regions they enclose are tinted by the photograph
 *  beneath.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the re-stitching (integrated, jump-free)
 *    audioSpread     -> how many lines stand turned (a bias on their slow waves)
 *    audioKick       -> the thread brightens (light)
 *    audioMode       -> white on indigo in minor, warm cream on madder red in major (blend)
 *    audioRoughness  -> the stitches get uneven
 *    audioSwell      -> the photo tint (slow)
 *
 *  Knobs: gridP (grid size), stitchP (stitch thickness), photoP (photo shading), hueP.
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

uniform float gridP;   ///< Grid knob, 0..1.
uniform float stitchP; ///< Stitch knob: stitch thickness, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
    float S = 12.0 + 12.0 * ( 1.0 - clamp( gridP, 0.0, 1.0 ) );
    vec2  g = p * S;
    vec2  gi = floor( g );
    vec2  f = fract( g );
    float T = 0.05 * sceneTime + 0.35 * audioAdvance;
    // The spread biases the lines' waves: more of them stand turned.  (As a factor of the waves' pace, the music set
    // the pace of a clock that only grows, so every change of it moved the picture by the clock times the change -- a
    // whole new picture within a frame minutes into the scene (03.12.2026).)
    float bias = 0.5 * ( clamp( audioSpread, 0.0, 1.0 ) - 0.5 );
    // Each row/column's offset bit, cross-faded when it changes (continuous):
    // bit(k) = step on a slow per-line wave.
    // Horizontal stitches lie along row y = gi.y, dashes on even or odd x segments.
    float h_row = floor( g.y + 0.5 ), v_col = floor( g.x + 0.5 ); // the nearest horizontal / vertical line
    float h_phase = sin( T * ( 0.5 + 0.5 * hash11( h_row * 1.3 ) ) * 0.65 + hash11( h_row * 2.7 ) * 6.28 ) + bias;
    float v_phase = sin( T * ( 0.5 + 0.5 * hash11( v_col * 1.9 + 7.0 ) ) * 0.65 + hash11( v_col * 3.1 + 7.0 ) * 6.28 )
                    + bias;
    float h_bit = smoothstep( -0.15, 0.15, h_phase ); // 0..1
    float v_bit = smoothstep( -0.15, 0.15, v_phase );
    // Dash on the horizontal line at the bottom edge of this cell: on if (gi.x + bit) is even.
    float h_on_a = mod( gi.x, 2.0 ) < 0.5 ? 1.0 : 0.0; // dash on segment gi.x of that row
    float h_on = mix( h_on_a, 1.0 - h_on_a, h_bit );
    float v_on_a = mod( gi.y, 2.0 ) < 0.5 ? 1.0 : 0.0;
    float v_on = mix( v_on_a, 1.0 - v_on_a, v_bit );
    float w = ( 0.08 + 0.07 * clamp( stitchP, 0.0, 1.0 ) ) * ( 1.0 + rough * 0.4 * ( valueNoise2( g * 3.0 ) - 0.5 ) );
    float px = fwidth( g.x ) * 1.2;
    // Stitch = a dash with rounded ends along the edge, leaving a small gap at the grid points.
    float hd = abs( g.y - h_row );
    float h_ends = smoothstep( 0.02, 0.1, f.x ) * smoothstep( 0.98, 0.9, f.x );
    float h_st = smoothstep( w + px, w - px, hd ) * h_ends * h_on;
    float vd = abs( g.x - v_col );
    float v_ends = smoothstep( 0.02, 0.1, f.y ) * smoothstep( 0.98, 0.9, f.y );
    float v_st = smoothstep( w + px, w - px, vd ) * v_ends * v_on;
    float thread = max( h_st, v_st );
    vec2  uv = p * 0.5 + 0.5;
    vec3  ph = imgLod( uv, 2.5 );
    // Light thread on a deep cloth in both modes: halfway between dark blue and cream, thread and cloth were one tone.
    vec3 cloth = mix( vec3( 0.10, 0.15, 0.34 ), vec3( 0.44, 0.15, 0.12 ), mode );
    cloth = groundOf( p, cloth, 0.6 );
    vec3 tone = mix( cloth, cloth * ( 0.7 + 0.6 * ph ), ( 0.2 + 0.4 * swell ) * clamp( photoP + 0.2, 0.0, 1.2 ) );
    tone *= 0.95 + 0.05 * valueNoise2( g * 12.0 ); // cloth weave
    vec3 thread_c = mix( vec3( 0.95, 0.95, 0.92 ), vec3( 1.0, 0.86, 0.62 ), mode );
    thread_c = mix( thread_c, glowColour( ph, p, hueP * 0.159 ), 0.1 );
    vec3 col = mix( tone, thread_c * ( 1.0 + 0.4 * kick ), thread );
    finish( col );
}
