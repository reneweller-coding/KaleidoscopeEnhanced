#version 330 core
/*****************************************************************************\
 *                              TextureConformalMorph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CONFORMAL MORPH: the photograph streams in a double spiral between two wandering poles -- out of one
 *  point it unrolls, spirals around, and winds down into the other, endlessly repeated and ever smaller toward both
 *  poles, like an Escher double spiral; the map is conformal (every tiny piece of the photo keeps its true shape),
 *  the poles drift across the screen and the spiral's pitch slowly changes.
 *
 *  Continues beyond the frame; mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the stream from pole to pole (integrated, jump-free)
 *    audioPhase      -> the stream turns around the poles (integrated)
 *    audioSpread     -> the poles move apart
 *    audioKick       -> the pole glow flares (light)
 *    audioMode       -> colour temperature: cool in minor, warm in major
 *    audioHigh       -> the seams between repeats glint (light)
 *
 *  Knobs: twistP (spiral pitch: 1 or 2 turns per repeat, blended), repeatP (photo size), glowP (pole glow), hueP.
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
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.

uniform float twistP;  ///< Twist knob, 0..1.
uniform float repeatP; ///< Repeat knob: photo size, 0..1.
uniform float glowP;   ///< Glow / afterglow knob, 0..1.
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

/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   The quotient a / b.
 **/
vec2 cdiv( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / dot( b, b );
}

/**  The photo along the spiral lattice for integer winding (A, B); returns colour.
 *
 * @param L     Log-polar coordinate. (in)
 * @param dL    Its screen derivative (footprint). (in)
 * @param A     First winding number. (in)
 * @param B     Second winding number. (in)
 * @param zoom  Scale. (in)
 * @param flow  Flow phase. (in)
 * @param turn  Turn phase. (in)
 * @param px    Pixel size (antialiasing). (in)
 * @param seam  Receives the seam weight. (out)
 *
 * @return
 *   The photo colour (RGB).
 **/
vec3 spiralSample( vec2 L, vec2 dL, float A, float B, float zoom, float flow, float turn, float px, out float seam )
{
    // Similarity M maps the log's 2*pi jump (0, 2pi) onto (2A, 2B) -> seamless.
    float k = length( vec2( A, B ) ) / 3.14159265;
    float th = atan( -A, B );
    mat2  M = k * mat2( cos( th ), sin( th ), -sin( th ), cos( th ) );
    vec2  uv = M * L;
    uv = uv * zoom + vec2( flow, turn );
    float s = k * zoom * length( dL ); // photo units per pixel
    float lod = clamp( log2( max( s * px * 1024.0, 1.0 ) ), 0.0, 9.0 );
    vec2  fr = abs( fract( uv * 0.5 + 0.5 ) - 0.5 ) * 2.0; // 1 at mirror folds
    seam = exp( -( 1.0 - max( fr.x, fr.y ) ) / max( s * px * 2.0, 1e-4 ) );
    return imgLod( uv, lod );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float sep = 0.22 + 0.18 * clamp( audioSpread, 0.0, 1.0 );
    vec2  mid = 0.15 * vec2( sin( 0.011 * sceneTime ), cos( 0.009 * sceneTime ) );
    float ang = 0.02 * sceneTime + 0.1 * audioPhase;
    vec2  a = mid + sep * vec2( cos( ang ), sin( ang ) );
    vec2  b = mid - sep * vec2( cos( ang ), sin( ang ) );
    // w = log((z - a) / (z - b)) : the two poles.
    vec2 q = cdiv( p - a, p - b );
    vec2 L = vec2( 0.5 * log( max( dot( q, q ), 1e-12 ) ), atan( q.y, q.x ) );
    // |dw/dz| = |1/(z-a) - 1/(z-b)| = |a-b| / (|z-a||z-b|)
    float dmag = length( a - b ) / max( length( p - a ) * length( p - b ), 1e-5 );
    vec2  dL = vec2( dmag, 0.0 );
    float zoom = 1.0 + 1.5 * clamp( repeatP, 0.0, 1.0 );
    float flow = 0.08 * sceneTime + 0.6 * audioAdvance;
    float turn = 0.02 * sceneTime + 0.2 * audioPhase;
    float px = 1.0 / resolution.y;
    float s_a, s_b;
    // a whole number of photos: only then does the way round end where it began.  Between two numbers the one picture
    // melts into the other.
    float z0 = floor( zoom ), zm = smoothstep( 0.35, 0.65, zoom - z0 ), n_a, n_b;
    vec3  c1 = spiralSample( L, dL, 1.0, 1.0, z0, flow, turn, px, s_a );
    vec3  c2 = spiralSample( L, dL, 1.0, 2.0, z0, flow, turn, px, s_b );
    c1 = mix( c1, spiralSample( L, dL, 1.0, 1.0, z0 + 1.0, flow, turn, px, n_a ), zm );
    c2 = mix( c2, spiralSample( L, dL, 1.0, 2.0, z0 + 1.0, flow, turn, px, n_b ), zm );
    s_a = mix( s_a, n_a, zm );
    s_b = mix( s_b, n_b, zm );
    float tw = clamp( twistP, 0.0, 1.0 );
    float wmix = smoothstep( 0.2, 0.8, tw + 0.25 * sin( 0.013 * sceneTime ) );
    vec3  col = mix( c1, c2, wmix );
    float seam = mix( s_a, s_b, wmix );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float lc = luma( col );
    col = max( mix( vec3( lc ), col, 1.35 ), 0.0 ) * mix( vec3( 0.9, 0.97, 1.1 ), vec3( 1.1, 0.97, 0.85 ), mode );
    vec3 gc = glowColour( imgLod( vec2( 0.5 ), 6.0 ), p, hueP * 0.159 );
    col += gc * seam * ( 0.04 + 0.25 * hi );
    // Glow at the poles hides the infinitely small repeats.
    float g = clamp( glowP, 0.0, 1.0 );
    float pa = exp( -length( p - a ) * ( 14.0 - 6.0 * g ) ), pb = exp( -length( p - b ) * ( 14.0 - 6.0 * g ) );
    col = mix( col, gc * ( 0.7 + 1.2 * kick ), clamp( ( pa + pb ) * ( 0.7 + 0.5 * g ), 0.0, 1.0 ) );
    finish( col );
}
