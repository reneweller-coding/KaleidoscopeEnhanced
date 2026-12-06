#version 330 core
/*****************************************************************************\
 *                              TextureGirihChambers.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GIRIH CHAMBERS: an Islamic star lattice of gilded strapwork -- eight-pointed stars and the crosses
 *  between them, outlined by raised bands of gold that interlace over and under each other, and every chamber of
 *  the pattern filled with the photograph, folded so each star holds a kaleidoscopic eight-fold image; the picture
 *  flows through the chambers, the gold catches a moving light.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the photo flows through the chambers (integrated)
 *    audioPhase      -> the lattice turns (integrated)
 *    audioSpread     -> the star size within the lattice
 *    audioKick       -> the gold bands flash (light)
 *    audioMode       -> the chambers: cool tint in minor, warm in major
 *    audioHigh       -> sparkles on the gold (light)
 *
 *  Knobs: cellP (lattice size), bandP (band width), photoZoomP, hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.

uniform float cellP;      ///< Cell size knob, 0..1.
uniform float bandP;      ///< Band knob, 0..1.
uniform float photoZoomP; ///< Photo zoom knob, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float cell = 0.3 + 0.3 * clamp( cellP, 0.0, 1.0 );
    vec2  q = rot2( 0.01 * sceneTime + 0.1 * audioPhase ) * p / cell;
    vec2  ci = floor( q + 0.5 );
    vec2  f = q - ci; // -0.5..0.5, mirror-symmetric cell
    vec2  fa = abs( f );
    // Star lines: the axis square |x|=s, |y|=s and the diagonal square |x|+|y|=s*sqrt2.
    float st = 0.2 + 0.08 * clamp( audioSpread, 0.0, 1.0 );
    float d1 = abs( fa.x - st ), d2 = abs( fa.y - st ), d3 = abs( fa.x + fa.y - st * 1.4142 ) * 0.7071;
    // Lines meeting the cell edge continue into the neighbour (mirror symmetry).
    float dl = min( min( d1, d2 ), d3 );
    float bw = 0.02 + 0.03 * clamp( bandP, 0.0, 1.0 );
    float px = fwidth( q.x ) * 1.2 + 1e-4;
    float band = smoothstep( bw + px, bw - px, dl );
    // Chambers: which region we are in (signs of the three lines).
    float ra = step( st, fa.x ), rb = step( st, fa.y ), rc = step( st * 1.4142, fa.x + fa.y );
    float region = ra + 2.0 * rb + 4.0 * rc;
    // Eight-fold kaleidoscope inside each chamber, centred on the cell.
    vec2 k = fa;
    if ( k.y > k.x )
        k = k.yx; // fold into 0..45 degrees
    float z = 0.5 + 0.6 * clamp( photoZoomP, 0.0, 1.0 );
    vec2  win = vec2( 0.5 )
                + 0.3
                      * vec2( sin( 0.012 * sceneTime + 0.12 * audioAdvance ),
                              cos( 0.009 * sceneTime + 0.1 * audioAdvance ) );
    vec2  uv = win + k * z + vec2( region * 0.13, region * 0.07 ) + ci * 0.02;
    vec3  ph = imgLod( uv, 0.6 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  tint = mix( vec3( 0.8, 0.9, 1.1 ), vec3( 1.1, 0.92, 0.75 ), mode );
    vec3  col = ph * tint * ( 0.75 + 0.25 * step( 0.5, rc ) );
    // Gold strapwork with a bevel lit from a moving light.
    vec3  gold = vec3( 1.0, 0.78, 0.38 );
    float la = 0.2 * sceneTime;
    float bev = clamp( 1.0 - dl / max( bw, 1e-3 ), 0.0, 1.0 );
    float lit = 0.55 + 0.45 * sin( la + dot( f, vec2( 3.0, 2.0 ) ) );
    vec3  band_c = gold * ( 0.35 + 0.65 * bev ) * ( 0.6 + 0.6 * lit );
    band_c = mix( band_c, band_c * glowColour( imgLod( win, 5.0 ), ci * 0.1, hueP * 0.159 ) * 1.3, 0.2 );
    band_c *= 1.0 + 1.2 * kick;
    // Shadow beside the bands (they are raised).
    col *= 1.0 - 0.45 * smoothstep( bw * 3.0, bw, dl ) * ( 1.0 - band );
    col = mix( col, band_c, band );
    // Sparkles on the gold: round glints.
    vec2  sg = q * 18.0;
    vec2  si = floor( sg ), sf = fract( sg );
    float spk = smoothstep( 0.3, 0.0, length( sf - 0.25 - 0.5 * hash22( si ) ) ) * step( 0.9, hash21( si + 4.0 ) );
    float tw = pow( max( 0.0, sin( sceneTime * 2.0 + hash21( si ) * 30.0 ) ), 10.0 );
    col += vec3( 1.0, 0.95, 0.8 ) * spk * tw * band * ( 0.3 + 1.5 * hi );
    finish( col );
}
