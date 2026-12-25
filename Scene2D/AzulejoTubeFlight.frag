#version 330 core
/*****************************************************************************\
 *                              AzulejoTubeFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AZULEJO TUBE FLIGHT: a flight through a tube of glazed tiles, every tile a little mirror-symmetric picture made
 *  from the photo, framed by a painted border, with the glaze's shine running round the tube with the music's
 *  phase; each section of the music lays a different tile pattern, cross-faded.
 *
 *  The tiles are squares with a whole number round the tube; inside a tile the place is folded into one quarter, so
 *  the photo shows mirrored four times, and the section chooses which piece of the photo and how it is turned.  The
 *  shine is a soft highlight whose angle circles with the integrated phase.  The tiles are the photo, calmed toward
 *  one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every section lays its own tile pattern (cross-faded over six seconds)
 *    audioPhase         -> the glaze's shine circles round the tube (integrated)
 *    audioAdvance       -> the flight (integrated)
 *    audioSwell         -> the shine's strength
 *
 *  Knobs: tileP (the tiles' size), borderP (the borders' width), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float tileP;   ///< Tile knob: the tiles' size, 0..1.
uniform float borderP; ///< Border knob: the borders' width, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  A tile's picture.
 *
 * @param l    The place in the tile (0..1). (in)
 * @param sec  The section, which chooses the pattern. (in)
 * @param fh   The family's hue. (in)
 *
 * @return
 *   The picture's colour.
 **/
vec3 tilePic( vec2 l, float sec, float fh )
{
    vec2 f = abs( l - 0.5 ) * 2.0; // folded into a quarter
    if ( mod( sec, 2.0 ) > 0.5 )
        f = vec2( max( f.x, f.y ), min( f.x, f.y ) ); // and along the diagonal too
    vec2 off = 1.0 - abs( fract( 0.5 * ( vec2( 0.13, 0.29 ) + vec2( 0.37, 0.61 ) * sec ) ) * 2.0 - 1.0 );
    vec3 c = tone( imgLod( 1.0 - abs( fract( 0.5 * ( off + rot2( 0.7 * sec ) * f * 0.28 ) ) * 2.0 - 1.0 ), 1.5 ), fh );
    return mix( c, famLight( fh, 0.5, 0.2 ) * luma( c ) * 1.4, 0.35 ); // a glaze's calm
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       M = floor( 10.0 + 8.0 * ( 1.0 - clamp( tileP, 0.0, 1.0 ) ) );
    float       cw = 6.2831853 * R0 / M;
    vec2        q = vec2( a / 6.2831853 * M, ( z + fly ) / cw );
    vec2        l = fract( q );
    float       px = R0 / ( r * r * resolution.y ) / cw;
    float       detail = 1.0 - smoothstep( 0.08, 0.25, px );
    float       m = smoothstep( 0.0, 6.0, audioSectionAge );
    float       s_a = max( audioSectionPrev, 0.0 ), s_b = max( audioSectionId, 0.0 );
    vec3        pic = m * tilePic( l, s_b, fh );
    if ( m < 0.999 )
        pic += ( 1.0 - m ) * tilePic( l, s_a, fh );
    float bw = 0.03 + 0.04 * clamp( borderP, 0.0, 1.0 );
    float e = min( min( l.x, 1.0 - l.x ), min( l.y, 1.0 - l.y ) );
    float border = 1.0 - smoothstep( bw - px, bw + px, e );
    float grout = 1.0 - smoothstep( 0.008 - px, 0.008 + px, e );
    vec3  col = mix( pic, famCol( fh, 0.3 ) * 0.5, border * 0.7 );
    col = mix( col, vec3( 0.04 ), grout );
    col = mix( mix( pic, famCol( fh, 0.3 ) * 0.5, 0.25 ) * 0.8, col, detail );
    float shine_a = 0.03 * sceneTime + 0.4 * audioPhase;
    float shine = pow( max( cos( a - shine_a ), 0.0 ), 18.0 ) * ( 0.5 + 0.5 * sin( 6.2831853 * ( z + fly ) * 0.3 ) );
    col = col * 0.8 + vec3( luma( col ) + 0.3 ) * shine * ( 0.3 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    col = mix( col, famCol( fh, 0.5 ) * 0.3, smoothstep( 6.0, 18.0, z ) );
    col += famLight( fh, 0.5, 0.6 ) * exp( -r * 9.0 ) * 0.3;
    finish( col );
}
