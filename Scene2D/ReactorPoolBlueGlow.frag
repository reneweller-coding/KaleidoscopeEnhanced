#version 330 core
/*****************************************************************************\
 *                              ReactorPoolBlueGlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REACTOR POOL BLUE GLOW: looking down into a reactor pool: the core's square fuel assemblies, each a grid of
 *  rods, glow in Cherenkov blue under deep water, the light blooming up round them, while waves cross the surface
 *  and bend the view, caustics flickering softly over the core.
 *
 *  The surface's height is a sum of travelling waves; its slope shifts where the eye looks on the bottom, its
 *  curvature lights the caustics; the core is a disc of assemblies with a few left empty, its glow spreading
 *  outward.  The blue is pulled a little toward the photo's hue.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the waves run over the surface (integrated: with the music's rhythm and drive)
 *    audioBass    -> the waves' height (softened by the swell)
 *    audioSwell   -> the glow's strength
 *
 *  Knobs: rodP (the assemblies' size), waveP (how fine the waves are), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float rodP;  ///< Rod knob: the assemblies' size, 0..1.
uniform float waveP; ///< Wave knob.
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

/**  The water's surface height and slope.
 *
 * @param p    The place. (in)
 * @param run  The waves' run. (in)
 * @param amp  The waves' height. (in)
 * @param k    The waves' fineness. (in)
 *
 * @return
 *   xy the slope, z the curvature.
 **/
vec3 surface( vec2 p, float run, float amp, float k )
{
    vec2  g = vec2( 0.0 );
    float lap = 0.0;
    for ( int i = 0; i < 4; ++i )
    {
        float fi = float( i );
        float a = 1.3 * fi + 0.4;
        vec2  dir = vec2( cos( a ), sin( a ) );
        float kk = k * ( 1.0 + 0.45 * fi );
        float ph = kk * dot( p, dir ) - run * ( 1.0 + 0.2 * fi );
        float A = amp / ( 1.0 + fi );
        g += A * kk * cos( ph ) * dir;
        lap -= A * kk * kk * sin( ph );
    }
    return vec3( g, lap );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float bh = fract( 0.58 + 0.25 * ( fract( fh - 0.58 + 0.5 ) - 0.5 ) );
    float S = 0.11 + 0.05 * clamp( rodP, 0.0, 1.0 );
    float k = 6.0 + 6.0 * clamp( waveP, 0.0, 1.0 );
    float run = 0.3 * sceneTime + 1.2 * audioAdvance;
    float amp = 0.004 + 0.01 * mix( clamp( audioSwell, 0.0, 1.0 ), clamp( audioSwell, 0.0, 1.0 ), 0.5 );
    float glow = 0.6 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    vec3  sf = surface( p, run, amp, k );
    vec2  q = p + sf.xy * 0.9; // the view bent by the surface
    // the core: square assemblies in a disc, a few left empty, each a grid of rods
    vec2  cid = floor( q / S );
    vec2  f = fract( q / S ) - 0.5;
    float hc = hash21( cid );
    float in_core = smoothstep( 0.82, 0.74, length( ( cid + 0.5 ) * S ) ) * step( 0.12, hc );
    vec2  rf = fract( ( f + 0.5 ) * 8.0 ) - 0.5;
    float rods = smoothstep( 0.32, 0.18, length( rf ) ) * smoothstep( 0.48, 0.44, max( abs( f.x ), abs( f.y ) ) );
    float gap = smoothstep( 0.5, 0.46, max( abs( f.x ), abs( f.y ) ) );
    vec3  blue = hsv2rgb( vec3( bh, 0.55, 1.0 ) );
    float r = length( q );
    float bloom = exp( -r * r / 0.35 ) * 0.6 + 0.15;
    vec3  col = blue * 0.05;
    col += blue * in_core * ( 0.3 + 0.5 * rods ) * gap * glow * 0.8;
    col += mix( blue, vec3( 0.8, 0.9, 1.0 ), 0.3 ) * bloom * glow * 0.45;
    col += mix( blue, vec3( 1.0 ), 0.5 ) * smoothstep( 0.5, 2.5, sf.z * 4.0 / max( amp * k * k, 1e-4 ) ) * 0.15
           * bloom; // the caustics
    finish( col );
}
