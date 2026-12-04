#version 330 core
/*****************************************************************************\
 *                              ColourPhaseVortices.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLOUR PHASE VORTICES: phase vortices made visible: round each singular point a phase runs once all the way
 *  round, drawn as a spiral of light between two tones of the photo; the vortices come in pairs of opposite turn
 *  that are born together out of nothing over each phrase, drift apart, circle and meet again to annihilate.
 *
 *  The phase is the sum of the angles round the positive vortices minus those round the negative ones, plus a
 *  gentle radial winding that twists the arms into spirals; a pair whose two points coincide cancels exactly, so
 *  birth and death are smooth. The light dims to dark at every singular point.  Two tones of one colour family from
 *  the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the pairs are born over each phrase, drift apart and annihilate again (staggered)
 *    audioAdvance   -> the pairs drift and the phase runs (integrated)
 *    audioSwell     -> the light's strength
 *
 *  Knobs: pairP (how many pairs), twistP (how tightly the arms wind), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float pairP;  ///< Pair knob: how many pairs, 0..1.
uniform float twistP; ///< Twist knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float N = floor( 3.0 + 2.0 * clamp( pairP, 0.0, 1.0 ) );
    float K = 8.0 + 14.0 * clamp( twistP, 0.0, 1.0 );
    float run = 0.05 * sceneTime + 0.2 * audioAdvance;
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float phase = -3.0 * run, amp = 1.0;
    for ( int i = 0; i < 5; ++i )
    {
        float fi = float( i );
        if ( fi >= N )
            break;
        vec2  c = vec2( 0.65 * sin( run * ( 0.4 + 0.1 * fi ) + 2.1 * fi ),
                        0.35 * cos( run * ( 0.33 + 0.12 * fi ) + 1.3 * fi ) );
        float s = 0.35 * sin( 3.14159265 * fract( audioPhrasePos + fi / N ) ); // 0 at birth and at death
        float a = 0.5 * run + 1.7 * fi;
        vec2  dir = vec2( cos( a ), sin( a ) );
        vec2  vp = c + 0.5 * s * dir, vm = c - 0.5 * s * dir;
        vec2  dp = p - vp, dm = p - vm;
        phase += atan( dp.y, dp.x ) - atan( dm.y, dm.x );
        phase += 0.5 * K * ( length( dp ) + length( dm ) ); // the arms wind round both points of the pair
        amp *= smoothstep( 0.0, 0.06, length( dp ) ) * smoothstep( 0.0, 0.06, length( dm ) )
               + ( 1.0 - smoothstep( 0.0, 0.02, s ) );
    }
    float b = 0.5 + 0.5 * cos( phase );
    vec3  col = mix( famCol( fh, 0.2 ), famCol( fh, 0.8 ), b )
                * ( 0.15 + 0.7 * clamp( amp, 0.0, 1.0 ) * ( 0.4 + 0.6 * b ) ) * glow;
    finish( col );
}
