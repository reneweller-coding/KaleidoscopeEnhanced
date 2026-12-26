#version 330 core
/*****************************************************************************\
 *                              GoldenSpiralNebula.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GOLDEN SPIRAL NEBULA: spirals of light-dust nested into the depth -- golden logarithmic spirals, r growing by
 *  phi every quarter turn, several arms turning one way and finer ones the other -- and the eye sinks along them
 *  without end.
 *
 *  Drawn in log-polar coordinates (log r, angle), where a logarithmic spiral is a straight line and sinking is a
 *  shift: the zoom never needs to wrap.  The dust is round grains on a lattice in those coordinates; the map is
 *  conformal, so the grains stay round on screen and grow with the radius.  One colour family from the photo, a
 *  shade per family of arms.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the spirals' pitch wavers round the golden one with the chord changes
 *    audioAdvance     -> the sinking along the arms (integrated)
 *    audioSwell       -> how much dust the arms carry
 *
 *  Knobs: armP (how many arms), grainP (the dust's size), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float armP;   ///< Arm knob: how many arms, 0..1.
uniform float grainP; ///< Grain knob: the dust's size, 0..1.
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

/**  One family of spiral arms of dust in log-polar coordinates.
 *
 * @param lp     (log r, angle). (in)
 * @param arms   How many arms. (in)
 * @param pitch  log r gained per radian. (in)
 * @param shift  The sinking (log r). (in)
 * @param grain  The grains' size (in log units). (in)
 * @param dust   How much dust. (in)
 * @param seed   The family's own offset. (in)
 *
 * @return
 *   The light.
 **/
float spiralDust( vec2 lp, float arms, float pitch, float shift, float grain, float dust, float seed )
{
    // across the arms: the phase of the line u - pitch * angle, repeated per arm
    float across = ( lp.x + shift - pitch * lp.y ) * arms / ( 6.2831853 * pitch );
    float da = abs( fract( across + seed ) - 0.5 ); // 0 on an arm
    float arm = exp( -pow( da / 0.12, 2.0 ) );
    // the dust: round grains on a lattice in (log r, angle * scale) -- conformal, so they stay round
    vec2  g = vec2( lp.x + shift, lp.y ) / grain;
    vec2  id = floor( g );
    float around = floor( 6.2831853 / grain + 0.5 ); // grains round the circle: the way round ends at the first
    float light = 0.0;
    for ( int j = 0; j < 4; ++j )
    {
        vec2  c = id + vec2( float( j & 1 ), float( j >> 1 ) );
        float hc = fract( sin( dot( vec2( c.x, mod( c.y, around ) ), vec2( 12.9898, 78.233 ) ) + seed * 17.0 )
                          * 43758.5453 );
        vec2  at = c + vec2( fract( hc * 7.3 ), fract( hc * 3.1 ) ) - 0.5;
        float r = length( g - at );
        // (out where the four cells end that are looked at here: a grain cut off there drew the lattice's edges)
        light += exp( -r * r * 9.0 ) * smoothstep( 0.5, 0.36, r ) * step( 1.0 - dust, fract( hc * 11.7 ) );
    }
    return arm * ( 0.25 + light );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float pitch = 0.3063 * ( 1.0 + 0.08 * sin( 0.7 * h ) + 0.03 * sin( 0.31 * h + 1.0 ) ); // golden: 2 ln(phi) / pi
    float arms = floor( 2.0 + 3.0 * clamp( armP, 0.0, 1.0 ) );
    // the grains' size divides a full turn, so the lattice closes up at +-pi
    float grain = 6.2831853 / floor( 6.2831853 / ( 0.03 + 0.03 * clamp( grainP, 0.0, 1.0 ) ) );
    float dust = 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    float sink = 0.05 * sceneTime + 0.22 * audioAdvance;
    float r = max( length( p ), 1e-4 );
    vec2  lp = vec2( log( r ), atan( p.y, p.x ) );
    vec3  col = vec3( 0.0 );
    // arms turning one way, finer arms the other, and a third family between
    col += famLight( fh, 0.2, 0.2 ) * spiralDust( lp, arms, pitch, sink, grain, dust, 0.0 );
    col += famLight( fh, 0.5, 0.3 )
           * spiralDust( vec2( lp.x, -lp.y ), arms + 1.0, pitch * 1.3, 0.7 * sink, grain * 0.5, dust, 0.37 );
    col += famLight( fh, 0.8, 0.5 )
           * spiralDust( lp, 2.0 * arms, pitch * 0.62, 1.3 * sink, grain * 0.5, dust * 0.8, 0.71 ) * 0.7;
    // the eye of the nebula: a soft glow at the centre, fading out
    col += famCol( fh, 0.6 ) * 0.15 * exp( -r * 6.0 );
    col *= smoothstep( 0.0, 0.05, r );
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
