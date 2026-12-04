#version 330 core
/*****************************************************************************\
 *                              TwistedDiskStack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TWISTED DISK STACK: concentric rings, each turned against the next, with a soft twist between: the photo becomes
 *  a spiral staircase, every step a ring a little further round than the one inside it, the transition from step to
 *  step a smooth ramp.
 *
 *  The twist per step grows with the swell, the whole stair turns with the drive of the music.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the stack's light (slow)
 *    audioAdvance    -> the stair turns (integrated)
 *
 *  Knobs: ringP (the number of rings), hueP.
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

uniform float ringP; ///< Ring knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p );
    float N = 4.0 + 8.0 * clamp( ringP, 0.0, 1.0 );
    float s = r * N;
    float k = floor( s );
    float f = fract( s );
    float stairs = k + smoothstep( 0.55, 1.0, f );
    // (the swell turns the stack by 0.15 a disk, not 0.4: multiplied by the stair's height the top disks swung
    // round by whole turns as the swell rose -- the catalogue bench, 03.12.2026)
    // (and since 04.12.2026 not at all: the photo's fine grain on two dozen disks turned by the swell -- even by
    // 0.04 a disk and the rest as one -- set the still stack moving within a frame where the swell began to fall at
    // a stop of the music; two and then three jumps on the catalogue bench with the event piece.  The swell
    // lights the stack.)
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float delta = 0.22;
    float ang = delta * stairs + 0.03 * audioAdvance + 0.01 * sceneTime;
    vec3  c = imgLod( rot2( ang ) * p * 0.8 + 0.5, 0.7 );
    float lit = ( 0.8 + 0.2 * smoothstep( 0.0, 1.0, f ) ) * ( 0.9 + 0.2 * sw );
    finish( c * lit * 1.08 );
}
