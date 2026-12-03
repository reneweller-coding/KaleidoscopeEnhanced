#version 330 core
/*****************************************************************************\
 *                              DoublePendulumFlipFractal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DOUBLE PENDULUM FLIP FRACTAL: every pixel is a double pendulum released from its own pair of angles; its colour
 *  is how long it takes until one arm first swings over the top.
 *
 *  Calm regions that never flip, and between them a fractal tangle of boundaries where a hair's difference decides.
 *  The initial velocities drift, so the whole tangle writhes; each flip time reads its own cut of the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the energy: the starting velocities (the fractal swells and folds)
 *    audioRoughness  -> the damping (rough music: fewer flips, smoother fields)
 *    audioAdvance    -> the window drifts across the angle plane (integrated)
 *    audioKick       -> the boundaries flash (light)
 *
 *  Knobs: zoomP (how much of the angle plane), stepsP (how long the pendulums swing), photoP (photo share), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float stepsP; ///< Steps knob: how long the pendulums swing, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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

/**  The double pendulum's angular accelerations (equal masses and arms, g = 9.81).
 *
 * @param th  The two angles. (in)
 * @param w   The two angular velocities. (in)
 *
 * @return
 *   The two angular accelerations.
 **/
vec2 accel( vec2 th, vec2 w )
{
    float d = th.x - th.y, sd = sin( d ), cd = cos( d );
    float den = 3.0 - cos( 2.0 * d );
    float g = 9.81;
    float a1 = ( -3.0 * g * sin( th.x ) - g * sin( th.x - 2.0 * th.y ) - 2.0 * sd * ( w.y * w.y + w.x * w.x * cd ) )
               / den;
    float a2 = 2.0 * sd * ( 2.0 * w.x * w.x + 2.0 * g * cos( th.x ) + w.y * w.y * cd ) / den;
    return vec2( a1, a2 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    // the whole square of starting angles
    float zoom = 0.75 + 0.5 * clamp( zoomP, 0.0, 1.0 );
    vec2  drift = 0.3 * vec2( sin( 0.013 * sceneTime + 0.002 * audioAdvance ), cos( 0.011 * sceneTime ) );
    vec2  th = p / vec2( 0.8888889, 0.5 ) * 3.14159265 * zoom + drift; // the square stretched over the frame
    float e = 0.3 + 1.6 * clamp( audioSwell, 0.0, 1.0 );
    vec2  w = e * vec2( sin( 0.05 * sceneTime ), cos( 0.04 * sceneTime ) );
    float damp = 0.02 + 0.25 * clamp( audioRoughness, 0.0, 1.0 );
    int   n = 150 + int( 100.0 * clamp( stepsP, 0.0, 1.0 ) );
    float dt = 0.06, T = -1.0;
    // semi-implicit Euler: cheap and stable enough for the flip time
    for ( int i = 0; i < 250; ++i )
    {
        if ( i >= n )
            break;
        w += dt * accel( th, w ) - dt * damp * w;
        th += dt * w;
        if ( abs( th.x ) > 3.14159265 || abs( th.y ) > 3.14159265 )
        {
            T = float( i ) / float( n );
            break;
        }
    }
    vec3 col;
    if ( T < 0.0 )
    {
        // never flipped: coloured by where the arms ended up (their own chaos, softer)
        vec2 fa = vec2( sin( th.x ), sin( th.y ) );
        vec3 rest = imgLod( p * 0.6 + 0.5 + 0.25 * fa, 0.8 );
        vec3 tn = imgPalette( 0.5 + 0.25 * fa.x + 0.25 * fa.y + 0.03 * audioPhase );
        tn /= max( max( tn.r, tn.g ), max( tn.b, 0.05 ) );
        col = mix( rest, tn * 0.7, 0.3 ) * ( 0.45 + 0.55 * ( 0.5 + 0.5 * fa.y ) );
    }
    else
    {
        float k = sqrt( T );
        vec2  uv = p * 0.6 + 0.5 + vec2( 0.37, 0.53 ) * floor( k * 6.0 ) + 0.1 * vec2( cos( k * 9.0 ), sin( k * 9.0 ) );
        vec3  photo = imgLod( uv, 0.6 );
        vec3  tone = imgPalette( k + 0.03 * audioPhase );
        col = mix( tone * ( 1.2 - 0.6 * k ), photo, 0.3 + 0.6 * clamp( photoP, 0.0, 1.0 ) ) * ( 1.3 - 0.8 * k );
    }
    // the boundaries: where the flip time changes fastest
    float gx = abs( dFdx( T ) ) + abs( dFdy( T ) );
    col += imgPalette( 0.6 + 0.03 * audioPhase ) * smoothstep( 0.05, 0.3, gx ) * 0.3
           * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
