#version 330 core
/*****************************************************************************\
 *                              BoogieWoogieGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BOOGIE WOOGIE GRID: Mondrian's Broadway Boogie Woogie set to music -- a city grid of yellow streets on white,
 *  each street dotted with small blocks of red, blue and grey that race along like traffic lights and taxis, larger
 *  coloured blocks sitting in the squares between, some holding a small window of the photograph; the street
 *  pattern is endless and the traffic never stops.
 *
 *  Mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the traffic moves (integrated, jump-free)
 *    audioSpread     -> the traffic density
 *    audioKick       -> the blocks light up (light)
 *    audioMode       -> the ground: grey night in minor, white day in major
 *    audioRoughness  -> the street widths vary
 *    audioSwell      -> the photo windows glow (slow)
 *
 *  Knobs: gridP (grid density), blockP (block size), photoP (photo windows), hueP.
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

uniform float gridP;  ///< Grid knob, 0..1.
uniform float blockP; ///< Block knob: block size, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  One of the four colours of Mondrian's Broadway Boogie Woogie.
 *
 * @param k  Index of the colour (taken modulo 4). (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 bwPal( float k )
{
    k = mod( k, 4.0 );
    return k < 1.0
               ? vec3( 0.85, 0.12, 0.1 )
               : ( k < 2.0 ? vec3( 0.1, 0.22, 0.7 ) : ( k < 3.0 ? vec3( 0.95, 0.85, 0.1 ) : vec3( 0.7, 0.7, 0.72 ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float S = 3.0 + 3.0 * clamp( gridP, 0.0, 1.0 );
    vec2  g = p * S + vec2( 0.02, 0.01 ) * sceneTime;
    vec2  gi = floor( g );
    vec2  f = fract( g );
    // Streets: bands along the cell borders, width varying per street.
    float wx = 0.07 + 0.04 * rough * ( hash11( gi.x * 1.3 ) - 0.5 ) * 2.0;
    float wy = 0.07 + 0.04 * rough * ( hash11( gi.y * 2.7 + 5.0 ) - 0.5 ) * 2.0;
    float on_v = step( f.x, wx ); // vertical street at the left edge
    float on_h = step( f.y, wy ); // horizontal street at the bottom edge
    vec3  ground = mix( vec3( 0.5, 0.5, 0.52 ), vec3( 0.95, 0.94, 0.9 ), mode );
    ground = groundOf( p, ground, 0.8 );
    vec3 col = ground;
    // Blocks in the squares.
    float bh = hash21( gi + 3.0 );
    if ( bh < 0.35 )
    {
        vec2 bc = vec2( 0.3 + 0.4 * hash21( gi + 5.0 ), 0.3 + 0.4 * hash21( gi + 7.0 ) );
        vec2 bs = ( 0.12 + 0.2 * clamp( blockP, 0.0, 1.0 ) )
                  * vec2( 0.7 + 0.6 * hash21( gi + 9.0 ), 0.7 + 0.6 * hash21( gi + 11.0 ) );
        vec2 d = abs( f - bc ) - bs;
        if ( max( d.x, d.y ) < 0.0 )
        {
            col = bwPal( floor( bh * 40.0 ) );
            // Some blocks hold a window of the photo.
            if ( hash21( gi + 13.0 ) < 0.5 * clamp( photoP, 0.0, 1.0 ) )
            {
                vec2 wd = abs( f - bc ) - bs * 0.55;
                if ( max( wd.x, wd.y ) < 0.0 )
                    col = imgLod( ( f - bc ) / bs * 0.2 + hash22( gi ), 1.0 ) * ( 0.8 + 0.5 * swell );
            }
        }
    }
    // Streets: yellow with traffic blocks.
    float T = 0.4 * sceneTime + 2.5 * audioAdvance;
    float dens = 0.3 + 0.5 * clamp( audioSpread, 0.0, 1.0 );
    if ( on_v > 0.5 || on_h > 0.5 )
    {
        col = vec3( 0.95, 0.82, 0.12 );
        // Traffic along the street: small squares, moving.
        float along = on_v > 0.5 ? g.y : g.x;
        float lane = on_v > 0.5 ? gi.x : gi.y + 100.0;
        float dir = mod( lane, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float x = along * 12.0 + dir * T * ( 0.6 + 0.6 * hash11( lane ) );
        float ci = floor( x );
        float fx = fract( x );
        float h = hash21( vec2( ci, lane ) );
        if ( h < dens && fx > 0.15 && fx < 0.85 )
        {
            col = bwPal( floor( h * 40.0 ) + 1.0 ) * ( 1.0 + 0.6 * kick * step( 0.5, hash21( vec2( lane, ci ) ) ) );
        }
    }
    col = mix( col, col * glowColour( imgLod( p * 0.5 + 0.5, 6.0 ), p, hueP * 0.159 ) * 1.3, 0.05 );
    finish( col );
}
