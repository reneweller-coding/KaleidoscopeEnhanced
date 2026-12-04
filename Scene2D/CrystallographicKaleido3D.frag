#version 330 core
/*****************************************************************************\
 *                              CrystallographicKaleido3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CRYSTALLOGRAPHIC KALEIDO 3D: the photo mirrored through a three-dimensional lattice -- a space group instead of
 *  a plane group: panes of glass on the lattice' planes, each pane showing the photo turned and mirrored as the
 *  group dictates -- and the eye flies through wall after wall of mirrored images, each half seen through the ones
 *  before it.
 *
 *  Three groups take turns: all mirrors (the cell's images mirrored across every face), a four-fold screw (each
 *  layer along the flight turned a quarter further) and a body-centred lattice (every other layer shifted by half a
 *  cell).  The photo's own colours, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section turns to the next group, over six seconds (the light cross-faded)
 *    audioAdvance       -> the flight (integrated)
 *    audioSwell         -> the panes' reflections strengthen
 *
 *  Knobs: cellP (the lattice' cell size), paneP (how much each pane shows), hueP.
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
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP; ///< Cell size knob, 0..1.
uniform float paneP; ///< Pane knob: how much each pane shows, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The picture on a pane: its in-plane coordinates in the pane's cell, transformed by the group.
 *
 * @param w      The point's coordinates in the pane (cell units). (in)
 * @param layer  The pane's layer index along the flight. (in)
 * @param kind   0 mirrors, 1 four-fold screw, 2 body-centred. (in)
 *
 * @return
 *   The photo coordinate.
 **/
vec2 paneUV( vec2 w, float layer, float kind )
{
    if ( kind > 1.5 )
        w += 0.5 * mod( layer, 2.0 ); // body-centred: every other layer shifted by half
    vec2 c = floor( w );
    vec2 f = fract( w );
    if ( kind < 0.5 || kind > 1.5 )
        f = mix( f, 1.0 - f, mod( c, 2.0 ) ); // mirrors across every face
    if ( kind > 0.5 && kind < 1.5 )
    { // the screw: a quarter turn per layer
        float q = mod( layer, 4.0 );
        f -= 0.5;
        f = q < 0.5 ? f : q < 1.5 ? vec2( -f.y, f.x )
                      : q < 2.5   ? -f
                                  : vec2( f.y, -f.x );
        f += 0.5;
        f = mix( f, 1.0 - f, mod( c, 2.0 ) );
    }
    return f * 0.8 + 0.1;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 1.2 + 0.8 * clamp( cellP, 0.0, 1.0 );
    float pane = 0.4 + 0.5 * clamp( paneP, 0.0, 1.0 );
    float refl = 0.45 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float k_a = mod( max( audioSectionPrev, 0.0 ), 3.0 ), k_b = mod( max( audioSectionId, 0.0 ), 3.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float fly = 0.25 * sceneTime + 1.0 * audioAdvance;
    vec3  ro = vec3( 0.37 * S, 0.29 * S, fly );
    vec3  rd = normalize( vec3( p, 1.2 ) );
    rd.xz = rot2( 0.3 * sin( 0.021 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.22 * sin( 0.017 * sceneTime + 1.0 ) ) * rd.yz;
    // the panes perpendicular to the flight (z = k S), met one after another; side panes (x, y) fainter
    vec3  col = famCol( fh, 0.45 ) * 0.04;
    float trans = 1.0;
    float z0 = ceil( ro.z / S ) * S;
    for ( int i = 0; i < 5; ++i )
    {
        float zp = z0 + float( i ) * S;
        float t = ( zp - ro.z ) / max( rd.z, 0.05 );
        vec3  x = ro + rd * t;
        vec2  w = x.xy / S;
        float layer = zp / S;
        vec3  c_a = tone( imgLod( paneUV( w, layer, k_a ), 0.3 + 0.15 * float( i ) ), fh );
        vec3  c_b = tone( imgLod( paneUV( w, layer, k_b ), 0.3 + 0.15 * float( i ) ), fh );
        vec3  c = mix( c_a, c_b, m );
        // a pane reflects some of the image toward the eye, lets the rest through; the frame of each cell glows
        vec2  f = fract( w );
        float frame = exp( -min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) / 0.012 );
        float a = pane * refl * ( 0.5 + 0.8 * luma( c ) ) * exp( -0.04 * t ) * smoothstep( 0.0, 0.35 * S, t ); // a pane
                                                                                                               // passed
                                                                                                               // fades
        col += trans * a * ( c * 1.5 + famLight( fh, 0.6, 0.5 ) * frame * 0.8 );
        trans *= 1.0 - a;
    }
    finish( col );
}
