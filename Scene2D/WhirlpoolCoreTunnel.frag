#version 330 core
/*****************************************************************************\
 *                              WhirlpoolCoreTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WHIRLPOOL CORE TUNNEL: the view looks down the core of a whirlpool: spiral walls of water wind into the depth,
 *  streaked by the flow and crossed by bright caustics, turning with the music's drive while the light reaches
 *  deeper as it swells.
 *
 *  The wall is the tunnel's, wound into a fixed spiral; the whole funnel turns by the integrated drive, and its
 *  water streams down along the spiral.  The streaks are sines of whole multiples of the angle (no seam), the
 *  caustics a tileable water-caustic iteration over the wound wall.  The water is toned by the photo, calmed toward
 *  one colour family.  Distinct from TextureMaelstrom, which is flat.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the funnel turns and its water streams down (integrated)
 *    audioSwell   -> the light reaches deeper into the funnel
 *    audioPhase   -> the caustics drift (integrated)
 *
 *  Knobs: twistP (how tightly the spiral winds), causticP (how bright the caustics are), hueP.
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

uniform float twistP;   ///< Twist knob, 0..1.
uniform float causticP; ///< Caustic knob: how bright the caustics are, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A tileable water caustic (period 1 in both coordinates).
 *
 * @param uv  The place. (in)
 * @param t   The caustic's time. (in)
 *
 * @return
 *   The caustic's brightness.
 **/
float caustic( vec2 uv, float t )
{
    vec2  pp = mod( uv * 6.2831853, 6.2831853 ) - 250.0;
    vec2  i = pp;
    float c = 1.0;
    for ( int n = 0; n < 4; ++n )
    {
        float tn = t * ( 1.0 - 3.5 / float( n + 1 ) );
        i = pp + vec2( cos( tn - i.x ) + sin( tn + i.y ), sin( tn - i.y ) + cos( tn + i.x ) );
        c += 1.0 / length( vec2( pp.x / ( sin( i.x + tn ) / 0.005 ), pp.y / ( cos( i.y + tn ) / 0.005 ) ) );
    }
    c = 1.17 - pow( c / 4.0, 1.4 );
    return pow( abs( c ), 8.0 );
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
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.35;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       spin = 0.05 * sceneTime + 0.5 * audioAdvance;
    float       tw = 0.25 + 0.3 * clamp( twistP, 0.0, 1.0 );
    float       s = a + spin + tw * z;                        // the wound wall's angle
    float       u = z + 0.4 * sceneTime + 1.2 * audioAdvance; // the water streaming down
    float       streak = 0.5 + 0.18 * sin( 5.0 * s + 0.6 * u ) + 0.14 * sin( 8.0 * s - 0.4 * u + 1.3 )
                         + 0.1 * sin( 13.0 * s + 0.9 * u + 2.1 );
    float       cs = caustic( vec2( s / 6.2831853 * 3.0, u * 0.35 ), 0.4 * sceneTime + 0.3 * audioPhase );
    float       dpx = R0 / ( r * r * resolution.y );
    float       detail = 1.0 - smoothstep( 0.05, 0.2, dpx ); // the caustics melt far down
    vec3        water = tone( imgLod( vec2( 0.5 + 0.3 * cos( s ), 0.5 + 0.3 * sin( s ) ), 4.0 ), fh );
    float       depth = 3.0 + 5.0 * clamp( audioSwell, 0.0, 1.0 );
    vec3        col = water * ( 0.25 + 0.5 * streak ) * exp( -z / depth );
    col += famLight( fh, 0.6, 0.6 ) * min( cs, 2.0 ) * ( 0.3 + 0.6 * clamp( causticP, 0.0, 1.0 ) ) * detail
           * exp( -z / ( 1.3 * depth ) );
    col += famCol( fh, 0.5 ) * 0.15 * exp( -r * 6.0 ); // the core's glow
    finish( col );
}
