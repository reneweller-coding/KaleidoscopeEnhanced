#version 330 core
/*****************************************************************************\
 *                              CubeRingTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CUBE RING TUNNEL: a flight through rings of tumbling cubes with glowing edges: every ring a circle of cubes
 *  round the flight path, every cube turning about its own tilted axis, each a little later than its neighbour and
 *  each ring later than the one before, so the turning runs round the rings and along the tunnel with the music's
 *  phase.
 *
 *  A place on the screen tries the nearest cubes of the nearest rings: each cube's eight corners are turned and
 *  projected, and its twelve edges glow by their distance on the screen.  The edges are shades of one colour family
 *  from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase   -> the cubes turn, one after another round the rings and along the tunnel (integrated)
 *    audioAdvance -> the flight through the rings (integrated)
 *    audioSwell   -> the edges' glow
 *
 *  Knobs: countP (cubes per ring), sizeP (the cubes' size), hueP.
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

uniform float countP; ///< Count knob: cubes per ring, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Turns a point about an axis.
 *
 * @param v   The point. (in)
 * @param ax  The axis (unit length). (in)
 * @param an  The angle. (in)
 *
 * @return
 *   The turned point.
 **/
vec3 turnAbout( vec3 v, vec3 ax, float an )
{
    float c = cos( an ), s = sin( an );
    return v * c + cross( ax, v ) * s + ax * dot( ax, v ) * ( 1.0 - c );
}

/**  The distance on the screen to a projected segment.
 *
 * @param p  The place. (in)
 * @param a  The segment's start. (in)
 * @param b  The segment's end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec2 p, vec2 a, vec2 b )
{
    vec2 ab = b - a, ap = p - a;
    return length( ap - ab * clamp( dot( ap, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 ) );
}

/**  A cube's glowing edges.
 *
 * @param p   The place on the screen. (in)
 * @param c   The cube's centre (view space). (in)
 * @param h   Its half size. (in)
 * @param ax  Its axis. (in)
 * @param an  Its turn. (in)
 *
 * @return
 *   The nearest edge's distance on the screen, scaled by depth.
 **/
float cubeEdges( vec2 p, vec3 c, float h, vec3 ax, float an )
{
    vec2 v[8];
    for ( int i = 0; i < 8; ++i )
    {
        vec3 o = vec3( i % 2 == 0 ? -h : h, ( i / 2 ) % 2 == 0 ? -h : h, i / 4 == 0 ? -h : h );
        vec3 q = c + turnAbout( o, ax, an );
        v[i] = q.xy / max( q.z, 0.05 );
    }
    float d = 9.0;
    d = min( d, segD( p, v[0], v[1] ) );
    d = min( d, segD( p, v[2], v[3] ) );
    d = min( d, segD( p, v[4], v[5] ) );
    d = min( d, segD( p, v[6], v[7] ) );
    d = min( d, segD( p, v[0], v[2] ) );
    d = min( d, segD( p, v[1], v[3] ) );
    d = min( d, segD( p, v[4], v[6] ) );
    d = min( d, segD( p, v[5], v[7] ) );
    d = min( d, segD( p, v[0], v[4] ) );
    d = min( d, segD( p, v[1], v[5] ) );
    d = min( d, segD( p, v[2], v[6] ) );
    d = min( d, segD( p, v[3], v[7] ) );
    return d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float RR = 0.62, D = 0.9;
    float       fly = 0.3 * sceneTime + 1.0 * audioAdvance;
    float       N = floor( 8.0 + 6.0 * clamp( countP, 0.0, 1.0 ) );
    float       h = ( 0.06 + 0.04 * clamp( sizeP, 0.0, 1.0 ) ) * ( 12.0 / N );
    float       ph = 0.1 * sceneTime + 0.8 * audioPhase;
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        col = famCol( fh, 0.4 ) * 0.02;
    float       k0 = floor( fly / D ) + 1.0;
    float       a = atan( p.y, p.x );
    for ( int j = 0; j < 9; ++j )
    {
        float k = k0 + float( j );
        float dz = k * D - fly;
        if ( dz < 0.15 )
            continue;
        float ib = floor( a / 6.2831853 * N + 0.5 );
        float fade = exp( -0.12 * dz ) * smoothstep( 0.15, 0.6, dz );
        for ( int di = -1; di <= 1; ++di )
        {
            float i = ib + float( di );
            float ang = i * 6.2831853 / N;
            vec3  c = vec3( RR * cos( ang ), RR * sin( ang ), dz );
            vec3  ax = normalize( vec3( cos( ang + 1.0 ), sin( ang + 1.0 ), 0.8 ) );
            float an = ph + 0.4 * mod( i, N ) + 0.6 * k;
            float d = cubeEdges( p, c, h, ax, an );
            float w = 0.003 / dz + 1.0 / resolution.y;
            col += famLight( fh, 0.3 + 0.4 * fract( mod( i, N ) / N + k * 0.17 ), 0.5 )
                   * ( exp( -pow( d / w, 2.0 ) ) + 0.2 * exp( -d / ( 4.0 * w ) ) ) * fade * glow;
        }
    }
    col += famLight( fh, 0.5, 0.6 ) * exp( -length( p ) * 8.0 ) * 0.25;
    finish( famExpose( col, 1.45, 1.00, 0.00, fh ) );
}
