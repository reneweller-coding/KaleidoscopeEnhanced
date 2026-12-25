#version 330 core
/*****************************************************************************\
 *                              HexMirrorHive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HEX MIRROR HIVE: a kaleidoscope with a hexagonal tube of six mirrors: the content at the far end repeats as a
 *  honeycomb of images, each hexagon a reflection of its neighbour, and the content's middle wanders so the whole
 *  hive seems to breathe and slide.
 *
 *  Optics: six mirrors round a regular hexagon do not form a closed mirror group (their corners are 120 degrees),
 *  so a real hexagonal tube shows images that disagree where reflections from two sides meet; here each image cell
 *  is reached by reflecting across the cell walls on the straight way back to the centre, which gives those seams
 *  where the ways disagree, and every bounce costs a tenth of the light.  The content is the photo, in one colour
 *  family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the content's middle wanders (integrated)
 *    audioSwell   -> the tube's width breathes slightly: the hive's cells swell
 *
 *  Knobs: cellP (the hexagons' size), contentP (how much of the photo one cell shows), hueP.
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

uniform float cellP;    ///< Cell size knob, 0..1.
uniform float contentP; ///< Content knob: how much of the photo one cell shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = ( 0.14 + 0.12 * clamp( cellP, 0.0, 1.0 ) ) * ( 1.0 + 0.04 * clamp( audioSwell, 0.0, 1.0 ) );
    float cs = 0.6 + 0.8 * clamp( contentP, 0.0, 1.0 );
    float ph = 0.03 * sceneTime + 0.15 * audioAdvance;
    vec2  mid = 0.25 * vec2( sin( ph ), cos( 0.8 * ph ) );
    // the hexagonal cell (neighbours at distance 1 in the directions 30 + k 60 degrees), its centre and the point in it
    vec2 r = vec2( 1.7320508, 1.0 );
    vec2 g = p / S;
    vec2 a = mod( g, r ) - 0.5 * r, b = mod( g - 0.5 * r, r ) - 0.5 * r;
    vec2 q = dot( a, a ) < dot( b, b ) ? a : b;
    vec2 cell = g - q;
    // walk back to the centre cell, reflecting across each wall crossed (along the straight line to the centre)
    vec2  x = q;
    float bounces = 0.0;
    vec2  c = cell;
    for ( int i = 0; i < 24; ++i )
    {
        if ( dot( c, c ) < 0.25 )
            break;
        // (a hair to one side: a way that leads exactly along a cell's corner was led left at one pixel and right at
        // the next)
        float ang = atan( -c.y, -c.x ) - 0.5135988;
        float k = floor( ang / 1.0471976 + 0.5 );
        vec2  nrm = vec2( cos( k * 1.0471976 + 0.5235988 ), sin( k * 1.0471976 + 0.5235988 ) );
        // reflect across the shared wall (half a step toward the centre) and step into the next cell
        x = x - 2.0 * ( dot( x, nrm ) - 0.5 ) * nrm - nrm;
        c += nrm;
        bounces += 1.0;
    }
    vec2 uv = rot2( 0.2 * ph ) * ( x * S / ( cs * 0.3 ) + mid ) + 0.5;
    vec3 photo = imgLod( uv, 0.8 + 0.3 * bounces );
    vec3 col = famCol( fh, 0.15 + 0.7 * luma( photo ) ) * ( 0.25 + 1.2 * luma( photo ) );
    col *= pow( 0.9, bounces );
    // the mirrors' meeting lines: the hexagons' edges
    float he = 0.5 - max( abs( q.y ), abs( q.x ) * 0.8660254 + abs( q.y ) * 0.5 );
    col *= smoothstep( 0.0, 0.025, he );
    finish( col );
}
