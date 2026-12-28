#version 330 core
/*****************************************************************************\
 *                              LightPlanes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT PLANES: a plane broken by beams of light and shade.
 *
 *  Each of thirteen straight edges cuts right through the picture: sharp on its one side, fading on the other, it
 *  lifts or lowers the tone of all it covers, turns its colour and shoves the world behind it a little, as a pane
 *  of glass does.  Where edges cross, large facets stand, and every edge goes on through all of them.  Shade is
 *  cool, light is warm, so the tone alone paints the whole.  The edges glide and turn, each at its own rate; one
 *  that has crossed the picture has faded, and comes back as another.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the edges glide on (integrated)
 *    audioSwell    -> how far a beam reaches before it fades: small facets when quiet, long planes when loud
 *    audioBassSlow -> how far the panes shove the world behind them
 *
 *  Knobs: archP (the edges' directions: a town, a crystal, a fan), reachP (the beams' reach), glassP (the panes'
 *  shove), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float archP;  ///< Arch knob: the edges' directions: a town, a crystal, a fan.
uniform float reachP; ///< Reach knob: the beams' reach.
uniform float glassP; ///< Glass knob: the panes' shove.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the
 * picture's mean by no more than a ninth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull goes by the sine of the way between the two hues: nothing when they are the same or opposite, so it never
 * flips.  famHue() beside a mirror world works the same way about the hue knob; here the hue is the appearance's own
 * and the harmony moves it only a little, since every colour of the frame hangs on it.
 **/
float steadyHue()
{
    vec3  a = textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, b = textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb;
    float own = 6.2831853 * fract( 7.3 * archP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  The colour of a tone: cool deep shade, over a middle ground, to warm light.
 *
 * @param h  The family's hue. (in)
 * @param t  The tone, 0 dark .. 1 light. (in)
 *
 * @return
 *   The colour.
 **/
vec3 toneOf( float h, float t )
{
    vec3 night = hsv2rgb( vec3( fract( h + 0.52 ), 0.85, 0.16 ) ),
         shade = hsv2rgb( vec3( fract( h + 0.46 ), 0.75, 0.55 ) );
    vec3 warm = hsv2rgb( vec3( fract( h ), 0.78, 0.92 ) ), light = mix( vec3( 1.0, 0.95, 0.85 ), warm, 0.22 );
    vec3 c = mix( night, shade, smoothstep( 0.0, 0.36, t ) );
    c = mix( c, warm, smoothstep( 0.34, 0.66, t ) );
    return mix( c, light, smoothstep( 0.62, 1.0, t ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float px = 1.0 / resolution.y, fh = steadyHue();
    float way = 0.32 * sceneTime + 0.75 * audioAdvance;
    float reach = 0.2 + 0.25 * clamp( reachP, 0.0, 1.0 ) + 0.28 * clamp( audioSwell, 0.0, 1.0 );
    float shove = 0.05 + 0.08 * clamp( glassP, 0.0, 1.0 ) + 0.09 * clamp( audioBassSlow, 0.0, 1.0 );
    float wide = 0.55 + 0.85 * clamp( archP, 0.0, 1.0 ); // how far the three directions stand apart
    float tone = 0.0, hue = 0.0, rim = 0.0;
    vec2  off = vec2( 0.0 );
    for ( int i = 0; i < 13; ++i )
    {
        float fi = float( i );
        float c = way * ( 0.055 + 0.05 * hash11( fi + 0.7 ) ) + hash11( fi * 1.9 + 3.3 ) + 0.0769 * fi;
        float k = floor( c ), g = c - k;
        float who = hash21( vec2( k, fi ) + 0.5 ), more = hash21( vec2( fi, k ) + 31.5 );
        float dir = 0.35 + 4.3 * reachP + wide * ( float( i % 3 ) - 1.0 ) + 0.34 * ( who - 0.5 )
                    + 0.5 * ( more - 0.5 ) * g + ( i % 2 == 0 ? 0.0 : 3.1415927 );
        vec2  n = vec2( cos( dir ), sin( dir ) );
        float d = dot( p, n ) - 2.5 * ( g - 0.5 );
        float life = smoothstep( 0.0, 0.16, g ) * smoothstep( 1.0, 0.84, g );
        float fall = exp( -max( d, 0.0 ) / ( reach * ( 0.6 + 1.0 * more ) ) ) * life;
        float cover = smoothstep( -px, px, d ) * fall, pane = step( 0.0, d ) * fall;
        float sign1 = i % 3 == 1 ? -1.0 : 1.0;
        tone += sign1 * ( 0.38 + 0.34 * who ) * cover;
        hue += ( more - 0.5 ) * 0.2 * cover;
        off += pane * shove * vec2( -n.y, n.x ) * ( who > 0.5 ? 1.0 : -1.0 ) + pane * 0.6 * shove * n;
        rim += life * exp( -abs( d ) / ( 1.5 * px ) ) * ( 0.5 + 0.5 * who );
    }
    vec2  uv = 0.5 + 0.62 * p + off + 0.12 * vec2( sin( 0.017 * sceneTime ), cos( 0.013 * sceneTime ) );
    vec3  photo = min( richOf( uv, 2.8 ), vec3( 1.8 ) );
    float l = min( luma( photo ), 2.0 );
    float t = clamp( 0.42 + 0.66 * tone + 0.05 * ( l - 0.8 ), 0.0, 1.0 );
    vec3  tint = toneOf( fract( fh + hue ), t );
    vec3  col = mix( photo * ( 0.2 + 1.2 * t ), tint * ( 0.82 + 0.26 * l ), 0.9 );
    col = mix( col, toneOf( fh, min( t + 0.4, 1.0 ) ), 0.75 * clamp( rim, 0.0, 1.0 ) ); // the panes' edges catch the
                                                                                        // light
    finish( col );
}
