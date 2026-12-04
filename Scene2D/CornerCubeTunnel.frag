#version 330 core
/*****************************************************************************\
 *                              CornerCubeTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CORNER CUBE TUNNEL: looking into the corner where three mirrors meet at right angles: the object hanging in
 *  front of the corner is seen eight times -- once directly and in every combination of the three mirrors -- and
 *  the images close into a hexagon round the corner's point, which blurs and opens as the eye comes nearer.
 *
 *  Optics: a ray reflected by the planes x = 0, y = 0 or z = 0 has that coordinate's sign flipped, so tracing in
 *  the unfolded space (all coordinates folded to their absolute values) and counting the flips gives every image at
 *  once. A section takes one mirror away (two mirrors: four images), the next brings it back.  The object is a
 *  photo- textured ball in one colour family; every bounce costs a tenth of the light.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the eye's approach to the corner and back (integrated)
 *    audioSectionId/Age -> every new section takes away or brings back the third mirror (over six seconds)
 *    audioSwell         -> the ball's glow
 *
 *  Knobs: ballP (the ball's size), approachP (how close the eye comes), hueP.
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

uniform float ballP;     ///< Ball knob: the ball's size, 0..1.
uniform float approachP; ///< Approach knob: how close the eye comes, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The scene in the unfolded space: the ball, the mirrors' faint grid, seen along a ray with the given mirrors.
 *
 * @param ro     The ray's start. (in)
 * @param rd     The ray's direction. (in)
 * @param three  1 with the third mirror (z = 0), 0 without. (in)
 * @param R      The ball's radius. (in)
 * @param fh     The colour family. (in)
 *
 * @return
 *   The light.
 **/
vec3 cornerLight( vec3 ro, vec3 rd, float three, float R, float fh )
{
    vec3  ctr = vec3( 0.55, 0.45, 0.5 );
    float t = 0.0;
    for ( int i = 0; i < 80; ++i )
    {
        vec3  x = ro + rd * t;
        vec3  f = vec3( abs( x.x ), abs( x.y ), three > 0.5 ? abs( x.z ) : x.z );
        float d = length( f - ctr ) - R;
        if ( d < 0.002 )
        {
            float flips = step( x.x, 0.0 ) + step( x.y, 0.0 ) + ( three > 0.5 ? step( x.z, 0.0 ) : 0.0 );
            vec3  n = normalize( f - ctr );
            vec2 uv = vec2( abs( atan( n.z, n.x ) ) / 3.14159265, n.y * 0.5 + 0.5 ); // mirrored round the ball: no seam
            vec3  photo = imgLod( uv, 1.0 + 0.5 * flips );
            float fres = pow( 1.0 - abs( dot( n, normalize( rd ) ) ), 2.0 );
            vec3  c = famCol( fh, 0.15 + 0.7 * luma( photo ) ) * ( 0.3 + 1.1 * luma( photo ) )
                      + famLight( fh, 0.6, 0.5 ) * fres * 0.4;
            return c * pow( 0.9, flips );
        }
        t += d * 0.9;
        if ( t > 12.0 )
            break;
    }
    // past the ball: the dark glass of the room
    return famCol( fh, 0.45 ) * 0.03;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float R = 0.3 + 0.12 * clamp( ballP, 0.0, 1.0 );
    float swing = 0.5 - 0.5 * cos( 0.05 * sceneTime + 0.25 * audioAdvance );
    float dist = mix( 2.2, 1.45 - 0.1 * clamp( approachP, 0.0, 1.0 ), swing ); // the eye stays outside the ball
                                                                               // (> 1.33)
    float three = mix( mod( max( audioSectionPrev, 0.0 ) + 1.0, 2.0 ), mod( max( audioSectionId, 0.0 ) + 1.0, 2.0 ),
                       smoothstep( 0.0, 6.0, audioSectionAge ) );
    // the eye on the corner's diagonal, looking into it
    vec3 axis = normalize( vec3( 1.0, 1.0, 1.0 ) );
    vec3 ro = axis * dist + 0.1 * vec3( sin( 0.04 * sceneTime ), cos( 0.035 * sceneTime ), 0.0 );
    vec3 fw = normalize( -ro );
    vec3 rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 up = cross( rt, fw );
    vec3 rd = normalize( fw * 0.8 + rt * p.x + up * p.y );
    vec3 c_a = cornerLight( ro, rd, 0.0, R, fh ), c_b = cornerLight( ro, rd, 1.0, R, fh );
    vec3 col = mix( c_a, c_b, three ) * ( 0.9 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    finish( col );
}
