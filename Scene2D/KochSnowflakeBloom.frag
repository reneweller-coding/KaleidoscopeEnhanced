#version 330 core
/*****************************************************************************\
 *                              KochSnowflakeBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KOCH SNOWFLAKE BLOOM: a floor of Koch snowflakes of two sizes -- large flakes on a hexagonal lattice, small ones
 *  turned by thirty degrees in the gaps between them -- drawn only by their edges of light; the edges' order grows
 *  and shrinks, every straight piece bending into four, and the whole floor turns slowly.
 *
 *  A flake's edge is found by turning the point into one third of the flake and following the Koch curve down: at
 *  every level the point picks the nearer of the curve's four pieces (by symmetry, of two) and is carried into that
 *  piece's frame, three times larger.  One colour family from the photo, the two sizes in neighbouring shades.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the edges' order (gliding: the light of two orders is cross-faded): loud music, finer edges
 *    audioAdvance -> the floor turns (integrated)
 *    audioKick    -> the edges flash (light)
 *
 *  Knobs: sizeP (the flakes' size on screen), edgeP (the edges' width), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
uniform float edgeP; ///< Edge knob: the edges' width, 0..1.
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

/**  The distance to a segment.
 *
 * @param p  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segK( vec2 p, vec2 a, vec2 b )
{
    vec2 ab = b - a;
    return length( p - a - ab * clamp( dot( p - a, ab ) / dot( ab, ab ), 0.0, 1.0 ) );
}

/**  The distance to the Koch curve of order n from (-1, 0) to (1, 0), its bumps toward +y.
 *
 * @param p  The point. (in)
 * @param n  The order. (in)
 *
 * @return
 *   The distance.
 **/
float kochCurve( vec2 p, int n )
{
    const vec2 Top = vec2( 0.0, 0.5773503 ), Foot = vec2( 0.3333333, 0.0 );
    const vec2 Dir = vec2( 0.5, -0.8660254 ), Out = vec2( 0.8660254, 0.5 ); // the descending piece's frame
    float      s = 1.0;
    for ( int i = 0; i < 6; ++i )
    {
        if ( i >= n )
            break;
        p.x = abs( p.x );
        if ( segK( p, Top, Foot ) < segK( p, Foot, vec2( 1.0, 0.0 ) ) )
        {
            vec2 m = 0.5 * ( Top + Foot );
            p = 3.0 * vec2( dot( p - m, Dir ), dot( p - m, Out ) );
        }
        else
        {
            p = 3.0 * ( p - vec2( 0.6666667, 0.0 ) );
        }
        s *= 3.0;
    }
    return segK( p, vec2( -1.0, 0.0 ), vec2( 1.0, 0.0 ) ) / s;
}

/**  The distance to a Koch snowflake's edge (its triangle's corners on the unit circle, one pointing up).
 *
 * @param p  The point (centre at 0). (in)
 * @param n  The order. (in)
 *
 * @return
 *   The distance.
 **/
float kochFlake( vec2 p, int n )
{
    // turn the point into the third of the flake below the centre: the edge y = -0.5, bumps downward
    float a = atan( p.y, p.x ) + 1.5707963;
    float k = floor( a / 2.0943951 + 0.5 );
    p = rot2( k * 2.0943951 ) * p;
    return kochCurve( vec2( p.x, -p.y - 0.5 ) / 0.8660254, n ) * 0.8660254;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.32 + 0.3 * clamp( sizeP, 0.0, 1.0 ); // the large flakes' circumradius on screen
    float order = 1.5 + 2.8 * clamp( audioSwell, 0.0, 1.0 );
    float ok = floor( order ), om = smoothstep( 0.2, 0.8, order - ok );
    float w = ( 1.0 + 1.2 * clamp( edgeP, 0.0, 1.0 ) ) / resolution.y / S; // a pixel, in flake units
    float kick = clamp( audioKick, 0.0, 1.0 );
    vec2  q = rot2( 0.02 * sceneTime + 0.08 * audioAdvance ) * p / S;
    // the large flakes on a hexagonal lattice, the small ones at the lattice triangles' centres
    const vec2 A = vec2( 1.7320508, 0.0 ), B = vec2( 0.8660254, 1.5 );
    vec2       f = inverse( mat2( A, B ) ) * q;
    vec2       g0 = floor( f );
    float      d_l = 1e9, d_l2 = 1e9, d_s = 1e9, d_s2 = 1e9;
    for ( int j = 0; j < 4; ++j )
    {
        vec2 c_l = mat2( A, B ) * ( g0 + vec2( float( j & 1 ), float( j >> 1 ) ) );
        d_l = min( d_l, kochFlake( q - c_l, int( ok ) ) );
        d_l2 = min( d_l2, kochFlake( q - c_l, int( ok ) + 1 ) );
        for ( int k = 0; k < 2; ++k )
        {
            vec2 c_s = c_l + ( k == 0 ? ( A + B ) / 3.0 : 2.0 * ( A + B ) / 3.0 );
            vec2 r = rot2( 0.5235988 ) * ( q - c_s ) * 1.7320508;
            d_s = min( d_s, kochFlake( r, int( ok ) ) / 1.7320508 );
            d_s2 = min( d_s2, kochFlake( r, int( ok ) + 1 ) / 1.7320508 );
        }
    }
    float g_l = ( 1.0 - om ) * exp( -pow( d_l / w, 2.0 ) ) + om * exp( -pow( d_l2 / w, 2.0 ) );
    float g_s = ( 1.0 - om ) * exp( -pow( d_s / w, 2.0 ) ) + om * exp( -pow( d_s2 / w, 2.0 ) );
    float h_l = exp( -min( d_l, d_l2 ) / ( w * 14.0 ) ) * 0.15, h_s = exp( -min( d_s, d_s2 ) / ( w * 14.0 ) ) * 0.15;
    vec3  col = famLight( fh, 0.3, 0.3 * g_l ) * ( g_l + h_l ) * ( 1.0 + kick )
                + famLight( fh, 0.65, 0.3 * g_s ) * ( g_s + h_s ) * ( 1.0 + kick );
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
