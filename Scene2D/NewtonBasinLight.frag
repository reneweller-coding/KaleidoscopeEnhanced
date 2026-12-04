#version 330 core
/*****************************************************************************\
 *                              NewtonBasinLight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEWTON BASIN LIGHT: Newton's method for a cubic with three roots -- every point slides toward one of them -- and
 *  only the fractal borders between the three basins glow, where a point takes long to decide; the basins
 *  themselves stay dark.
 *
 *  The light is the smooth count of steps until a point has settled, so the borders' filigree shines brightest at
 *  its finest.  The view breathes slowly in and out of the border.  One colour family from the photo, each basin's
 *  rim a shade of its own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the three roots wander with the chord changes: the borders flow and re-knot
 *    audioRoughness   -> the relaxation factor (rough sound overshoots the steps: wilder, lacier borders)
 *    audioAdvance     -> the drift along the border (integrated)
 *
 *  Knobs: zoomP (how deep the view breathes into the border), lightP (how much of the border glows), hueP.
 *  Distinct
 *  from NewtonBasinPsychedelicSea, which colours the basins.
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
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.

uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float lightP; ///< Light knob: how much of the border glows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The complex product.
 *
 * @param a  One factor. (in)
 * @param b  The other. (in)
 *
 * @return
 *   a b.
 **/
vec2 cmulN( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  The complex quotient.
 *
 * @param a  The dividend. (in)
 * @param b  The divisor. (in)
 *
 * @return
 *   a / b.
 **/
vec2 cdivN( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    vec2  r1 = vec2( 1.0, 0.0 ) + 0.25 * vec2( sin( 0.7 * h ), cos( 0.5 * h ) );
    vec2  r2 = vec2( -0.5, 0.866 ) + 0.25 * vec2( cos( 0.6 * h + 1.0 ), sin( 0.45 * h ) );
    vec2  r3 = vec2( -0.5, -0.866 ) + 0.25 * vec2( sin( 0.55 * h + 2.0 ), cos( 0.65 * h + 1.0 ) );
    float relax = 1.0 + 0.45 * clamp( audioRoughness, 0.0, 1.0 );
    float light_k = 0.6 + 0.8 * clamp( lightP, 0.0, 1.0 );
    // the view: drifting along the border between roots 1 and 2, breathing in and out
    float drift = 0.02 * sceneTime + 0.08 * audioAdvance;
    float breath = 0.5 - 0.5 * cos( 0.04 * sceneTime );
    float zoom = mix( 0.9, mix( 0.4, 0.12, clamp( zoomP, 0.0, 1.0 ) ), breath );
    vec2  border = 0.5 * ( r1 + r2 ) * ( 0.3 + 0.25 * sin( drift ) )
                   + 0.2 * vec2( cos( 1.7 * drift ), sin( 1.3 * drift ) );
    vec2  z = border + rot2( 0.03 * sceneTime ) * p * zoom;
    float n = 0.0, which = 0.0;
    for ( int i = 0; i < 40; ++i )
    {
        vec2 a = z - r1, b = z - r2, c = z - r3;
        vec2 f = cmulN( cmulN( a, b ), c );
        vec2 df = cmulN( a, b ) + cmulN( b, c ) + cmulN( a, c );
        z -= relax * cdivN( f, df );
        float d1 = dot( z - r1, z - r1 ), d2 = dot( z - r2, z - r2 ), d3 = dot( z - r3, z - r3 );
        float dm = min( d1, min( d2, d3 ) );
        if ( dm < 1e-6 )
        {
            which = d1 == dm ? 0.0 : d2 == dm ? 1.0
                                              : 2.0;
            n += 1.0 - clamp( log( max( dm, 1e-12 ) / 1e-6 ) / log( 1e-12 / 1e-6 ), 0.0, 1.0 );
            break;
        }
        n += 1.0;
    }
    float g = pow( clamp( n / 16.0, 0.0, 1.0 ), 1.3 ) * light_k;
    vec3  col = famLight( fh, 0.2 + 0.3 * which, 0.35 * g ) * g;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
