#version 330 core
/*****************************************************************************\
 *                              WeaveDraftMorph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WEAVE DRAFT MORPH: woven cloth seen up close, its threads glowing: plain weave, twill, satin or an overshot
 *  pattern fill the picture, the cloth undulating gently, and with every section the weave glides into another --
 *  the threads stay, but which of them lies on top changes.
 *
 *  The cloth is a grid of crossings; a weave draft says for each crossing whether the warp (running up) or the weft
 *  (running across) is on top; the top thread is shaded as a cylinder with a soft sheen along it, the threads
 *  separated by narrow gaps.  The warp and weft take two shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section changes the weave (cross-faded over six seconds)
 *    audioSwell         -> the threads' sheen
 *    audioAdvance       -> the cloth undulates (integrated)
 *
 *  Knobs: threadP (the threads' size), waveP (how much the cloth undulates), hueP.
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

uniform float threadP; ///< Thread knob: the threads' size, 0..1.
uniform float waveP;   ///< Wave knob.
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

/**  A weave draft: whether the warp lies on top at a crossing.
 *
 * @param c     The crossing (warp, weft). (in)
 * @param kind  0 plain, 1 twill 2/2, 2 satin of five, 3 overshot blocks. (in)
 *
 * @return
 *   1 warp on top, 0 weft on top.
 **/
float warpUp( vec2 c, float kind )
{
    if ( kind < 0.5 )
        return mod( c.x + c.y, 2.0 );
    if ( kind < 1.5 )
        return step( mod( c.x + c.y, 4.0 ), 1.5 );
    if ( kind < 2.5 )
        return step( mod( 2.0 * c.x + c.y, 5.0 ), 0.5 );
    float block = mod( floor( c.x / 4.0 ) + floor( c.y / 4.0 ), 2.0 );
    return block > 0.5 ? step( mod( c.x + c.y, 4.0 ), 1.5 ) : step( mod( c.x - c.y, 4.0 ), 0.5 );
}

/**  The cloth for one weave.
 *
 * @param g      The place (in threads). (in)
 * @param kind   The weave. (in)
 * @param warpC  The warp's colour. (in)
 * @param weftC  The weft's colour. (in)
 * @param sheen  The sheen's strength. (in)
 *
 * @return
 *   The colour.
 **/
vec3 cloth( vec2 g, float kind, vec3 warpC, vec3 weftC, float sheen )
{
    vec2  c = floor( g ), f = fract( g ) - 0.5;
    float up = warpUp( c, kind );
    float across = up > 0.5 ? f.x : f.y; // across the top thread
    float along = up > 0.5 ? f.y : f.x;
    float cyl = sqrt( max( 1.0 - pow( across / 0.42, 2.0 ), 0.0 ) );
    float gap = smoothstep( 0.5, 0.42, abs( across ) );
    float dip = 0.75 + 0.25 * cos( 3.14159265 * along ); // the thread dips where it passes under
    vec3  tc = up > 0.5 ? warpC : weftC;
    vec3  col = tc * ( 0.25 + 0.75 * cyl ) * dip * gap;
    col += vec3( 1.0, 0.95, 0.88 ) * pow( cyl, 8.0 ) * dip * gap * sheen * 0.35;
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.022 + 0.018 * clamp( threadP, 0.0, 1.0 );
    float wv = 0.01 + 0.03 * clamp( waveP, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float k_a = mod( max( audioSectionPrev, 0.0 ), 4.0 ), k_b = mod( max( audioSectionId, 0.0 ), 4.0 );
    float run = 0.05 * sceneTime + 0.2 * audioAdvance;
    float sheen = 0.4 + 0.9 * clamp( audioSwell, 0.0, 1.0 );
    vec2  w = p + wv * vec2( sin( 3.0 * p.y + run ), sin( 2.5 * p.x - 0.8 * run ) );
    vec2  g = w / S;
    vec3  photo = tone( imgLod( p * 0.5 + 0.5, 3.0 ), fh );
    vec3  warpC = mix( famCol( fh, 0.3 ), photo, 0.35 ), weftC = mix( famCol( fh, 0.7 ), photo, 0.35 );
    vec3  col = ( 1.0 - m ) * cloth( g, k_a, warpC, weftC, sheen ) + m * cloth( g, k_b, warpC, weftC, sheen );
    col *= 0.85 + 0.25 * sin( 2.0 * p.x + 3.0 * p.y + run ); // the cloth's folds catch the light
    finish( col );
}
