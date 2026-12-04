#version 330 core
/*****************************************************************************\
 *                              LiftingScalesTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIFTING SCALES TUNNEL: the tunnel's wall is covered in overlapping scales, and waves run along it in time with
 *  the beat, lifting the scales so the light beneath them shines out at their rims.
 *
 *  The scales sit in staggered rows, each a disc that covers the row before it; a scale's lift is a wave travelling
 *  along the tunnel, one crest every few beats, counted in a small field of the scene's own -- a lifted scale
 *  darkens as it tilts away and a bright crescent of the light underneath opens along its rim.  The scales are the
 *  photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase -> the waves lifting the scales (beats counted, the waves running on in step)
 *    audioAdvance   -> the flight (integrated)
 *    audioSwell     -> the light beneath the scales
 *
 *  Knobs: countP (scales around), liftP (how high they lift), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float countP; ///< Count knob: scales around, 0..1.
uniform float liftP;  ///< Lift knob: how high they lift, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60 32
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


/**  The state pass: the beats counted by summing the beat phase's steps.
 *
 * @return
 *   x the beats so far, y the last beat phase, 0, 1.
 **/
vec4 stateStep()
{
    float bp = clamp( audioBeatPhase, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( 0.0, bp, 0.0, 1.0 );
    vec4  old = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float d = fract( bp - old.y + 1.0 );
    if ( d > 0.5 )
        d = 0.0;
    return vec4( mod( old.x + d, 4096.0 ), bp, 0.0, 1.0 );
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
    vec4        st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float       dl = fract( clamp( audioBeatPhase, 0.0, 1.0 ) - st.y + 1.0 );
    float       beats = st.x + ( dl < 0.5 ? dl : 0.0 );               // the count carried on to this frame
    float       M = floor( 14.0 + 10.0 * clamp( countP, 0.0, 1.0 ) ); // scales around
    float       w = 6.2831853 * R0 / M;                               // a scale's width
    float       x = ( a + 0.01 * sceneTime ) * R0 / w, y = ( z + fly ) / ( 0.55 * w );
    float       px = R0 / ( r * r * resolution.y ) / ( 0.55 * w ); // a pixel in rows
    float       detail = 1.0 - smoothstep( 0.15, 0.4, px );
    // the topmost scale over this place: rows nearer the eye cover the ones before
    float best = -1.0, bi = 0.0, bj = 0.0;
    vec2  bl = vec2( 0.0 );
    float j0 = floor( y );
    for ( int dj = 2; dj >= -1; --dj )
    {
        float j = j0 + float( dj );
        float off = 0.5 * mod( j, 2.0 );
        float i = floor( x - off + 0.5 );
        for ( int di = -1; di <= 1; ++di )
        {
            float ii = i + float( di );
            vec2  l = vec2( x - off - ii, ( y - j ) * 0.55 ); // in scale widths
            if ( best < 0.0 && length( l * vec2( 1.0, 0.9 ) ) < 0.62 )
            {
                best = j;
                bi = ii;
                bj = j;
                bl = l;
            }
        }
    }
    float lift = ( 0.4 + 0.6 * clamp( liftP, 0.0, 1.0 ) )
                 * smoothstep( 0.55, 1.0,
                               0.5
                                   + 0.5
                                         * sin( 6.2831853 * ( bj * 0.12 - beats / 4.0 )
                                                + 0.4 * sin( 6.2831853 * bi / M * 2.0 ) ) );
    float rr = length( bl * vec2( 1.0, 0.9 ) ) / 0.62; // 0 at the scale's root, 1 at its rim
    vec3  scale = tone( imgLod( vec2( mod( bi, M ) / M, fract( bj * 0.071 ) ) * 0.8 + 0.1, 2.5 ), fh );
    float tilt = 1.0 - 0.45 * lift * rr;
    float rim = exp( -pow( ( 1.0 - rr ) / ( 0.08 + 0.25 * lift ), 2.0 ) ) * smoothstep( 0.0, 0.3, -bl.y + 0.2 );
    vec3  under = famLight( fh, 0.7, 0.5 ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3 col = best < 0.0 ? under * 0.2 : scale * ( 0.35 + 0.55 * ( 1.0 - rr * rr ) ) * tilt + under * rim * lift * 1.2;
    col += famLight( fh, 0.5, 0.6 ) * exp( -pow( ( 1.0 - rr ) / 0.04, 2.0 ) ) * 0.12 * detail;
    col = mix( mix( scale * 0.5 + under * 0.15, col, detail ), famCol( fh, 0.5 ) * 0.3, smoothstep( 5.0, 18.0, z ) );
    col += under * exp( -r * 9.0 ) * 0.4;
    finish( col );
}
