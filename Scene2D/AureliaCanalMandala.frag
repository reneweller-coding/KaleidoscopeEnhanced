#version 330 core
/*****************************************************************************\
 *                              AureliaCanalMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AURELIA CANAL MANDALA: the canal network of a moon jelly drawn as a glowing mandala and repeated over the
 *  picture: eight straight canals run out from the centre, branched canals fork between them, a ring canal closes
 *  them at the rim, and four horseshoe-shaped gonads glow round the middle; the bell pulses with the music and the
 *  canals branch further as the chords move.
 *
 *  The mandala is folded into a mirrored eighth; each level of branches leaves its parent at its own radius and
 *  parts from it smoothly; a level's weight fades in with the harmony, so new forks grow out of the old ones.  The
 *  canals are shades of one colour family from the photo, the gonads a warmer shade of it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the bell pulses (integrated: with the music's drive) and the mandalas turn slowly
 *    audioHarmAdvance -> how far the canals branch (gliding with the chords)
 *    audioSwell       -> the canals' glow
 *
 *  Knobs: sizeP (the mandalas' size), fringeP (how dense the rim's fringe is), hueP.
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

uniform float sizeP;   ///< Size knob, 0..1.
uniform float fringeP; ///< Fringe knob: how dense the rim's fringe is, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/**  A canal's light at a place: a thin line along the angle phi(r) of the canal.
 *
 * @param phi  The place's angle in the folded eighth. (in)
 * @param pc   The canal's angle there. (in)
 * @param rs   The place's radius on screen. (in)
 *
 * @return
 *   The light, 0..1.
 **/
float canal( float phi, float pc, float rs )
{
    return exp( -pow( ( phi - pc ) * rs / 0.004, 2.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float lv = 1.0 + 2.0 * ( 0.5 + 0.5 * sin( 0.6 * h ) ); // branch levels, 1..3, gliding
    float beat = 0.25 * sceneTime + 1.0 * audioAdvance;
    float pulse = 0.5 - 0.5 * cos( 3.14159265 * beat );
    float turn = 0.01 * sceneTime + 0.04 * audioAdvance;
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float sz = 0.52 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    float fr = floor( 60.0 + 60.0 * clamp( fringeP, 0.0, 1.0 ) );
    // the mandalas on a lattice, one in the middle
    vec2 L = vec2( 2.3, 2.1 ) * sz;
    vec2 q = p - L * floor( p / L + 0.5 );
    q = rot2( turn ) * q;
    float       R = sz * ( 1.0 - 0.06 * pulse );
    float       rs = length( q ), r = rs / R, a = atan( q.y, q.x );
    const float Sec = 0.7853982;
    float       phi = abs( mod( a, Sec ) - 0.5 * Sec ); // the mirrored eighth: 0 on a straight canal
    float       in1 = smoothstep( 1.02, 0.98, r );
    float       c = canal( phi, 0.0, rs ) * smoothstep( 0.08, 0.15, r );
    // the forks: each level leaves its parent at its own radius and parts from it smoothly
    float half8 = 0.5 * Sec;
    float b1 = smoothstep( 0.38, 0.52, r );
    c += canal( phi, half8 * 0.5 * b1, rs ) * step( 0.38, r ) * clamp( lv, 0.0, 1.0 );
    float b2 = smoothstep( 0.58, 0.7, r );
    float w2 = clamp( lv - 1.0, 0.0, 1.0 ) * step( 0.58, r );
    c += ( canal( phi, half8 * ( 0.5 - 0.25 * b2 ), rs ) + canal( phi, half8 * ( 0.5 + 0.25 * b2 ), rs ) ) * w2;
    float b3 = smoothstep( 0.76, 0.86, r );
    float w3 = clamp( lv - 2.0, 0.0, 1.0 ) * step( 0.76, r );
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float par = 0.5 + ( fk < 1.5 ? -0.25 : 0.25 );
        float sgn = mod( fk, 2.0 ) < 0.5 ? -1.0 : 1.0;
        c += canal( phi, half8 * ( par + sgn * 0.125 * b3 ), rs ) * w3;
    }
    c *= in1;
    float ring_c = exp( -pow( ( r - 1.0 ) * R / 0.004, 2.0 ) );
    float fringe = smoothstep( 0.6, 1.0, cos( fr * a ) ) * smoothstep( 1.0, 1.02, r ) * smoothstep( 1.12, 1.03, r );
    // the four gonads: horseshoes round the middle, in the gaps between the main canals
    float a4 = mod( a + 0.7853982, 1.5707963 ) - 0.7853982;
    vec2  gq = rs * vec2( cos( a4 ), sin( a4 ) ) / R - vec2( 0.32, 0.0 );
    float gon = exp( -pow( ( length( gq ) - 0.12 ) / 0.025, 2.0 ) ) * smoothstep( -0.05, 0.04, gq.x + 0.06 );
    vec3  col = famCol( fh, 0.45 ) * 0.015 + famCol( fh, 0.5 ) * 0.05 * in1;
    col += famLight( fh, 0.5, 0.5 ) * ( c * ( 0.8 + 0.4 * pulse ) + ring_c * 0.9 + fringe * 0.25 ) * glow;
    col += famLight( fh, 0.85, 0.35 ) * gon * glow * 0.9;
    finish( famExpose( col, 2.00, 1.00, 0.03, fh ) );
}
