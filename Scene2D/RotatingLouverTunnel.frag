#version 330 core
/*****************************************************************************\
 *                              RotatingLouverTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROTATING LOUVER TUNNEL: the tunnel's wall is a ring of louvres, slat after slat, turning in time with the beat
 *  -- a wave of turning runs along the tunnel -- and wherever the slats open, stripes of light fall in from outside
 *  and hang as shafts in the haze.
 *
 *  Every slat is a ring; it turns about its own length by the counted beats plus a step per slat, so the opening
 *  runs along the tunnel as a wave; seen from inside, a slat covers a band as wide as its cosine and the light
 *  shows through the rest.  The haze adds the same stripes seen nearer and softer, like shafts.  The light outside
 *  is the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase -> the slats turn with the beats (counted, so the turning runs on smoothly)
 *    audioAdvance   -> the flight (integrated)
 *    audioSwell     -> the light outside
 *
 *  Knobs: slatP (the slats' spacing), hazeP (how thick the haze is), hueP.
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

uniform float slatP; ///< Slat knob: the slats' spacing, 0..1.
uniform float hazeP; ///< Haze knob: how thick the haze is, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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

/**  How open the louvres are at a place along the tunnel.
 *
 * @param Y      The place along the tunnel. (in)
 * @param S      The slats' spacing. (in)
 * @param beats  The beats so far. (in)
 * @param px     A pixel in slats. (in)
 *
 * @return
 *   x the light through (0..1), y the slat's tilt (0 flat, 1 edge on).
 **/
vec2 louvre( float Y, float S, float beats, float px )
{
    float j = floor( Y / S ), f = fract( Y / S ) - 0.5;
    float th = 1.5707963 * beats + 0.35 * j;     // a quarter turn a beat, a step per slat
    float cover = 0.5 * abs( cos( th ) ) + 0.04; // the slat's half width as seen
    float through = smoothstep( cover - px, cover + px, abs( f ) );
    return vec2( through, abs( sin( th ) ) );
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
    float       beats = st.x + ( dl < 0.5 ? dl : 0.0 ); // the count carried on to this frame
    float       S = 0.25 + 0.2 * clamp( slatP, 0.0, 1.0 );
    float       px = R0 / ( r * r * resolution.y ) / S;
    float       detail = 1.0 - smoothstep( 0.15, 0.4, px );
    vec3        outside = tone( imgLod( vec2( 0.5 + 0.35 * cos( a ), 0.5 + 0.35 * sin( a ) ), 3.0 ), fh )
                          * ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2        lv = louvre( z + fly, S, beats, px );
    // the slats nearest the eye fade to their mean (since 04.12.2026): in the frame's corners a slat is a ring half a
    // unit wide that sweeps through in a few frames -- 15 frames of a blinking corner tile in 22 s on the catalogue
    // bench with the event piece
    float through = mix( 0.35, lv.x, detail * smoothstep( 0.4, 0.6, z ) );
    vec3  slat = famCol( fh, 0.35 ) * ( 0.08 + 0.2 * ( 1.0 - lv.y ) ) + outside * 0.08;
    vec3  col = mix( slat, outside * 1.2, through );
    // the shafts: the same stripes nearer in the haze, soft and faint
    float haze = 0.15 + 0.25 * clamp( hazeP, 0.0, 1.0 );
    for ( int k = 1; k <= 3; ++k )
    {
        float zk = z * ( 1.0 - 0.22 * float( k ) );
        vec2  lk = louvre( zk + fly, S, beats, 0.5 );
        col += outside * lk.x * haze * 0.25 * exp( -0.1 * zk );
    }
    col = mix( col, famCol( fh, 0.5 ) * 0.35, smoothstep( 5.0, 18.0, z ) );
    col += outside * exp( -r * 9.0 ) * 0.3;
    finish( col );
}
