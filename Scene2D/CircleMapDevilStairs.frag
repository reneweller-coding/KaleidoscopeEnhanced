#version 330 core
/*****************************************************************************\
 *                              CircleMapDevilStairs.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CIRCLE MAP DEVIL STAIRS: the devil's staircase of the circle map -- the winding number as a function of the
 *  driving frequency is constant on every rational step and rises only on a Cantor set: a staircase with infinitely
 *  many steps, the big ones at 1/2, 1/3, 2/3, ever smaller ones between.
 *
 *  Six staircases are stacked across the frame, each at its own coupling, mirrored about the middle, and they
 *  scroll sideways; the ground under each staircase shows the photo, the step edges are lit like terraces.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the coupling: near K = 1 the stairs are complete (loud), at small K they melt into a slope
 *    audioAdvance    -> the stairs scroll (integrated)
 *    audioKick       -> the step edges flash (light)
 *
 *  Knobs: rowsP (how many staircases), windowP (how much of the frequency range each shows), photoP (photo share),
 *  hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float rowsP;   ///< Rows knob: how many staircases, 0..1.
uniform float windowP; ///< Window knob: how much of the frequency range each shows, 0..1.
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
    float rows = 1.0 + floor( 2.0 * clamp( rowsP, 0.0, 0.999 ) );
    float yy = abs( p.y ) * 2.0 * rows; // mirrored about the middle
    float ri = floor( yy ), ry = fract( yy );
    float K = clamp( ( 0.55 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 0.7 + 0.3 * ( ri + 1.0 ) / rows ), 0.0, 1.0 );
    float win = 0.2 + 0.8 * clamp( windowP, 0.0, 1.0 );
    float om = fract( 0.003 * sceneTime + 0.001 * audioAdvance + 0.17 * ri ) + ( p.x / 1.7777778 + 0.5 ) * win;
    float th = 0.0, tot = 0.0;
    for ( int i = 0; i < 120; ++i )
    {
        float d = om - K / 6.2831853 * sin( 6.2831853 * th );
        th += d;
        tot += d;
    }
    float W = tot / 120.0;              // the winding number, the staircase's height
    float h = fract( W - floor( om ) ); // the stairs repeat with every whole turn
    // the staircase drawn in its row: the ground below the stair line, the sky above
    float line = 0.1 + 0.8 * h;
    float below = smoothstep( line + 0.004, line - 0.004, ry );
    vec2  uv = vec2( p.x * 0.7 + 0.5, ( ri + ry ) / rows * 0.5 + 0.25 );
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( W * 2.0 + 0.1 * ri + 0.03 * audioPhase );
    vec3  ground = mix( tone * 1.1, photo, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.6 + 0.6 * h );
    vec3  sky = imgLod( uv + vec2( 0.0, 0.3 ), 1.5 ) * 0.35 + tone * 0.08;
    vec3  col = mix( sky, ground, below );
    // the step edges (where W jumps) and the stair line lit like terraces
    float edge = abs( dFdx( W ) ) * 60.0;
    col += mix( tone, vec3( 1.0 ), 0.5 )
           * ( exp( -pow( ( ry - line ) * 150.0, 2.0 ) ) * 0.8 + min( edge, 1.0 ) * 0.6 * below )
           * ( 0.5 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
