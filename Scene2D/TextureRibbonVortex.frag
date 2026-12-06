#version 330 core
/*****************************************************************************\
 *                              TextureRibbonVortex.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE RIBBON VORTEX: broad ribbons of the photograph spiral down into a vortex -- two sets of curling bands,
 *  one winding clockwise, the other counter-clockwise, weave over and under each other as they are drawn toward the
 *  bright eye in the centre; each ribbon is curved like silk, dark at its folded edges and catching a sheen along
 *  its crown, the photo streaming along it.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the ribbons stream inward (integrated, jump-free)
 *    audioPhase      -> the vortex turns (integrated)
 *    audioSpread     -> ribbon width
 *    audioKick       -> the crown sheen flares (light)
 *    audioMode       -> the eye's colour: cool in minor, warm in major
 *    audioSwell      -> the eye's glow (slow)
 *
 *  Knobs: pitchP (spiral tightness), weaveP (how much the second set shows), zoomP (photo scale), hueP.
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

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float weaveP; ///< Weave knob: how much the second set shows, 0..1.
uniform float zoomP;  ///< Zoom knob, 0..1.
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

/**  One family of log-spiral ribbons: returns colour (rgb) and coverage (a).
 *
 * @param lr      Log radius. (in)
 * @param a       Angle (radians). (in)
 * @param n       Number of ribbons. (in)
 * @param k       Spiral pitch. (in)
 * @param flow    Flow phase along the ribbons. (in)
 * @param turn    Turn phase across them. (in)
 * @param width   Width of a ribbon. (in)
 * @param seed    Seed of the family. (in)
 * @param fwA     Screen-space width of the angle (antialiasing). (in)
 * @param bidOut  Receives the ribbon index. (out)
 *
 * @return
 *   The colour (rgb) and coverage (a).
 **/
vec4 ribbons( float lr, float a, float n, float k, float flow, float turn, float width, float seed, float fwA,
              out float bidOut )
{
    // Band coordinate across the ribbons, and the length coordinate along them.
    float b = ( a + turn ) * n / 6.2831853 + lr * k;
    float along = lr - flow;
    float fb = fract( b );
    float bid = floor( b );                                          // ribbon index (space)
    float c = abs( fb - 0.5 ) * 2.0;                                 // 0 at the ribbon's crown
    float px = fwA * n / 6.2831853 + fwidth( lr ) * abs( k ) + 1e-4; // no spike at the atan cut
    bidOut = bid;
    float cover = smoothstep( width + px, width - px, c );
    // Photo along the ribbon; n bands per turn -> bid wraps with period n.
    float bw = mod( bid, n );
    vec2  uv = vec2( along * 0.6, ( fb - 0.5 ) * 0.5 + bw * 0.37 + seed );
    float fw = max( fwidth( lr ) * 0.6, px * 0.5 ) * 1024.0;
    vec3  ph = imgLod( uv, clamp( log2( max( fw, 1.0 ) ), 0.0, 9.0 ) );
    // Silk shading: dark folded edges, sheen at the crown.
    float shade = 0.35 + 0.65 * sqrt( max( 0.0, 1.0 - ( c / max( width, 1e-3 ) ) * ( c / max( width, 1e-3 ) ) ) );
    return vec4( ph * shade, cover );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float r = max( length( p ), 1e-4 );
    float a = atan( p.y, p.x );
    float lr = log( r );
    float fwA = length( fwidth( vec2( cos( a ), sin( a ) ) ) );
    float k = 1.5 + 3.0 * clamp( pitchP, 0.0, 1.0 );
    float flow = 0.12 * sceneTime + 0.8 * audioAdvance;
    float turn = 0.05 * sceneTime + 0.3 * audioPhase;
    float width = 0.5 + 0.35 * clamp( audioSpread, 0.0, 1.0 );
    float z = 0.7 + 0.8 * clamp( zoomP, 0.0, 1.0 );
    float id_a, id_b;
    vec4  A = ribbons( lr * z, a, 6.0, k, flow, turn, width, 0.0, fwA, id_a );
    vec4  B = ribbons( lr * z, -a, 4.0, k * 0.8, flow * 0.8, turn * 0.7, width * 0.8, 0.5, fwA, id_b );
    // Weave: which family is on top alternates along the crossings.
    float over = mod( id_a + id_b, 2.0 ); // true weave: alternates at every crossing
    float wv = clamp( weaveP, 0.0, 1.0 );
    vec3  col = vec3( 0.02 );
    vec3  top = mix( A.rgb, B.rgb, over );
    float top_a = mix( A.a, B.a * wv, over );
    vec3  bot = mix( B.rgb, A.rgb, over );
    float bot_a = mix( B.a * wv, A.a, over );
    col = mix( col, bot * 0.7, bot_a );
    col = mix( col, top, top_a );
    // Shadow of the top ribbon's edge on the lower one.
    col *= 1.0 - 0.3 * bot_a * ( 1.0 - top_a );
    vec3  gc = glowColour( imgLod( vec2( 0.5 + 0.1 * sin( 0.02 * sceneTime ), 0.5 ), 6.0 ), vec2( flow * 0.05, 0.0 ),
                           hueP * 0.159 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    gc = mix( gc, gc * mix( vec3( 0.8, 0.9, 1.2 ), vec3( 1.2, 0.9, 0.7 ), mode ), 0.5 );
    col += gc * top_a
           * pow( max( 0.0, 1.0 - abs( fract( ( a + turn ) * 6.0 / 6.2831853 + lr * z * k ) - 0.5 ) * 4.0 ), 6.0 )
           * ( 0.1 + 0.6 * kick );
    // The eye.
    col = mix( col, gc * ( 0.8 + 1.0 * swell ), exp( -r * 9.0 ) );
    finish( col );
}
