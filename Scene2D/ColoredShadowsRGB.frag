#version 330 core
/*****************************************************************************\
 *                              ColoredShadowsRGB.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLORED SHADOWS RGB: three coloured lamps shine on a pale wall past floating shapes, and every shape throws
 *  three shadows -- where one lamp is blocked the wall takes the mix of the other two, where two are blocked the
 *  third's colour alone, where all three are blocked it is dark -- so coloured fringes outline everything; each
 *  lamp glows with its own band of the music.
 *
 *  The shapes -- discs, rings and bars -- float on a plane between the lamps and the wall; for every place on the
 *  wall and every lamp, the line to the lamp is followed to the shapes' plane and tested there. The lamps are two
 *  shades of the photo's colour family and a warm white instead of red, green and blue; each lamp's strength is its
 *  band, smoothed in a small field of the scene's own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass/Mid/High -> each lamp's strength (smoothed)
 *    audioAdvance       -> the shapes float and turn (integrated)
 *
 *  Knobs: spreadP (how far apart the lamps stand), countP (how many shapes), hueP.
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
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.

uniform float spreadP; ///< Spread knob, 0..1.
uniform float countP;  ///< Count knob: how many shapes, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: the three bands smoothed.
 *
 * @return
 *   The smoothed bass, middle and highs, 1.
 **/
vec4 stateStep()
{
    vec3 b = clamp( vec3( audioBass, audioMid, audioHigh ), 0.0, 1.0 );
    vec3 old = stateFrame < 0.5 ? b : texelFetch( texState, ivec2( 0, 0 ), 0 ).rgb;
    return vec4( mix( old, b, 0.05 ), 1.0 );
}

/**  Whether the shapes block a place on their plane.
 *
 * @param q    The place on the shapes' plane. (in)
 * @param n    How many shapes. (in)
 * @param run  The floating. (in)
 *
 * @return
 *   1 where a shape covers the place (soft at its edge).
 **/
float shapes( vec2 q, float n, float run )
{
    float cover = 0.0;
    for ( int k = 0; k < 8; ++k )
    {
        float i = float( k );
        if ( i >= n )
            break;
        vec2  c = vec2( 0.9 * sin( run * ( 0.3 + 0.05 * i ) + 2.1 * i ),
                        0.45 * cos( run * ( 0.25 + 0.04 * i ) + 1.3 * i ) );
        vec2  d = rot2( run * 0.4 + i ) * ( q - c );
        float kind = mod( i, 3.0 ), s = 0.09 + 0.05 * hash11( i * 3.3 );
        float sd = kind < 0.5 ? length( d ) - s : kind < 1.5 ? abs( length( d ) - s ) - 0.025
                                                             : max( abs( d.x ) - 1.6 * s, abs( d.y ) - 0.035 );
        cover = max( cover, 1.0 - smoothstep( -0.004, 0.004, sd ) );
    }
    return cover;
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
    vec3        bands = texelFetch( texState, ivec2( 0, 0 ), 0 ).rgb;
    float       run = 0.08 * sceneTime + 0.3 * audioAdvance;
    float       n = floor( 4.0 + 4.0 * clamp( countP, 0.0, 1.0 ) );
    float       spread = 0.35 + 0.35 * clamp( spreadP, 0.0, 1.0 );
    const float ZS = 0.45, ZL = 1.6; // the shapes' plane and the lamps, over the wall
    vec3        lamp_c[3];
    lamp_c[0] = famLight( fh, 0.15, 0.25 );
    lamp_c[1] = famLight( fract( fh + 0.5 ), 0.5, 0.25 );
    lamp_c[2] = vec3( 1.0, 0.93, 0.82 );
    vec3 col = vec3( 0.0 );
    vec2 wall = p * 1.6;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        vec2  L = spread * vec2( cos( 2.0943951 * fk + 1.5707963 ), sin( 2.0943951 * fk + 1.5707963 ) );
        vec2  q = mix( wall, L, ZS / ZL ); // where the line to the lamp crosses the shapes' plane
        float lit = 1.0 - shapes( q, n, run );
        float b = k == 0 ? bands.x : k == 1 ? bands.y
                                            : bands.z;
        col += lamp_c[k] * lit * ( 0.25 + 0.55 * b ) * exp( -dot( wall - L, wall - L ) * 0.15 );
    }
    finish( col );
}
