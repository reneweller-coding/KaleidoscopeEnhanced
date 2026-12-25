#version 330 core
/*****************************************************************************\
 *                              YoshimuraBuckling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  YOSHIMURA BUCKLING: the Yoshimura pattern -- a thin cylinder crushed along its axis buckles into a lattice of
 *  diamond facets, each folded inward along its diagonal.
 *
 *  Seen from inside the cylinder as an endless tunnel: the diamonds stream past toward the vanishing point, each
 *  facet lit at its own angle, the photo printed on the shell. The crush comes and goes, the facets fold deeper and
 *  flatten.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the crush: the facets fold deeper in loud passages (slow, no jolt)
 *    audioAdvance    -> the flight down the tunnel (integrated)
 *    audioPhase      -> the tunnel turns (integrated)
 *    audioKick       -> the folds flash (light)
 *
 *  Knobs: aroundP (diamonds round the tunnel), depthP (the base fold depth), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float aroundP; ///< Around knob: diamonds round the tunnel, 0..1.
uniform float depthP;  ///< Depth knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = max( length( p ), 1e-3 ), a = atan( p.y, p.x ) + 0.03 * audioPhase + 0.01 * sceneTime;
    float z = 0.35 / r + 0.3 * sceneTime + 0.05 * audioAdvance; // depth along the tunnel
    float n = 8.0 + floor( 10.0 * clamp( aroundP, 0.0, 1.0 ) );
    vec2  q = vec2( a / 6.2831853 * n, z * n / 6.2831853 * 2.0 );
    // the diamond lattice: rotate the (around, along) grid by 45 degrees
    vec2 d = vec2( q.x + q.y, q.x - q.y );
    vec2 f = fract( d ) - 0.5;
    // each diamond folds along its diagonal: the facet's normal tilts one way on either side
    float depth = ( 0.3 + 0.5 * clamp( depthP, 0.0, 1.0 ) ) * ( 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float side = sign( f.x );
    vec3  nrm = normalize( vec3( side * depth, -0.5 * depth * sign( f.y ), 1.0 ) );
    vec3  l = normalize( vec3( 0.3, 0.6, 1.0 ) );
    float shade = 0.35 + 0.65 * max( dot( nrm, l ), 0.0 );
    // there and back round the tunnel and along it, the facets' own shift included: no seam
    vec2 uv = vec2( a / 6.2831853 + 0.5 + 0.015 * f.x, 0.05 * z + 0.015 * f.y );
    vec3 photo = imgLod( abs( fract( uv ) * 2.0 - 1.0 ) * vec2( 1.0, 0.9 ), 0.5 );
    // once round both counts grow by n: the two steps add up to a whole number of colours over n diamonds
    float step_y = floor( 0.2 * n + 0.5 ) / n - 0.13;
    vec3  tone = imgPalette( fract( floor( d.x ) * 0.13 + floor( d.y ) * step_y ) + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.1, photo * 1.2, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * shade;
    float fold = 1.0 - smoothstep( 0.0, 0.04, min( abs( f.x ), 0.5 - max( abs( f.x ), abs( f.y ) ) ) );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * fold * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    col *= smoothstep( 0.0, 0.08, r ); // the vanishing point fades to dark
    finish( col );
}
