#version 330 core
/*****************************************************************************\
 *                              HaloArcGeometry.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HALO ARC GEOMETRY: the halo arcs of ice crystals drawn as pure light geometry from several suns at once: round
 *  each sun the 22-degree ring with its warm inner edge and a fainter 46-degree ring, the parhelic circle as a
 *  level band through the sun, sundogs either side and the tangent arcs above and below that bend from wings into a
 *  ring as the crystals tilt -- the suns' figures overlap into a net over the whole picture.
 *
 *  Halo light has a sharp inner edge and fades outward; the sundogs move out as the crystals tilt (their offset
 *  grows like 1/cos of the tilt), the tangent arcs are parabolas whose bend follows the tilt.  The photo tints the
 *  sky; the arcs are shades of one colour family with white.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the crystals' tilt glides with the chords: sundogs move out, tangent arcs bend into rings
 *    audioAdvance     -> the suns wander (integrated)
 *    audioSwell       -> the arcs' brightness
 *
 *  Knobs: sunP (how many suns), ringP (the halos' size), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float sunP;  ///< Sun knob: how many suns, 0..1.
uniform float ringP; ///< Ring knob, 0..1.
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

/**  A halo line's light: a sharp inner edge and a soft fall-off outward, as halos look.
 *
 * @param d  The signed distance from the line (negative toward the sun). (in)
 * @param w  The outward fall-off. (in)
 *
 * @return
 *   The light, 0..1.
 **/
float haloLine( float d, float w )
{
    return exp( -pow( min( d, 0.0 ) / 0.004, 2.0 ) ) * exp( -max( d, 0.0 ) / w );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float ns = floor( 3.0 + 3.0 * clamp( sunP, 0.0, 1.0 ) );
    float R = 0.2 + 0.12 * clamp( ringP, 0.0, 1.0 );
    float h = max( audioHarmAdvance, 0.0 );
    float tilt = 0.5 + 0.5 * sin( 0.6 * h );
    float wander = 0.02 * sceneTime + 0.08 * audioAdvance;
    float bright = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = tone( imgLod( p * 0.5 + 0.5, 6.0 ), fh ) * 0.08 + famCol( fh, 0.4 ) * 0.02;
    vec3  warm = famCol( fh, 0.25 ), white = famLight( fh, 0.6, 0.85 );
    for ( int s = 0; s < 6; ++s )
    {
        float fs = float( s );
        if ( fs >= ns )
            break;
        vec2  sun = vec2( 0.75 * sin( wander * ( 0.7 + 0.2 * fs ) + 2.1 * fs ),
                          0.35 * sin( wander * ( 0.5 + 0.15 * fs ) + 1.3 * fs + 0.5 ) );
        vec2  d = p - sun;
        float r = length( d );
        float R2 = R * ( 0.9 + 0.2 * fract( fs * 0.618 ) );
        // the rings: the inner edge warm, the outer fall-off white
        float d22 = r - R2;
        vec3  l = mix( warm, white, smoothstep( 0.0, 0.03, d22 ) ) * haloLine( d22, 0.05 );
        l += mix( warm, white, smoothstep( 0.0, 0.04, r - 2.1 * R2 ) ) * haloLine( r - 2.1 * R2, 0.07 ) * 0.35;
        // the parhelic circle: a level band through the sun, fading far out
        l += white * exp( -pow( d.y / 0.003, 2.0 ) ) * exp( -abs( d.x ) / 1.2 ) * 0.45;
        // the sundogs, moving out as the crystals tilt
        float off = R2 / cos( 0.9 * tilt );
        float dd = abs( d.x ) - off;
        l += mix( warm, white, smoothstep( 0.0, 0.03, dd ) ) * haloLine( dd, 0.04 ) * exp( -pow( d.y / 0.025, 2.0 ) )
             * 1.2;
        // the tangent arcs: parabolas touching the ring above and below, hugging it as the crystals tilt
        float a = mix( 2.5, -0.85 / ( 2.0 * R2 ), tilt );
        float nrm = sqrt( 1.0 + 4.0 * a * a * d.x * d.x );
        float up = ( d.y - ( R2 + a * d.x * d.x ) ) / nrm, dn = ( -d.y - ( R2 + a * d.x * d.x ) ) / nrm;
        float wing = exp( -abs( d.x ) / 0.4 ) * 0.6;
        l += white * ( haloLine( up, 0.04 ) + haloLine( dn, 0.04 ) * 0.6 ) * wing;
        l += famLight( fh, 0.5, 0.95 ) * exp( -r / 0.015 ) * 1.5; // the sun itself
        col += l * bright * 0.55;
    }
    finish( col );
}
