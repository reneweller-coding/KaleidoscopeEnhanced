#version 330 core
/*****************************************************************************\
 *                              PollockDripField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLLOCK DRIP FIELD: an all-over drip painting building itself -- long looping skeins of paint in several colours
 *  are poured across the canvas, each skein a thin wandering line that thickens into pools where the hand slowed
 *  and thins into threads where it flew, splatters beside it; layer on layer the web grows dense, older layers
 *  slowly fade back so it never clogs.
 *
 *  The colours come from the photograph, the canvas is raw linen.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the pouring (integrated, jump-free)
 *    audioSpread     -> the skeins loop wider
 *    audioRoughness  -> more splatter
 *    audioKick       -> the paint gleams (light)
 *    audioMode       -> palette: black-white-grey in minor, the photo's colours in major (blend)
 *    audioSwell      -> the web gets denser (slow)
 *
 *  Knobs: layerP (layers), lineP (line weight), canvasP (canvas tone), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float layerP;  ///< Layer knob, 0..1.
uniform float lineP;   ///< Line knob: line weight, 0..1.
uniform float canvasP; ///< Canvas knob: canvas tone, 0..1.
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  One skein: an isoline of a warped noise field, with varying thickness.
 *
 * @param x      The point. (in)
 * @param seed   Seed of the skein. (in)
 * @param T      Time. (in)
 * @param loop   Looping of the line. (in)
 * @param thick  Receives the line's thickness there. (out)
 *
 * @return
 *   The skein's coverage.
 **/
float skein( vec2 x, float seed, float T, float loop, out float thick )
{
    vec2  q = x * ( 1.5 + 0.5 * seed ) + seed * 7.3;
    vec2  w = vec2( fbm3( q * loop + vec2( T, 0.0 ) ), fbm3( q * loop + vec2( 0.0, T ) + 4.0 ) ) - 0.5;
    float f = fbm3( q + w * 2.5 );
    float e = 0.004;
    float fx = fbm3( q + vec2( e, 0.0 ) + w * 2.5 ), fy = fbm3( q + vec2( 0.0, e ) + w * 2.5 );
    float g = length( vec2( fx - f, fy - f ) ) / e * ( 1.5 + 0.5 * seed ) + 1e-3;
    thick = 0.4 + 1.6 * smoothstep( 0.3, 0.8, fbm3( q * 3.0 + 9.0 + seed ) ); // pools and threads
    return abs( f - 0.5 ) / g;                                                // distance to the line (screen units)
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = smoothstep( 0.2, 0.8, clamp( audioMode, 0.0, 1.0 ) );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec3  linen = mix( vec3( 0.86, 0.81, 0.7 ), vec3( 0.62, 0.58, 0.52 ), clamp( canvasP, 0.0, 1.0 ) );
    linen = groundOf( p, linen, 0.85 );
    linen *= 0.95 + 0.05 * valueNoise2( p * vec2( 300.0, 290.0 ) );
    vec3  col = linen;
    float n_l = 3.0 + 4.0 * clamp( layerP, 0.0, 1.0 ) + 2.0 * swell;
    float loop = 0.6 + 1.0 * clamp( audioSpread, 0.0, 1.0 );
    float w0 = ( 0.008 + 0.010 * clamp( lineP, 0.0, 1.0 ) );
    float T = 0.02 * sceneTime + 0.15 * audioAdvance;
    for ( int k = 0; k < 9; ++k )
    {
        float fk = float( k );
        float on = smoothstep( fk - 0.5, fk + 0.5, n_l - 0.5 );
        if ( on <= 0.0 )
            break;
        // Each layer lives a while, then fades as a new one replaces it (continuous).
        float life = fract( T * 0.5 + fk / 9.0 );
        float gen = floor( T * 0.5 + fk / 9.0 );
        float seed = hash11( fk * 3.7 + gen * 1.31 );
        float alpha = smoothstep( 0.0, 0.2, life ) * smoothstep( 1.0, 0.75, life ) * on;
        float thick;
        float d = skein( p, seed, T * 0.3, loop, thick );
        float w = w0 * thick;
        float px = 1.0 / resolution.y;
        float paint = smoothstep( w + px, w - px, d );
        // Splatter beside the line: round drops.
        vec2  sg = p * 45.0 + seed * 50.0;
        vec2  si = floor( sg );
        float drop = smoothstep( 0.3, 0.1, length( fract( sg ) - 0.25 - 0.5 * hash22( si ) ) )
                     * step( 0.965 - 0.05 * rough, hash21( si + seed ) ) * exp( -d / 0.05 );
        paint = max( paint, drop );
        vec3 pc = imgPalette( fract( seed * 1.7 + hueP * 0.159 ) );
        pc = pc / max( max( pc.r, max( pc.g, pc.b ) ), 0.2 ) * 0.8;
        pc = mix( pc, glowColour( pc, vec2( seed * 9.0, 0.0 ), hueP * 0.159 + seed ), 0.5 );
        float grey = hash11( seed * 9.0 );
        vec3  bw = grey < 0.4 ? vec3( 0.05 ) : ( grey < 0.7 ? vec3( 0.92, 0.9, 0.85 ) : vec3( 0.45 ) );
        vec3  c = mix( bw, pc, mode );
        // Gloss on the wet paint.
        c += vec3( 1.0 ) * smoothstep( w * 0.6, 0.0, d ) * 0.12 * ( 1.0 + 2.0 * kick );
        col = mix( col, c, paint * alpha );
    }
    finish( col );
}
