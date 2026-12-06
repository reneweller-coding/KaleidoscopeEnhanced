#version 330 core
/*****************************************************************************\
 *                              PenroseParquet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PENROSE PARQUET: an endless quasi-periodic rhombus tiling built from de Bruijn's multigrid (Penrose,
 *  Ammann-Beenker, 12- and 14-fold) -- thick and thin rhombi that never repeat, the whole floor drifting and slowly
 *  turning.
 *
 *  Every rhombus is a pane of its own showing the kaleidoscoped photograph in its own turning frame, set in thin
 *  grout; light runs along the de Bruijn ribbons (the endless chains of tiles sharing one edge direction) in waves
 *  carried by the music, and the panes stand out as a relief.  Five-fold, no up or down: endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the ribbon waves travel, the floor drifts (integrated, jump-free)
 *    audioPhase      -> the photo frames in the panes turn (integrated)
 *    audioSwell      -> the panes rise into relief, the grout widens (slow)
 *    audioKick       -> the wave crests flash (light)
 *    audioMode       -> the palette: thick and thin tiles cool in minor, warm in major
 *
 *  Knobs: tileP (tile size), styleP (photo panes / stained glass / ribbon light),
 *  ribbonP (how strongly the ribbons glow), groutP (grout width), gridP (the
 *  symmetry, rolled per start: 8-fold Ammann-Beenker, 10-fold Penrose, 12-fold,
 *  14-fold -- de Bruijn's multigrid with 4, 5, 6 or 7 line families), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float tileP;   ///< Tile knob: tile size, 0..1.
uniform float styleP;  ///< Look knob, 0..1.
uniform float ribbonP; ///< Ribbon knob: how strongly the ribbons glow, 0..1.
uniform float groutP;  ///< Grout knob: grout width, 0..1.
uniform float gridP;   ///< Grid knob, 0..1.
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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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


// ---- multigrid quasicrystals (de Bruijn): N line families at pi/N ----
/**  Direction of multigrid family j.
 *
 * @param j  The family. (in)
 * @param N  Number of families. (in)
 *
 * @return
 *   The family's unit direction.
 **/
vec2 gridE( int j, float N )
{
    float a = 3.14159265 * float( j ) / N;
    return vec2( cos( a ), sin( a ) );
}
/**  Offset of multigrid family j.
 *
 * @param j  The family. (in)
 *
 * @return
 *   The family's offset.
 **/
float gridG( int j )
{
    return fract( 0.1234 + 0.6180339 * float( j ) ) - 0.5;
}
/**  Finds the rhomb a point lies in (de Bruijn multigrid of N families).
 *
 * @param x     The point in grid units. (in)
 * @param N     Number of grid families (5..7). (in)
 * @param ab    Receives the point's position inside the rhomb, 0..1 along both edges. (out)
 * @param rr    Receives the first family of the rhomb. (out)
 * @param ss    Receives the second family. (out)
 * @param base  Receives the rhomb's corner. (out)
 * @param nrs   Receives the line indices of both families at the crossing. (out)
 *
 * @return
 *   True if the rhomb was found.
 *
 * N = 4: Ammann-Beenker (8-fold), N = 5: Penrose (10-fold), N = 6: 12-fold, N = 7: 14-fold.  As penroseFind, for any N
 * (up to 7).
 **/
