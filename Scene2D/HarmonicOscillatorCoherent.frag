#version 330 core
/*****************************************************************************\
 *                              HarmonicOscillatorCoherent.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HARMONIC OSCILLATOR COHERENT: quantum states of a harmonic oscillator in phase space, as Wigner functions --
 *  coherent states (round blobs) and squeezed states (ellipses) orbiting the origin once a period, and cat states,
 *  two blobs with a band of interference fringes between them that dips below zero.
 *
 *  A lattice of such phase spaces fills the frame, each with its own states; the positive parts show the photo, the
 *  negative fringes its negative.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the squeezing (loud: thin ellipses)
 *    audioAdvance    -> the states orbit (integrated)
 *    audioKick       -> the fringes flash (light)
 *
 *  Knobs: cellsP (phase spaces on screen), catP (the share of cat states), photoP (photo share), hueP.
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

uniform float cellsP; ///< Cells knob: phase spaces on screen, 0..1.
uniform float catP;   ///< Cat knob: the share of cat states, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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

/**  The Wigner function of a (squeezed) coherent state centred at c, squeezed by s along the angle a.
 *
 * @param x  The phase-space point. (in)
 * @param c  The state's centre. (in)
 * @param a  The squeezing axis's angle. (in)
 * @param s  The squeezing (1: round). (in)
 *
 * @return
 *   W, 0..1.
 **/
float wigner( vec2 x, vec2 c, float a, float s )
{
    vec2 d = rot2( -a ) * ( x - c );
    return exp( -( d.x * d.x * s * s + d.y * d.y / ( s * s ) ) * 2.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float cells = 1.0 + floor( clamp( cellsP, 0.0, 0.999 ) * 3.0 );
    vec2  g = p * cells;
    vec2  id = floor( g + 0.5 );
    vec2  x = ( g - id ) * 4.5; // phase space, about -2.3..2.3
    float h = hash21( id + 0.7 );
    float om = 0.4 * sceneTime + 0.05 * audioAdvance + 6.2831853 * h;
    float sq = 1.0 + 1.5 * clamp( audioSwell, 0.0, 1.0 ) * h;
    float amp = 0.9 + 0.5 * hash11( h * 13.0 );
    vec2  c1 = amp * vec2( cos( om ), -sin( om ) );
    float W;
    if ( hash11( h * 7.1 ) < clamp( catP, 0.0, 1.0 ) )
    {
        // a cat: two blobs on opposite sides and the fringes between them
        vec2  c2 = -c1;
        float blobs = 0.5 * ( wigner( x, c1, om, 1.0 ) + wigner( x, c2, om, 1.0 ) );
        vec2  dir = normalize( c1 );
        float along = dot( x, vec2( -dir.y, dir.x ) );
        float fr = exp( -dot( x, x ) * 2.0 ) * cos( 4.0 * amp * along );
        W = blobs + fr;
    }
    else
    {
        // two states in this phase space: one squeezed, one round, a quarter period apart
        W = wigner( x, c1, om + 0.8, sq ) + 0.8 * wigner( x, amp * 0.7 * vec2( sin( om ), cos( om ) ), 0.0, 1.0 );
    }
    vec2 uv = p * 0.7 + 0.5;
    vec3 photo = imgLod( uv, 0.5 );
    vec3 tone = imgPalette( 0.3 + 0.2 * W + 0.03 * audioPhase );
    vec3 pos = mix( tone * 1.2, photo * 1.4, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * clamp( W, 0.0, 1.0 );
    vec3 neg = ( vec3( 1.0 ) - photo ) * 0.6 * clamp( -W, 0.0, 1.0 ); // negative quasi-probability: the photo's
                                                                      // negative
    vec3 col = pos + neg + photo * 0.05;
    col += mix( tone, vec3( 1.0 ), 0.5 ) * clamp( -W, 0.0, 1.0 ) * 0.2 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    // the axes of each phase space, faint
    vec2 ax = abs( x );
    col += tone * 0.06 * ( exp( -ax.x * ax.x * 400.0 ) + exp( -ax.y * ax.y * 400.0 ) );
    finish( col );
}
