#version 330 core
/*****************************************************************************\
 *                              LampworkBeadSwirl.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LAMPWORK BEAD SWIRL: a close macro view of lampwork glass beads, so close that their dots, eyes and spirals fill
 *  the picture: rows of round beads turning on their mandrels, glossy, each decorated with raised dots, twisted
 *  stripes or combed feathers that change with the music's sections.
 *
 *  Each bead is a slightly flattened ball seen from the side; its decoration is painted in the ball's own
 *  coordinates -- the turn round the mandrel and the place along it -- so it rolls as the bead turns; a highlight
 *  and a dark rim give the ball its volume.  The colours are shades of one family from the photo with white and a
 *  deep base.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the beads turn on their mandrels (integrated, each row at its own speed)
 *    audioSectionId/Age -> every new section brings another decoration (cross-faded over six seconds)
 *    audioSwell         -> the glass' glow from within
 *
 *  Knobs: beadP (the beads' size), decorP (how busy the decoration is), hueP.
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

uniform float beadP;  ///< Bead knob: the beads' size, 0..1.
uniform float decorP; ///< Decor knob: how busy the decoration is, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A bead's decoration at a place on the ball.
 *
 * @param phi   The turn round the mandrel. (in)
 * @param s     The place along the mandrel, -1..1. (in)
 * @param kind  0 dots with eyes, 1 twisted stripes, 2 combed feathers. (in)
 * @param busy  How dense the decoration is. (in)
 *
 * @return
 *   x the white, y the accent colour's share.
 **/
vec2 decor( float phi, float s, float kind, float busy )
{
    if ( kind < 0.5 )
    {
        float n = 5.0 + floor( 3.0 * busy );
        vec2  q = vec2( fract( phi * n / 6.2831853 ) - 0.5,
                        fract( s * 1.2 + 0.5 + 0.5 * floor( phi * n / 6.2831853 ) ) - 0.5 );
        float r = length( q );
        return vec2( smoothstep( 0.3, 0.26, r ) * smoothstep( 0.14, 0.18, r ), smoothstep( 0.13, 0.09, r ) );
    }
    if ( kind < 1.5 )
    {
        float k = 3.0 + 2.0 * floor( 2.0 * busy );
        float t = fract( phi * k / 6.2831853 + 1.2 * s );
        return vec2( smoothstep( 0.32, 0.4, abs( t - 0.5 ) ), smoothstep( 0.1, 0.02, abs( t - 0.25 ) ) );
    }
    float t = fract( phi * 3.0 / 6.2831853 + 0.3 * sin( 5.0 * s + 2.0 * phi ) );
    return vec2( smoothstep( 0.35, 0.45, abs( t - 0.5 ) ), smoothstep( 0.12, 0.04, abs( t - 0.3 - 0.1 * busy ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float H = 0.3 + 0.14 * clamp( beadP, 0.0, 1.0 );
    float busy = clamp( decorP, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float k_a = mod( max( audioSectionPrev, 0.0 ), 3.0 ), k_b = mod( max( audioSectionId, 0.0 ), 3.0 );
    float run = 0.05 * sceneTime + 0.2 * audioAdvance;
    float glow = 0.2 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    float row = floor( p.y / H + 0.5 );
    float yl = p.y - row * H;
    float x = p.x + 0.4 * run * ( fract( row * 0.37 ) - 0.5 ); // each row drifts a little sideways
    float W = H * 1.05;
    float bi = floor( x / W + 0.5 );
    float xl = x - bi * W;
    vec2  e = vec2( xl / ( 0.48 * W ), yl / ( 0.47 * H ) );
    float r2 = dot( e, e );
    // between the beads: the dark mandrel with a steel glint
    vec3 col = famCol( fh, 0.4 ) * 0.03 + vec3( 0.5 ) * exp( -pow( yl / 0.004, 2.0 ) ) * 0.12;
    if ( r2 < 1.0 )
    {
        float z = sqrt( 1.0 - r2 );
        vec3  n = normalize( vec3( e, z ) );
        float hb = hash21( vec2( bi, row ) );
        float dirn = mod( row, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float phi = atan( e.y, z ) + run * ( 0.8 + 0.4 * fract( row * 0.61 ) ) * dirn + 6.2831853 * hb;
        vec2  dc = ( 1.0 - m ) * decor( phi, e.x, k_a, busy ) + m * decor( phi, e.x, k_b, busy );
        vec3  base = famCol( fh, hb ) * 0.45;
        vec3  accent = famCol( fh, fract( hb + 0.5 ) ) * 0.9;
        vec3  c = mix( mix( base, famLight( fh, 0.5, 0.92 ), dc.x ), accent, dc.y );
        vec3  L = normalize( vec3( -0.4, 0.6, 0.7 ) );
        float dif = 0.35 + 0.65 * max( dot( n, L ), 0.0 );
        float spec = pow( max( dot( n, normalize( L + vec3( 0.0, 0.0, 1.0 ) ) ), 0.0 ), 60.0 );
        vec3  bead = c * dif + c * glow * z + famLight( fh, 0.5, 0.9 ) * spec * 0.8;
        bead *= 0.55 + 0.45 * smoothstep( 0.0, 0.35, z ); // the dark rim
        col = mix( col, bead, smoothstep( 1.0, 0.96, r2 ) );
    }
    finish( col );
}