bool multiGridFind( vec2 x, float N, out vec2 ab, out int rr, out int ss, out vec2 base, out vec2 nrs )
{
    vec2 pg = x * 2.0 / N;
    ab = vec2( 0.5 );
    rr = 0;
    ss = 1;
    base = vec2( 0.0 );
    nrs = vec2( 0.0 );
    for ( int r = 0; r < 6; ++r )
    {
        if ( float( r ) >= N - 1.0 )
            break;
        for ( int s = 1; s < 7; ++s )
        {
            if ( s <= r || float( s ) >= N )
                continue;
            vec2  er = gridE( r, N ), es = gridE( s, N );
            float gr = gridG( r ), gs = gridG( s );
            float det = er.x * es.y - er.y * es.x;
            float nr0 = floor( dot( pg, er ) + gr ), ns0 = floor( dot( pg, es ) + gs );
            for ( int dr = -1; dr <= 1; ++dr )
                for ( int ds = -1; ds <= 1; ++ds )
                {
                    float nr = nr0 + float( dr ), ns = ns0 + float( ds );
                    vec2  p = vec2( ( nr - gr ) * es.y - ( ns - gs ) * er.y, ( ns - gs ) * er.x - ( nr - gr ) * es.x )
                              / det;
                    vec2  b0 = nr * er + ns * es;
                    for ( int j = 0; j < 7; ++j )
                    {
                        if ( float( j ) >= N )
                            break;
                        if ( j != r && j != s )
                            b0 += ceil( dot( p, gridE( j, N ) ) + gridG( j ) ) * gridE( j, N );
                    }
                    vec2  d = x - b0;
                    float a = ( d.x * es.y - d.y * es.x ) / det, b = ( er.x * d.y - er.y * d.x ) / det;
                    if ( a >= 0.0 && a <= 1.0 && b >= 0.0 && b <= 1.0 )
                    {
                        ab = vec2( a, b );
                        rr = r;
                        ss = s;
                        base = b0;
                        nrs = vec2( nr, ns );
                        return true;
                    }
                }
        }
    }
    return false;
}
// ---- round 7 (23.10.2026): forty more transforms for the flat chain labs ----
// ---- variants (24.10.2026): a hundred looks for every class of this round ----
/** The variant of the class in use: -1 for variant 0 (the original look), else a hash of its number, 0..1 (set by the
 * stage through chainSetVar() before it calls a class). */
float gVar = 0.0;
/** The variant's first four pseudo-random numbers, 0..1 (all 0.5 for variant 0). */
vec4 gVa = vec4( 0.5 );
/** The variant's last four pseudo-random numbers, 0..1 (all 0.5 for variant 0). */
vec4 gVb = vec4( 0.5 );
/// @cond
vec2 chain( vec2 p );
/// @endcond
/** @{ */
vec2 gChainM, gChainDx, gChainDy; ///< mirrored chain coordinate of this pixel and its derivatives per pixel
/** @} */
const bool ChainPhotoOnly = true; ///< only the photos' own textures: no line looks, no colour field
                                  ///< (chain_classes.PHOTO_ONLY)
/**  (the chain library is pulled in for the pentagrid; this scene has no chain)
 *
 * @param p  The coordinate. (in)
 *
 * @return
 *   The coordinate after the chain.
 **/
