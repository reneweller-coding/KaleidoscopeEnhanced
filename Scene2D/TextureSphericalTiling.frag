#version 330 core
/*****************************************************************************\
 *                              TextureSphericalTiling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SPHERICAL TILING: a field of turning globes -- a lattice of spheres, each one tiled like a football or a
 *  disco ball with facets holding the photograph, rotating on its own tilted axis, lit from one side with a bright
 *  specular glint and a shadowed terminator; the spheres are packed tightly and drift slowly across the view.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the globes turn (integrated, jump-free)
 *    audioSpread     -> globe size
 *    audioKick       -> the glints flash (light)
 *    audioMode       -> the light: cool in minor, warm in major
 *    audioHigh       -> facet sparkles (light)
 *    audioSwell      -> the terminator softens (slow)
 *
 *  Knobs: facetP (facets), tiltP (axis tilt), mirrorP (mirror-ball vs. photo), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float facetP;  ///< Facet knob: facets, 0..1.
uniform float tiltP;   ///< Tilt knob, 0..1.
uniform float mirrorP; ///< Mirror knob: mirror-ball vs. photo, 0..1.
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float S = 2.5 + 2.0 * ( 1.0 - clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p * S + vec2( 0.02, 0.01 ) * sceneTime;
    // Hex packing of spheres.
    const vec2 s = vec2( 1.0, 1.7320508 );
    vec2       a = mod( g, s ) - s * 0.5;
    vec2       b = mod( g - s * 0.5, s ) - s * 0.5;
    vec2       l = dot( a, a ) < dot( b, b ) ? a : b;
    vec2       cid = g - l;
    cid = floor( cid / ( s * 0.5 ) + 0.5 ) * ( s * 0.5 ); // exact centre: hashes must not see rounding noise
    float R = 0.49;
    float r = length( l );
    float px = fwidth( g.x ) * 1.2;
    float inside = smoothstep( R + px, R - px, r );
    vec3  lc = mix( vec3( 0.75, 0.88, 1.1 ), vec3( 1.15, 0.92, 0.7 ), mode );
    vec3  col = vec3( 0.01, 0.01, 0.015 );
    // Sphere normal.
    vec2  ln = l / R;
    float zz = sqrt( max( 0.0, 1.0 - dot( ln, ln ) ) );
    vec3  n = vec3( ln, zz );
    // Rotate the sphere: tilted axis, turning.
    float h = hash21( cid );
    float tilt = ( 0.2 + 0.8 * clamp( tiltP, 0.0, 1.0 ) ) * ( h - 0.5 ) * 2.0;
    float spin = ( 0.5 + 0.5 * h ) * ( 0.4 * sceneTime + 2.5 * audioAdvance ) + h * 6.28;
    vec3  v = n;
    v.yz = rot2( tilt ) * v.yz;
    v.xz = rot2( spin ) * v.xz;
    // Facets: latitude/longitude cells (even longitudes, seamless at the wrap).
    float nf = 5.0 + 7.0 * clamp( facetP, 0.0, 1.0 );
    float lat = asin( clamp( v.y, -1.0, 1.0 ) );
    float lon = atan( v.z, v.x );
    float li = floor( ( lat / 3.14159265 + 0.5 ) * nf );
    float n_lon = 2.0 * max( 1.0, floor( nf * cos( ( li + 0.5 ) / nf * 3.14159265 - 1.5708 ) ) );
    float lo = floor( ( lon / 6.2831853 + 0.5 ) * n_lon );
    vec2  fid = vec2( li, mod( lo, n_lon ) );
    // Facet normal: flat per facet (mirror-ball look).
    float flat_ = hash21( fid + cid );
    vec2  fuv = vec2( ( fid.y + 0.5 ) / n_lon, ( li + 0.5 ) / nf );
    vec3  ph = imgLod( fuv * 0.8 + hash22( cid ) * 0.5, 2.0 );
    vec3  photo_c = mix( ph, glowColour( ph, fid, hueP * 0.159 ), 0.3 );
    vec3  L = normalize( vec3( -0.5, 0.6, 0.65 ) );
    float diff = smoothstep( -0.1 - 0.3 * swell, 0.4, dot( n, L ) );
    vec3  sc = mix( photo_c * lc, lc * ( 0.3 + 0.7 * flat_ ), clamp( mirrorP, 0.0, 1.0 ) * 0.6 ) * ( 0.2 + 0.9 * diff );
    // Facet edges.
    float fe = min( abs( fract( ( lat / 3.14159265 + 0.5 ) * nf ) - 0.5 ),
                    abs( fract( ( lon / 6.2831853 + 0.5 ) * n_lon ) - 0.5 ) );
    sc *= 0.8 + 0.2 * smoothstep( 0.42, 0.5, 0.5 - fe );
    // Specular glint and facet sparkles.
    float spec = pow( max( dot( reflect( -L, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 40.0 );
    sc += vec3( 1.0 ) * spec * ( 0.4 + 1.2 * kick );
    sc += vec3( 1.0 ) * step( 0.97, flat_ ) * pow( max( 0.0, sin( sceneTime * 2.0 + flat_ * 50.0 ) ), 8.0 ) * hi * diff;
    col = mix( col, sc, inside );
    // Soft contact shadow between spheres.
    col *= 1.0 - 0.3 * smoothstep( R * 0.9, R, r ) * inside;
    finish( col );
}
