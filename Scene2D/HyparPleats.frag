#version 330 core
/*****************************************************************************\
 *                              HyparPleats.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPAR PLEATS: the famous paper folded along concentric squares, which throws itself into a saddle -- a whole
 *  field of them, joined at their rims.
 *
 *  The pleats travel without end: they are born in the middle of one square, run outwards, cross the rim and close
 *  in on the middle of the next.  That goes without a seam because the distance to one middle and to the next make
 *  one number that simply counts on across the rim.  Meanwhile each saddle swings through flat into its opposite.
 *  Seen aslant: every pixel's ray is followed to the paper, so the ridges really hide the valleys.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the pleats' way and the swing of the saddles (integrated)
 *    audioSwell    -> how far the saddles bend
 *    audioBassSlow -> how deep the pleats are folded
 *
 *  Knobs: sizeP (the squares' size), pleatP (how many pleats a square has), leanP (how flat one looks across),
 *  hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float pleatP; ///< Pleat knob: how many pleats a square has.
uniform float leanP;  ///< Lean knob: how flat one looks across.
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

uniform vec3 startSeed;                         ///< Three random numbers of this appearance.
const vec3   Lamp = vec3( -0.52, 0.60, 0.608 ); ///< The direction to the lamp.
float        gCell;                             ///< A square's size.
float        gPleats;                           ///< Pleats from the middle to the rim.
float        gRun;                              ///< The pleats' way.
float        gBend;                             ///< The saddles' height.
float        gFold;                             ///< The pleats' depth.
float        gSwing;                            ///< The saddles' clock.

/**  The number that counts the pleats: from one square's middle over the rim to the next one's.
 *
 * @param x  The place on the plane. (in)
 * @param u  The place in its square, -1..1. (out)
 * @param s  1: pleats are born here, -1: they end here. (out)
 *
 * @return
 *   The count, with the pleats' way in it.
 **/
float countAt( vec2 x, out vec2 u, out float s )
{
    vec2 c = x / gCell, i = floor( c );
    u = 2.0 * ( c - i ) - 1.0;
    float odd = i.x + i.y;
    odd -= 2.0 * floor( 0.5 * odd );
    s = odd < 0.5 ? 1.0 : -1.0;
    float d = max( abs( u.x ), abs( u.y ) );
    return gPleats * ( odd < 0.5 ? d : 2.0 - d ) - gRun;
}

/**  The paper's height over a place.
 *
 * @param x  The place. (in)
 *
 * @return
 *   The height in screen heights.
 **/