vec2 chain( vec2 p )
{
    return p;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    float cells = 3.0 + 4.0 * ( 1.0 - clamp( tileP, 0.0, 1.0 ) );
    vec2  x = rot2( 0.01 * sceneTime ) * p * cells + vec2( 1.7 * T, 0.9 * T ) + 40.0;
    float px = fwidth( x.x );                                  // before the search: no derivatives in branches
    float N = 4.0 + floor( clamp( gridP, 0.0, 0.999 ) * 4.0 ); // 4..7 line families
    vec2  ab, base, nrs;
    int   r, s;
    bool  ok = multiGridFind( x * ( 5.0 / N ), N, ab, r, s, base, nrs );
    float ang = min( float( s - r ), N - float( s - r ) ); // the rhombus' angle class
    bool  thick = mod( ang, 2.0 ) > 0.5;
    float h = hash21( floor( base * 3.0 + 0.5 ) );
    // Pane content: the kaleidoscoped photo in the tile's own turning frame.
    vec2 er = gridE( r, N ), es = gridE( s, N );
    vec2 local = ( ab.x - 0.5 ) * er + ( ab.y - 0.5 ) * es;
    vec2 puv = 0.5 + rot2( h * 6.28 + 0.2 * audioPhase + 0.02 * sceneTime ) * local * 0.45 + 0.3 * hash22( base );
    vec3 ph = imgK( puv, 1.5 );
    vec3 cool = thick ? vec3( 0.55, 0.75, 1.1 ) : vec3( 0.95, 0.6, 1.05 );
    vec3 warm = thick ? vec3( 1.15, 0.8, 0.5 ) : vec3( 1.05, 0.55, 0.45 );
    vec3 tint = mix( cool, warm, mode );
    // Relief: the pane rises toward its middle (distance to the nearest edge).
    vec2  f = min( ab, 1.0 - ab );
    float e = min( f.x, f.y ); // 0 at the edges
    float grout = ( 0.02 + 0.05 * clamp( groutP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * swell );
    float pane = smoothstep( grout - px * 0.7, grout + px * 0.7, e );
    float bevel = smoothstep( grout, grout + 0.12 + 0.1 * swell, e );
    // Ribbons: each tile lies on ribbon n_r of family r and n_s of family s;
    // waves run along the ribbon numbers (integrated), so light travels
    // through the tiling along the quasi-periodic worms.
    float w1 = pow( 0.5 + 0.5 * sin( nrs.x * 1.3 - T * 6.0 + float( r ) * 1.7 ), 6.0 );
    float w2 = pow( 0.5 + 0.5 * sin( nrs.y * 1.1 - T * 5.0 + float( s ) * 2.3 ), 6.0 );
    float ribbon = max( w1, w2 ) * ( 0.3 + 1.2 * clamp( ribbonP, 0.0, 1.0 ) );
    // Each tile its own hue (thick and thin half a turn apart), wandering with
    // the music; the ribbons glow in the hue of their family.
    float hue = hueP * 0.159 + 0.12 * audioPhase + 0.3 * mode + h * 0.22 + ang * 0.29;
    vec3  pane_c = hsv2rgb( vec3( fract( hue ), 0.75, 1.0 ) );
    // (the two families' hues weighted by their waves since 04.12.2026: the hue of the stronger wave, w1 > w2, switched
    // a tile's light from one family's colour to the other's in one frame where two crests crossed it -- a green pane
    // turned blue between two frames on the catalogue bench with the event piece, the 11.8 jump)
    float rib_h = hueP * 0.159 + 0.12 * audioPhase;
    vec3  rib_r = hsv2rgb( vec3( fract( rib_h + float( r ) * 0.2 ), 0.85, 1.0 ) );
    vec3  rib_s = hsv2rgb( vec3( fract( rib_h + float( s ) * 0.2 ), 0.85, 1.0 ) );
    vec3  rib_c = ( rib_r * w1 + rib_s * w2 ) / max( w1 + w2, 1e-4 );
    // Three looks, one knob.
    float st = clamp( styleP, 0.0, 1.0 ) * 2.0;
    vec3  photo_pane = max( ( ph - luma( ph ) ) * 1.4 + luma( ph ), 0.0 ) * mix( tint, pane_c, 0.35 ) * 1.3
                       * ( 0.55 + 0.45 * bevel ) * ( 0.8 + 0.3 * h );
    vec3  glass = pane_c * ( 0.25 + 1.1 * luma( ph ) ) * ( 0.55 + 0.45 * bevel );
    vec3  light_c = photo_pane * 0.25 + rib_c * ribbon * 1.2 * ( 0.3 + 0.7 * bevel );
    vec3  col = mix( photo_pane, glass, smoothstep( 0.0, 1.0, st ) );
    col = mix( col, light_c, smoothstep( 1.0, 2.0, st ) );
    // (the kick's light at 40 % since 04.12.2026: 0.35 + 0.9 kick lit every wave crest to three and a half times its
    // base on each hit, and multiplied the colour switch above)
    col += rib_c * ribbon * ( 0.35 + 0.14 * kick ) * ( 0.4 + 0.6 * bevel );
    vec3 glow = rib_c;
    // Grout: dark lead, catching a little ribbon light.
    vec3 lead = vec3( 0.03, 0.03, 0.04 ) + glow * ribbon * 0.08;
    col = mix( lead, col, pane );
    if ( !ok )
        col = lead;
    col = mix( col, col * glowColour( imgLod( p * 0.5 + 0.5, 6.0 ), p, hueP * 0.159 ) * 1.2, 0.05 );
    finish( col );
}
