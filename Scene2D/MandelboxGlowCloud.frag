#version 330 core
/*****************************************************************************\
 *                              MandelboxGlowCloud.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANDELBOX GLOW CLOUD: the Mandelbox not as a body but as a cloud of light -- every step of the ray adds light by
 *  how close it passes the fractal's surfaces and how deep its point was folded -- a nebula with sharp inner
 *  chambers, round which the eye drifts on a slow orbit close to the box.
 *
 *  The box fold reflects a point back into the cube of the fold limit, the ball fold inverts it in the unit sphere;
 *  then it is scaled and the start added again. One colour family from the photo, the deeper folds a paler shade.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the scale breathes: the chambers widen and narrow
 *    audioHarmAdvance -> the fold limit glides with every chord change: walls part and close
 *    audioAdvance     -> the drift (integrated)
 *
 *  Knobs: scaleP (the box's base scale), glowP (how far the glow reaches), hueP.  Distinct from Chain3DMandelbox,
 *  which is a solid.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float scaleP; ///< Scale knob.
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

/**  The Mandelbox' distance, with the fold count and an orbit trap.
 *
 * @param p      The point. (in)
 * @param scale  The scale (negative: the interior is open). (in)
 * @param limit  The box fold's limit. (in)
 * @param trap   Returns the smallest |z|^2 along the orbit. (out)
 *
 * @return
 *   The distance estimate.
 **/
float mandelbox( vec3 p, float scale, float limit, out float trap )
{
    vec3  z = p;
    float dr = 1.0;
    trap = 1e9;
    for ( int i = 0; i < 8; ++i )
    {
        z = clamp( z, -limit, limit ) * 2.0 - z;
        float r2 = dot( z, z );
        trap = min( trap, r2 );
        if ( r2 < 0.25 )
        {
            z *= 4.0;
            dr *= 4.0;
        }
        else if ( r2 < 1.0 )
        {
            z /= r2;
            dr /= r2;
        }
        z = z * scale + p;
        dr = dr * abs( scale ) + 1.0;
    }
    return length( z ) / abs( dr );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float scale = -1.55 - 0.25 * clamp( scaleP, 0.0, 1.0 ) - 0.12 * clamp( audioSwell, 0.0, 1.0 );
    float limit = 1.0 + 0.12 * sin( 0.8 * h ) + 0.05 * sin( 0.33 * h + 1.0 );
    float reach = 90.0 - 40.0 * clamp( glowP, 0.0, 1.0 );
    float orbit = 0.03 * sceneTime + 0.12 * audioAdvance;
    vec3  ro = vec3( 3.1 * cos( orbit ), 0.9 * sin( 1.3 * orbit ), 3.1 * sin( orbit ) );
    vec3  at = vec3( 1.2 * cos( orbit + 0.9 ), 0.4 * sin( 0.7 * orbit ), 1.2 * sin( orbit + 0.9 ) );
    vec3  fw = normalize( at - ro );
    vec3  rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up = cross( rt, fw );
    vec3  rd = normalize( fw * 1.0 + rt * p.x + up * p.y );
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 120; ++i )
    {
        vec3  x = ro + rd * t;
        float trap;
        float d = mandelbox( x, scale, limit, trap );
        // the cloud: inside the box the orbit trap draws chambers and veils; outside it fades with the distance
        float inside = exp( -reach * max( d, 0.0 ) );
        float veil = pow( clamp( 1.0 - sqrt( trap ) / 1.1, 0.0, 1.0 ), 3.0 );
        float shade = clamp( sqrt( trap ) * 0.8, 0.0, 1.0 );
        float fade = exp( -0.45 * t );
        col += famLight( fh, shade, 0.5 * veil ) * ( veil * 0.9 + 0.08 ) * inside * fade * 0.06;
        t += clamp( d * 0.7, 0.025, 0.2 );
        if ( t > 8.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