float paperHigh( vec2 x )
{
    vec2  u;
    float s, n = countAt( x, u, s );
    float swing = sin( gSwing + 2.1 * x.x - 1.3 * x.y );
    return gBend * swing * s * u.x * u.y + gFold * ( abs( fract( n ) - 0.5 ) * 4.0 - 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    gCell = 0.56 + 0.26 * clamp( sizeP, 0.0, 1.0 );
    gPleats = 3.0 + floor( 2.99 * clamp( pleatP, 0.0, 1.0 ) );
    gRun = 0.20 * sceneTime + 0.32 * audioAdvance;
    gSwing = 0.24 * sceneTime + 0.30 * audioAdvance + 6.28 * startSeed.z;
    gBend = gCell * ( 0.24 + 0.12 * clamp( audioSwell, 0.0, 1.0 ) );
    gFold = gCell / gPleats * ( 0.085 + 0.06 * clamp( audioBassSlow, 0.0, 1.0 ) );
    float turn = 0.55 + 0.022 * sceneTime + 6.28 * startSeed.x;
    vec2  look = vec2( sin( turn ), cos( turn ) ); // what stands up leans this way
    float lean = 0.55 + 0.5 * clamp( leanP, 0.0, 1.0 );
    vec2  x = p + vec2( 0.021, 0.013 ) * sceneTime + 5.0 * startSeed.yz;
    float top = gBend + gFold + 0.002;
    // down along the ray until it is under the paper
    const int Steps = 34;
    float     dz = 2.0 * top / float( Steps ), z = top, before = 1.0, now = 1.0;
    for ( int i = 0; i < Steps; ++i )
    {
        now = z - paperHigh( x - look * lean * z );
        if ( now < 0.0 )
            break;
        before = now;
        z -= dz;
    }
    z += dz * clamp( -now / max( before - now, 1e-5 ), 0.0, 1.0 );
    vec2 f = x - look * lean * z;
    for ( int i = 0; i < 2; ++i )
    { // and closer
        z = mix( z, paperHigh( f ), 0.6 );
        f = x - look * lean * z;
    }
    vec2  u;
    float s, n = countAt( f, u, s );
    float half2 = floor( 2.0 * n ), part = 2.0 * n - half2; // one side of a pleat, and the place across it
    float side = half2 - 2.0 * floor( 0.5 * half2 );
    // the paper's slope: the pleat's own, exact, and the saddle's
    vec2  a = abs( u ), way = a.x > a.y ? vec2( u.x < 0.0 ? -1.0 : 1.0, 0.0 ) : vec2( 0.0, u.y < 0.0 ? -1.0 : 1.0 );
    float swing = sin( gSwing + 2.1 * f.x - 1.3 * f.y );
    vec2  grad = gBend * swing * s * 2.0 * u.yx / gCell
                 + ( side < 0.5 ? -4.0 : 4.0 ) * gFold * gPleats * 2.0 * s * way / gCell;
    vec3  nrm = normalize( vec3( -grad, 1.0 ) );
    float along = ( a.x > a.y ? u.y : u.x ) * 0.5 * gCell,
          sector = a.x > a.y ? ( u.x < 0.0 ? 0.0 : 1.0 ) : ( u.y < 0.0 ? 2.0 : 3.0 );
    float wide = 0.5 * gCell / gPleats;
    vec2  own = vec2( hash11( half2 * 0.37 + 0.13 ), hash11( half2 * 0.71 + 5.3 ) );
    float lod = clamp( log2( 1024.0 * 1.15 / resolution.y ) + 0.3, 0.5, 5.0 );
    vec3  photo = richOf( own + 1.15 * vec2( along, wide * part ), lod );
    photo /= 1.0 + 0.3 * luma( photo );
    float fh = famHue(), l = luma( photo );
    vec3  tint = side < 0.5 ? famCol( fh, 0.2 + 0.6 * own.x )
                            : mix( famCol( fract( fh + 0.44 + 0.08 * own.y ), 0.5 ), vec3( 1.0, 0.92, 0.8 ), 0.35 );
    vec3  col = mix( photo, tint * ( 0.18 + 1.2 * l ), 0.62 ) * ( side < 0.5 ? 0.85 : 1.1 );
    float lit = max( dot( nrm, Lamp ), 0.0 ) / Lamp.z;
    // what lies between the place and the lamp
    float shade = 1.0;
    for ( int i = 1; i <= 9; ++i )
    {
        float h = 0.022 * float( i ) * gCell;
        float over = paperHigh( f + Lamp.xy / Lamp.z * h ) - z - h;
        shade = min( shade, 1.0 - clamp( over / ( 0.012 + 0.16 * h ), 0.0, 1.0 ) );
    }
    col *= 0.27 + 0.88 * lit * ( 0.25 + 0.75 * shade );
    float deep = side < 0.5 ? part : 1.0 - part; // 1 in the valley's fold
    col *= 1.0 - 0.45 * deep * deep;
    float px = 1.3 / ( resolution.y * wide );
    col += famLight( fh, 0.5, 0.75 ) * 0.16 * smoothstep( 0.10 + px, 0.02, side < 0.5 ? part : 1.0 - part ) * lit;
    col *= 0.86 + 0.5 * z / top;
    finish( col * 1.2 );
}
