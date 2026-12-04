#version 330 core
/*****************************************************************************\
 *                              LycraSleeveTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LYCRA SLEEVE TUNNEL: inside a long stretched sleeve of fabric lit in colour from outside: the light shines
 *  through the thin cloth, and waves roll through the fabric with the bass, the cloth glowing brighter where it is
 *  stretched thin over a crest.
 *
 *  The fabric is a height field on the tunnel's wall: travelling waves with a whole number of crests around, their
 *  height the bass (smoothed in a small field of the scene's own); the cloth is lit by its slope against a light
 *  that circles slowly, and lets more light through where it stretches over a crest.  A faint knit shows close up.
 *  The light outside is the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass    -> the waves rolling through the fabric (smoothed)
 *    audioAdvance -> the flight (integrated)
 *    audioPhase   -> the light outside circles (integrated)
 *    audioSwell   -> the light's strength
 *
 *  Knobs: waveP (the waves' length), knitP (how much the knit shows), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP; ///< Wave knob.
uniform float knitP; ///< Knit knob: how much the knit shows, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: the bass smoothed.
 *
 * @return
 *   x the smoothed bass, 0, 0, 1.
 **/
vec4 stateStep()
{
    float b = clamp( audioBass, 0.0, 1.0 );
    float old = stateFrame < 0.5 ? b : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( mix( old, b, 0.05 ), 0.0, 0.0, 1.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       Y = z + fly;
    float       lam = 0.6 + 0.6 * clamp( waveP, 0.0, 1.0 );
    float       bass = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    float       amp = 0.15 + 0.85 * bass;
    float       run = 0.5 * sceneTime;
    // the waves: whole numbers of crests around, rolling along
    float ph1 = 3.0 * a + 6.2831853 * Y / lam - run, ph2 = -2.0 * a + 6.2831853 * Y / ( 1.7 * lam ) - 0.7 * run;
    float ph3 = 5.0 * a + 6.2831853 * Y / ( 0.6 * lam ) + 0.4 * run;
    // Toward the far end the sleeve's depth runs ever faster across the pixels (dY per pixel, px below); each wave
    // fades out where its phase turns more than a quarter of a turn a pixel, the finest first (since 04.12.2026: they
    // aliased into a new ripple every frame as the sleeve flew -- shimmer 1.06-1.07 on the catalogue bench)
    float px = R0 / ( r * r * resolution.y );
    float w1 = 1.0 - smoothstep( 0.8, 1.6, 6.2831853 * px / lam );
    float w2 = 1.0 - smoothstep( 0.8, 1.6, 6.2831853 * px / ( 1.7 * lam ) );
    float w3 = 1.0 - smoothstep( 0.8, 1.6, 6.2831853 * px / ( 0.6 * lam ) );
    float hx = amp * ( 3.0 * cos( ph1 ) * 0.5 * w1 - 2.0 * cos( ph2 ) * 0.35 * w2 + 5.0 * cos( ph3 ) * 0.15 * w3 );
    float hy = amp * 6.2831853
               * ( cos( ph1 ) * 0.5 / lam * w1 + cos( ph2 ) * 0.35 / ( 1.7 * lam ) * w2
                   + cos( ph3 ) * 0.15 / ( 0.6 * lam ) * w3 );
    float hh = amp * ( sin( ph1 ) * 0.5 * w1 + sin( ph2 ) * 0.35 * w2 + sin( ph3 ) * 0.15 * w3 );
    float la = 0.03 * sceneTime + 0.3 * audioPhase;
    float slope = 0.5 + 0.25 * ( hx * cos( a - la ) * 0.4 + hy * 0.15 );
    float stretch = 0.75 + 0.5 * hh; // thinner over the crests
    vec3  light = tone(
        imgLod( vec2( 0.5 + 0.3 * cos( a - 0.3 * la ), 0.5 + 0.3 * sin( a - 0.3 * la ) ) + vec2( 0.0, 0.0 ), 4.5 ),
        fh );
    // the knit: ribs along the sleeve, fading where they are finer than a pixel can show -- around it and, toward the
    // far end, along it (px).  Since 04.12.2026; until then the knit had stitches across the sleeve too, sin( Y 220 ),
    // which the flight carried by some three radians in a frame of 1/30 s: the near wall's stitches ran backwards and
    // forwards at random (shimmer 1.06-1.09 on the catalogue bench, all round the edge of the picture), and the ribs
    // around a ring of 0.4 were a radian a pixel at 360 lines.
    float knit = 1.0
                 + ( 0.08 + 0.12 * clamp( knitP, 0.0, 1.0 ) ) * sin( a * 160.0 )
                       * ( 1.0 - smoothstep( 0.004, 0.012, px ) )
                       * ( 1.0 - smoothstep( 0.6, 1.2, 160.0 / ( r * resolution.y ) ) );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = light * clamp( slope, 0.0, 1.2 ) * stretch * knit * glow * 1.5;
    col = mix( col, light * 0.4, smoothstep( 5.0, 18.0, z ) );
    col += light * exp( -r * 8.0 ) * 0.4;
    finish( max( col, vec3( 0.0 ) ) );
}
