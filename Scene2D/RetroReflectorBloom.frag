#version 330 core
/*****************************************************************************\
 *                              RetroReflectorBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RETRO REFLECTOR BLOOM: a surface paved with corner-cube reflectors, like a road sign seen up close -- each
 *  hexagon three little mirror facets meeting at a corner, which send light back where it came from -- so the
 *  lights near the eye bloom out of the facets as glowing patterns that wander as the view swings.
 *
 *  Every facet has its own normal; a light returns to the eye when its direction, folded through the three facets,
 *  points back at it, so the brightness is a narrow lobe round the light's mirror image in each facet.  The lights'
 *  colours come from one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the view swings slowly over the surface (integrated): the patterns wander
 *    audioOnset   -> a new light flares beside the eye and fades
 *    audioSwell   -> the lobes widen
 *
 *  Knobs: cellP (the reflectors' size), lobeP (how sharp the lobes), hueP.  Distinct from the glitter of the list
 *  of
 *  30.09.: here the facet pattern itself.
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

uniform float cellP; ///< Cell size knob, 0..1.
uniform float lobeP; ///< Lobe knob: how sharp the lobes, 0..1.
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.045 + 0.04 * clamp( cellP, 0.0, 1.0 );
    float sharp = ( 180.0 + 400.0 * clamp( lobeP, 0.0, 1.0 ) ) / ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float swing = 0.04 * sceneTime + 0.2 * audioAdvance;
    // the surface tilted a little against the eye, seen in perspective
    vec2 q = p * vec2( 1.0, 1.0 + 0.25 * p.y );
    vec2 v = vec2( 0.25 * sin( swing ), 0.2 * cos( 0.7 * swing ) ); // the view's tilt over the surface
    q += v * 0.5;
    // the hexagonal cell and the facet: three rhombi round the cell's centre
    vec2  r = vec2( 1.0, 1.7320508 );
    vec2  h = r * 0.5;
    vec2  a = mod( q / S, r ) - h, b = mod( q / S - h, r ) - h;
    vec2  g = dot( a, a ) < dot( b, b ) ? a : b;    // the point in its hexagon
    vec2  cid = floor( ( q / S - g ) * 2.0 + 0.5 ); // whole numbers: a hash of the difference saw its rounding
    float ang = atan( g.y, g.x ) + 3.14159265;
    float facet = floor( ang / 2.0943951 ); // 0, 1, 2
    // each facet's normal leans toward its own third; the eye's view direction leans with the swing
    float fa = facet * 2.0943951 + 1.0471976;
    float hn = fract( sin( dot( cid, vec2( 41.3, 17.7 ) ) ) * 43758.5453 );
    vec3  n = normalize(
        vec3( 0.6 * cos( fa ) + 0.35 * ( hn - 0.5 ), 0.6 * sin( fa ) + 0.35 * ( fract( hn * 7.1 ) - 0.5 ), 1.0 ) );
    vec3 view = normalize( vec3( -p * 0.6 - v, 1.0 ) );
    vec3 col = famCol( fh, 0.5 ) * 0.03 * ( 0.6 + 0.4 * facet );
    // which of a cube's three facets lights up depends on the direction the light leaves by: as the view swings, the
    // bright facet steps round the corner, and every cell a little differently (its own manufacturing tilt)
    float az = atan( view.y, view.x ) + 6.2831853 * ( hn - 0.5 ) * 0.35;
    float facet_lit = pow( 0.5 + 0.5 * cos( fa - az - 1.5 * length( view.xy ) * 3.0 ), 6.0 );
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        // the lights: three steady ones round the eye, one that flares on onsets
        vec3 L = normalize(
            vec3( 0.15 * cos( 2.0944 * fi + 0.3 * swing ), 0.15 * sin( 2.0944 * fi + 0.3 * swing ), 1.0 ) );
        float amp = i < 3 ? 1.0 : 2.5 * clamp( audioOnset, 0.0, 1.0 );
        // a corner cube sends the light back where it came from: a lobe round the light's own direction
        float retro = exp( -sharp * 0.08 * ( 1.0 - max( dot( L, view ), 0.0 ) ) );
        float hc = fract( sin( dot( cid, vec2( 12.9898, 78.233 ) ) + fi ) * 43758.5453 );
        col += famLight( fh, 0.2 * fi + 0.1 * hc, 0.5 * facet_lit ) * retro
               * ( 0.15 + 1.4 * facet_lit * ( 0.6 + 0.8 * hc ) ) * amp;
    }
    // the facets' ridges: fine dark lines between the three mirrors and round the hexagon
    float ridge = abs( fract( ang / 2.0943951 + 0.5 ) - 0.5 ) * length( g );
    float rim = 0.5 - max( abs( g.x ) * 0.8660254 + abs( g.y ) * 0.5, abs( g.y ) );
    col *= smoothstep( 0.0, 0.05, ridge ) * smoothstep( 0.0, 0.04, rim );
    finish( famExpose( col, 1.60, 1.00, 0.03, fh ) );
}
