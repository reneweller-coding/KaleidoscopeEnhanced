#version 330 core
/*****************************************************************************\
 *                              TriangularPrismKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRIANGULAR PRISM KALEIDO: a kaleidoscope made of a solid triangular glass prism instead of mirrors -- the light
 *  is folded by total internal reflection at the prism's faces -- so every image of an image carries a fine seam of
 *  spectral colour at its edges, where the glass splits the light.
 *
 *  Optics: the view ray is folded back into the triangle across the face it crossed, as in a mirror kaleidoscope,
 *  but each reflection also shifts the three colour channels apart a little (dispersion), so the edges of deeper
 *  images grow thin coloured fringes.  The fringes stay narrow and round the photo's colour family; the bulk of the
 *  picture is in that family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the prism turns (integrated)
 *    audioRolloff -> the dispersion (brighter music, wider fringes)
 *    audioSwell   -> the content glows
 *
 *  Knobs: sizeP (the prism's size on screen), contentP (how much of the photo the prism holds), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;    ///< Size knob, 0..1.
uniform float contentP; ///< Content knob: how much of the photo the prism holds, 0..1.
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

/**  Fold a point into the equilateral triangle (side 1, centre at 0) by reflecting it across the side it lies beyond,
 * again and again.
 *
 * @param p  The point. (in)
 * @param n  Returns how many reflections it took. (out)
 * @param e  Returns the distance to the nearest side. (out)
 *
 * @return
 *   The point inside the triangle.
 **/
vec2 triFold( vec2 p, out float n, out float e )
{
    const vec2  N0 = vec2( 0.0, -1.0 ), N1 = vec2( 0.8660254, 0.5 ), N2 = vec2( -0.8660254, 0.5 );
    const float H = 0.2886751;
    n = 0.0;
    for ( int i = 0; i < 48; ++i )
    {
        float d0 = dot( p, N0 ) - H, d1 = dot( p, N1 ) - H, d2 = dot( p, N2 ) - H;
        float dm = max( d0, max( d1, d2 ) );
        if ( dm <= 0.0 )
            break;
        p -= 2.0 * dm * ( dm == d0 ? N0 : dm == d1 ? N1
                                                   : N2 );
        n += 1.0;
    }
    e = -max( dot( p, N0 ) - H, max( dot( p, N1 ) - H, dot( p, N2 ) - H ) );
    return p;
}

/**  The prism's content at a folded point: the photo, in the colour family.
 *
 * @param q   The point in the triangle. (in)
 * @param cs  The content's scale. (in)
 * @param fh  The colour family. (in)
 *
 * @return
 *   The light.
 **/
vec3 content( vec2 q, float cs, float fh )
{
    vec3  photo = imgLod( q * cs + 0.5, 0.8 );
    float l = luma( photo );
    return famCol( fh, 0.15 + 0.7 * l ) * ( 0.08 + 1.6 * l * l );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.45 + 0.35 * clamp( sizeP, 0.0, 1.0 );
    float cs = 0.8 + 0.8 * clamp( contentP, 0.0, 1.0 );
    float turn = 0.03 * sceneTime + 0.15 * audioAdvance;
    float disp = 0.004 + 0.012 * clamp( audioRolloff, 0.0, 1.0 );
    vec2  q0 = rot2( turn ) * p / S;
    // each colour channel folded from a slightly shifted start: the shift grows with the distance (the bounces)
    vec2  sh = normalize( q0 + 1e-4 ) * disp * length( q0 );
    float n_r, e_r, n_g, e_g, n_b, e_b;
    vec2  q_r = triFold( q0 + sh, n_r, e_r ), q_g = triFold( q0, n_g, e_g ), q_b = triFold( q0 - sh, n_b, e_b );
    vec3  c_r = content( q_r, cs, fh ), c_g = content( q_g, cs, fh ), c_b = content( q_b, cs, fh );
    // the bulk keeps the family; only where the channels disagree (the image edges) a fine spectral seam shows
    vec3  col = c_g * pow( 0.94, n_g ) * smoothstep( 0.0, 0.004, e_g );
    float split = clamp( abs( n_r - n_b ) + abs( luma( c_r ) - luma( c_b ) ) * 2.0, 0.0, 1.0 );
    vec3  fringe = vec3( luma( c_r ) * pow( 0.94, n_r ), luma( c_g ) * pow( 0.94, n_g ),
                         luma( c_b ) * pow( 0.94, n_b ) );
    col = mix( col, famLight( fh, 0.5, 0.0 ) * 0.4 + fringe * 0.9, split * 0.6 );
    col *= 0.9 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    finish( col );
}
