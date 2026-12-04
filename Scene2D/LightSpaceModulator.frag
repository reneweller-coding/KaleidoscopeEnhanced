#version 330 core
/*****************************************************************************\
 *                              LightSpaceModulator.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT SPACE MODULATOR: after Moholy-Nagy's Light-Space Modulator: perforated metal discs, glass rods and a
 *  spiral turn in front of lamps and throw light and shadow into a dark room -- grids of light dots, bars of
 *  shadow, a spiral sweep, all sliding over each other.
 *
 *  On the wall each part is a mask: the perforated disc a turning grid of round holes, the rods a set of bars whose
 *  shadows lengthen and shorten as they turn, the spiral a turning logarithmic band; the light is their product,
 *  softened by the lamps' size.  The light's colour is a shade of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the parts turn (integrated), each at its own rate
 *    audioBass/Mid/High -> the disc's, the rods' and the spiral's own lamp brighten with their band
 *
 *  Knobs: holeP (the disc's holes), rodP (how many rods), hueP.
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

uniform float holeP; ///< Hole knob: the disc's holes, 0..1.
uniform float rodP;  ///< Rod knob: how many rods, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float t = 0.04 * sceneTime + 0.2 * audioAdvance;
    // the perforated disc: a turning grid of round holes
    vec2  d = rot2( t ) * ( p - vec2( -0.25, 0.05 ) ) * ( 9.0 + 6.0 * clamp( holeP, 0.0, 1.0 ) );
    vec2  f = fract( d ) - 0.5;
    float disc = smoothstep( 0.32, 0.22, length( f ) ) * smoothstep( 1.2, 0.9, length( p - vec2( -0.25, 0.05 ) ) );
    // the rods: bars whose shadows shorten and lengthen as they turn about a vertical axis
    float rods = 1.0;
    float n = 3.0 + 4.0 * clamp( rodP, 0.0, 1.0 );
    for ( int i = 0; i < 7; ++i )
    {
        float fi = float( i );
        if ( fi >= n )
            break;
        float a = -0.7 * t + 0.9 * fi;
        float x = 0.6 * sin( a ) + 0.12 * fi - 0.3;
        float w = 0.02 + 0.03 * abs( cos( a ) );
        rods *= 1.0
                - 0.85 * smoothstep( w, w * 0.4, abs( p.x - x ) )
                      * smoothstep( 0.7, 0.5, abs( p.y + 0.1 * sin( a + fi ) ) );
    }
    // the spiral: a turning logarithmic band
    vec2  s = p - vec2( 0.3, -0.05 );
    float sp = fract( ( atan( s.y, s.x ) + 0.6 * t ) / 6.2831853 * 2.0 - 0.8 * log( max( length( s ), 1e-3 ) ) );
    float spiral = smoothstep( 0.3, 0.15, abs( sp - 0.5 ) ) * smoothstep( 1.1, 0.3, length( s ) );
    vec3  col = famLight( fh, 0.2, 0.3 ) * disc * rods * ( 0.4 + 0.8 * clamp( audioBass, 0.0, 1.0 ) )
                + famLight( fh, 0.5, 0.3 ) * rods * spiral * ( 0.35 + 0.7 * clamp( audioHigh, 0.0, 1.0 ) )
                + famCol( fh, 0.8 ) * rods * 0.12 * ( 0.5 + 0.8 * clamp( audioMid, 0.0, 1.0 ) )
                      * smoothstep( 1.4, 0.3, length( p ) );
    finish( col );
}
