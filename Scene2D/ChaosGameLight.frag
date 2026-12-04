#version 330 core
/*****************************************************************************\
 *                              ChaosGameLight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHAOS GAME LIGHT: the fractal of the chaos game -- jump a fraction of the way toward a random corner of a
 *  polygon, again and again -- whose corners lie outside the frame, so the fractal fills the screen, and the view
 *  swings in toward one corner and out again through its self-similar layers.
 *
 *  A point belongs to the fractal when it can be pulled back toward the nearest corner, over and over, without
 *  leaving the polygon: the light is how long it stays, a smooth count that shows every level at once.  The jump
 *  fraction makes the copies just touch: 1 / (2 (1 + cos(2 pi / n) + ...)) of the way (1/2 for the triangle, 1/(1 +
 *  phi) for the pentagon).  One colour family from the photo, a shade per corner.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of corners steps with the chord changes (3, 5, 6, 8), the light of two counts
 *                        cross-faded
 *    audioAdvance     -> the swing in and out and the polygon's slow turn (integrated)
 *    audioSwell       -> the fractal's glow widens
 *
 *  Knobs: swingP (how deep the view swings toward the corner), glowP (the light's reach), hueP.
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

uniform float swingP; ///< Swing knob: how deep the view swings toward the corner, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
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

/**  The corner count of a step in the cycle 3, 5, 6, 8.
 *
 * @param k  The step. (in)
 *
 * @return
 *   The number of corners.
 **/
float cornerCount( float k )
{
    float m = mod( k, 4.0 );
    return m < 0.5 ? 3.0 : m < 1.5 ? 5.0
                       : m < 2.5   ? 6.0
                                   : 8.0;
}

/**  How long a point survives the pull-back toward the nearest corner of an n-gon (corners on the unit circle).
 *
 * @param z     The point. (in)
 * @param n     The number of corners. (in)
 * @param turn  The polygon's turn. (in)
 * @param c     Returns the corner of the last pull. (out)
 *
 * @return
 *   The smooth count, 0..24.
 **/
float chaosStay( vec2 z, float n, float turn, out float c )
{
    // the touching ratio: 1 / (2 (1 + sum of cos(2 pi k / n) for k up to n / 4))
    float sum = 1.0;
    for ( int k = 1; k <= 2; ++k )
        if ( float( k ) <= floor( n / 4.0 ) )
            sum += cos( 6.2831853 * float( k ) / n );
    float r = 1.0 / ( 2.0 * sum );
    float cnt = 0.0;
    c = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        float a = atan( z.y, z.x ) - turn;
        float k = floor( a * n / 6.2831853 + 0.5 );
        float ca = k * 6.2831853 / n + turn;
        vec2  v = vec2( cos( ca ), sin( ca ) );
        z = v + ( z - v ) / r;
        c = mod( k, n );
        float l = length( z );
        if ( l > 1.15 )
        {
            cnt += 1.0 - clamp( ( l - 1.15 ) / 1.5, 0.0, 1.0 );
            return cnt;
        }
        cnt += 1.0;
    }
    return cnt;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float n_a = cornerCount( hk ), n_b = cornerCount( hk + 1.0 );
    float drift = 0.02 * sceneTime + 0.08 * audioAdvance;
    float swing = 0.5 - 0.5 * cos( 0.8 * drift );
    float turn = 0.15 * drift;
    float zoom = 0.42 * exp( -swing * ( 1.0 + 2.2 * clamp( swingP, 0.0, 1.0 ) ) );
    // toward the corner at angle 'turn' (present in every polygon of the cycle)
    vec2 corner = vec2( cos( turn ), sin( turn ) );
    vec2 z = mix( corner * 0.3, corner * 0.9, swing ) + p * zoom * 1.6;
    // a point near the fractal survives some eight pulls more than its neighbours at this pixel size
    float reach = 1.5 * clamp( glowP, 0.0, 1.0 ) + 1.5 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        float w = j == 0 ? 1.0 - hm : hm;
        if ( w < 0.01 )
            continue;
        float n = j == 0 ? n_a : n_b;
        float cn;
        float s = chaosStay( z, n, turn, cn );
        float g = smoothstep( 1.5, 9.0 - reach, s );
        col += w * famLight( fh, fract( cn / n * 0.6 + 0.1 ), 0.35 * g * g ) * g;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
