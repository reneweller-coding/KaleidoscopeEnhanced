#version 330 core
/*****************************************************************************\
 *                              SierpinskiDustSpace.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SIERPINSKI DUST SPACE: a Sierpinski tetrahedron of glowing dust -- every finest sub-tetrahedron a point of light
 *  -- and the eye sinks toward one of its corners without end: halving the distance shows the whole again, because
 *  the corner's piece is the whole at half the size, so the zoom wraps after every factor two while the next
 *  level's dust fades in.
 *
 *  The folds are the tetrahedron's three mirror planes, the scaling is about the corner. One colour family from the
 *  photo, a shade for each level of the dust.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the sinking (integrated): a level deeper every few seconds of drive
 *    audioOnset   -> one level of the dust flares up
 *    audioSwell   -> the dust's glow widens
 *
 *  Knobs: dotP (the dust's size), turnP (how the view turns about the corner), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float dotP;  ///< Dot knob: the dust's size, 0..1.
uniform float turnP; ///< Turn knob: how the view turns about the corner, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The Sierpinski tetrahedron (corners (1,1,1), (1,-1,-1), (-1,1,-1), (-1,-1,1)) folded n times.
 *
 * @param z  The point; returns it folded and scaled n times. (inout) (in,out)
 * @param n  How many levels. (in)
 *
 * @return
 *   The scale gathered (2^n).
 **/
float sierpFold( inout vec3 z, int n )
{
    float s = 1.0;
    for ( int i = 0; i < 12; ++i )
    {
        if ( i >= n )
            break;
        if ( z.x + z.y < 0.0 )
            z.xy = -z.yx;
        if ( z.x + z.z < 0.0 )
            z.xz = -z.zx;
        if ( z.y + z.z < 0.0 )
            z.zy = -z.yz;
        z = z * 2.0 - vec3( 1.0 );
        s *= 2.0;
    }
    return s;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2       p = screenP();
    float      fh = famHue();
    const vec3 V = vec3( 1.0, 1.0, 1.0 ); // the corner the eye sinks toward
    float      sink = 0.08 * sceneTime + 0.35 * audioAdvance;
    float      u = fract( sink );
    float      lvl = floor( sink );
    float      zs = exp2( -u ); // the frame's scale about V
    float      dot_r = 0.22 + 0.18 * clamp( dotP, 0.0, 1.0 );
    float      width = 1.0 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    float      flare = clamp( audioOnset, 0.0, 1.0 );
    // the eye: inside the corner's region, looking toward the tetrahedron's centre, turning slowly
    float turn = ( 0.04 + 0.1 * clamp( turnP, 0.0, 1.0 ) ) * sceneTime;
    vec3  axis = normalize( -V );
    vec3  side = normalize( cross( axis, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up0 = cross( side, axis );
    vec3  rt = cos( turn ) * side + sin( turn ) * up0, up = -sin( turn ) * side + cos( turn ) * up0;
    vec3  ro = V + axis * 0.55;
    vec3  fw = normalize( axis + 0.25 * rt * sin( 0.05 * sceneTime ) + 0.2 * up * cos( 0.04 * sceneTime ) );
    vec3  rd = normalize( fw * 1.0 + rt * p.x + up * p.y );
    vec3  col = vec3( 0.0 );
    float t = 0.01;
    for ( int i = 0; i < 90; ++i )
    {
        vec3 xf = ro + rd * t;
        vec3 xw = V + ( xf - V ) * zs; // the world point (zoomed about the corner)
        // two levels of dust: level 7 and the next, which fades in as the zoom passes a factor two
        vec3  z7 = xw;
        float s7 = sierpFold( z7, 7 );
        vec3  z8 = z7;
        if ( z8.x + z8.y < 0.0 )
            z8.xy = -z8.yx;
        if ( z8.x + z8.z < 0.0 )
            z8.xz = -z8.zx;
        if ( z8.y + z8.z < 0.0 )
            z8.zy = -z8.yz;
        z8 = z8 * 2.0 - vec3( 1.0 );
        float d7 = ( length( z7 ) - dot_r ) / s7 / zs;
        float d8 = ( length( z8 ) - dot_r ) / ( 2.0 * s7 ) / zs;
        float w = 0.004 * width;
        // (at the end of the round the finer level is as wide as the coarse one of the next, and a level without light
        // does not slow the ray: the dust changed its light and its grain at every factor two)
        float g7 = exp( -pow( max( d7, 0.0 ) / w, 2.0 ) ) * ( 1.0 - u );
        float g8 = exp( -pow( max( d8, 0.0 ) / ( mix( 0.7, 1.0, u ) * w ), 2.0 ) ) * u;
        float fl7 = 1.0 + 2.5 * flare * step( 0.5, fract( 0.5 * ( lvl + 7.0 ) ) );
        float fl8 = 1.0 + 2.5 * flare * step( 0.5, fract( 0.5 * ( lvl + 8.0 ) ) );
        float fade = exp( -0.9 * t ) * smoothstep( 0.0, 0.05, t );
        col += ( famLight( fh, fract( 0.13 * ( lvl + 7.0 ) ), 0.3 * g7 ) * g7 * fl7
                 + famLight( fh, fract( 0.13 * ( lvl + 8.0 ) ), 0.3 * g8 ) * g8 * fl8 )
               * fade * 0.12;
        t += clamp( 0.7 * min( d7 + 0.3 * smoothstep( 0.7, 1.0, u ), d8 + 0.3 * smoothstep( 0.3, 0.0, u ) ), 0.0015,
                    0.05 );
        if ( t > 2.5 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( famExpose( col, 1.90, 0.90, 0.00, fh ) );
}
