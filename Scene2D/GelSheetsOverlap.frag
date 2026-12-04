#version 330 core
/*****************************************************************************\
 *                              GelSheetsOverlap.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEL SHEETS OVERLAP: transparent colour gels drift over a light table, turning slowly, and where they overlap
 *  their colours mix by subtraction into deeper tones; their edges glow where the light leaks past them; they drift
 *  with the music's phase, and every section lays a new set of sheets (cross-faded).
 *
 *  Every sheet is a rounded rectangle with its own place, angle and filter; the light that reaches a place is the
 *  table's light multiplied by every sheet over it, so two sheets give a deeper colour than either.  A section's
 *  set comes from its number.  The filters are two or three shades of the photo's colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase         -> the sheets drift and turn (integrated)
 *    audioSectionId/Age -> every section lays a new set of sheets (cross-faded over six seconds)
 *    audioSwell         -> the table's light
 *
 *  Knobs: countP (how many sheets), sizeP (the sheets' size), hueP.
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

uniform float countP; ///< Count knob: how many sheets, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/**  The light through a set of sheets at a place.
 *
 * @param p    The place. (in)
 * @param sec  The section, which lays the set. (in)
 * @param n    How many sheets. (in)
 * @param sz   The sheets' size. (in)
 * @param run  The drift. (in)
 * @param fh   The family's hue. (in)
 *
 * @return
 *   rgb the transmitted share, a the edges' glow.
 **/
vec4 sheets( vec2 p, float sec, float n, float sz, float run, float fh )
{
    vec3  t = vec3( 1.0 );
    float edge = 0.0;
    for ( int k = 0; k < 9; ++k )
    {
        float i = float( k );
        if ( i >= n )
            break;
        vec2  h = hash22( vec2( i, sec * 3.7 + 1.0 ) );
        vec2  c = vec2( ( h.x - 0.5 ) * 1.5, ( h.y - 0.5 ) * 0.85 )
                  + 0.15 * vec2( sin( run * ( 0.6 + 0.1 * i ) + i ), cos( run * ( 0.5 + 0.13 * i ) + 2.0 * i ) );
        float an = 6.2831853 * hash11( i + sec * 9.1 ) + 0.3 * sin( run * 0.4 + i );
        vec2  q = rot2( an ) * ( p - c );
        vec2  hs = sz * vec2( 0.35 + 0.25 * hash11( i * 2.3 + sec ), 0.22 + 0.15 * hash11( i * 4.1 + sec ) );
        vec2  dq = abs( q ) - hs + 0.04;
        float d = length( max( dq, 0.0 ) ) + min( max( dq.x, dq.y ), 0.0 ) - 0.04;
        float inside = 1.0 - smoothstep( -0.003, 0.003, d );
        vec3  filt = mix( vec3( 1.0 ), famCol( fh, 0.15 + 0.7 * hash11( i * 7.7 + sec ) ), 0.7 );
        t *= mix( vec3( 1.0 ), filt, inside );
        edge += exp( -pow( d / 0.006, 2.0 ) );
    }
    return vec4( t, edge );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float n = floor( 4.0 + 5.0 * clamp( countP, 0.0, 1.0 ) );
    float sz = 0.8 + 0.5 * clamp( sizeP, 0.0, 1.0 );
    float run = 0.05 * sceneTime + 0.4 * audioPhase;
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    vec4  s_a = sheets( p, max( audioSectionPrev, 0.0 ), n, sz, run, fh );
    vec4  s_b = sheets( p, max( audioSectionId, 0.0 ), n, sz, run, fh );
    vec4  s = mix( s_a, s_b, m );
    vec3  table = famLight( fh, 0.5, 0.75 ) * ( 0.55 + 0.45 * exp( -dot( p, p ) * 1.2 ) )
                  * ( 0.6 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = table * s.rgb + famLight( fh, 0.5, 0.9 ) * s.a * 0.25;
    finish( col );
}
