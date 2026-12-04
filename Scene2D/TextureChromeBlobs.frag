#version 330 core
/*****************************************************************************\
 *                              TextureChromeBlobs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CHROME BLOBS: blobs of liquid chrome drift through the dark, mirroring the photo as their surroundings,
 *  and melt into one another as the music swells; the louder it is, the more of them there are.
 *
 *  The blobs are a metaball field -- a sum of soft bumps, one per blob, wandering on slow paths -- and its surface
 *  is the level where the sum reaches one; the field's slope gives the surface's normal, and the view reflected
 *  from it reads the photo as the world around and catches two lights.  The bumps widen with the swell, so
 *  neighbours flow together; the loudness (smoothed in a small field of the scene's own) sets how many blobs there
 *  are, the newest one fading in. The chrome is tinted by one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the blobs melt together
 *    audioLevel   -> how many blobs there are (smoothed; the last one fades in and out)
 *    audioAdvance -> the blobs drift (integrated)
 *
 *  Knobs: sizeP (the blobs' size), shineP (the lights' strength), hueP.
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

uniform float sizeP;  ///< Size knob, 0..1.
uniform float shineP; ///< Shine knob: the lights' strength, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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


/**  The state pass: the loudness smoothed.
 *
 * @return
 *   x the smoothed loudness, 0, 0, 1.
 **/
vec4 stateStep()
{
    float l = clamp( audioLevel, 0.0, 1.0 );
    float old = stateFrame < 0.5 ? l : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( mix( old, l, 0.02 ), 0.0, 0.0, 1.0 );
}

/**  The metaball field and its slope at a place.
 *
 * @param p    The place. (in)
 * @param n    How many blobs (fractional: the last one fades in). (in)
 * @param s    The bumps' width. (in)
 * @param run  The drift's progress. (in)
 *
 * @return
 *   x the field, yz its slope.
 **/
vec3 field( vec2 p, float n, float s, float run )
{
    vec3 f = vec3( 0.0 );
    for ( int k = 0; k < 12; ++k )
    {
        float i = float( k );
        float w = clamp( n - i, 0.0, 1.0 );
        if ( w <= 0.0 )
            break;
        vec2  c = vec2( 0.75 * sin( run * ( 0.31 + 0.07 * i ) + 1.7 * i ),
                        0.4 * cos( run * ( 0.23 + 0.05 * i ) + 2.9 * i ) );
        vec2  d = p - c;
        float rr = dot( d, d );
        float b = w * s * s / max( rr, 1e-4 ); // one at the blob's radius s
        f.x += b;
        f.yz += -2.0 * d * b * b / max( w * s * s, 1e-4 );
    }
    return f;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float fh = famHue();
    float level = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    float n = 4.0 + 7.0 * level;
    float s = ( 0.13 + 0.07 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.85 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) );
    float run = 0.08 * sceneTime + 0.3 * audioAdvance;
    vec3  f = field( p, n, s, run );
    float px = 1.0 / resolution.y;
    float edge = ( f.x - 1.0 ) / max( length( f.yz ), 1e-3 ); // the distance to the surface, roughly
    float inside = smoothstep( -1.5 * px, 1.5 * px, edge );
    vec3  N = normalize( vec3( -f.yz * 0.08, 1.0 ) );
    vec3  R = reflect( vec3( 0.0, 0.0, -1.0 ), N );
    vec3  env = imgLod( vec2( 0.5 ) + 0.45 * R.xy / ( 1.0 + abs( R.z ) ), 2.0 );
    vec3  tint = famCol( fh, 0.5 );
    vec3  chrome = ( mix( env, tint * luma( env ) * 1.3, 0.35 ) * 1.5 + tint * 0.08 ) * ( 0.4 + 0.6 * N.z );
    float shine = 0.4 + 0.8 * clamp( shineP, 0.0, 1.0 );
    chrome += famLight( fh, 0.6, 0.85 ) * pow( max( dot( R, normalize( vec3( 0.5, 0.6, 0.6 ) ) ), 0.0 ), 40.0 ) * shine;
    chrome += famLight( fh, 0.4, 0.6 ) * pow( max( dot( R, normalize( vec3( -0.6, -0.3, 0.7 ) ) ), 0.0 ), 20.0 ) * 0.5
              * shine;
    chrome *= 1.0 - 0.6 * pow( 1.0 - N.z, 3.0 ); // dark rims
    vec3 back = famCol( fh, 0.3 ) * 0.025 + imgLod( vec2( 0.5 ) + 0.3 * p, 6.0 ) * 0.04;
    vec3 col = mix( back, chrome, inside );
    col += tint * exp( -max( -edge, 0.0 ) * 40.0 ) * 0.08 * ( 1.0 - inside ); // a faint glow round the blobs
    finish( col );
}
