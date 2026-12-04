#version 330 core
/*****************************************************************************\
 *                              LagrangeTadpoleFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LAGRANGE TADPOLE FLOW: Lagrange points: particles that run on tadpole orbits round L4 and L5; the picture shows
 *  streaming bands of the photo that circle two points in loops and slowly flow away from there.
 *
 *  The photo is turned round each point by an angle that falls with the distance, the stream lines are the level
 *  lines of a stream function with two wells, and a gentle drift carries the photo off.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the width of the loops
 *    audioAdvance -> the circling runs (integrated)
 *
 *  Knobs: sizeP (the size of the wells), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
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
    float asp = resolution.x / resolution.y;
    float rw = 0.28 + 0.12 * clamp( sizeP, 0.0, 1.0 ) + 0.06 * clamp( audioSwell, 0.0, 1.0 );
    vec2  L4 = vec2( -0.45 * asp * 0.5 - 0.05, 0.18 );
    vec2  L5 = vec2( 0.45 * asp * 0.5 + 0.05, -0.18 );
    float t = 0.03 * audioAdvance + 0.05 * sceneTime;
    vec2  q = p;
    float psi = 0.0;
    float best = 1e3;
    for ( int k = 0; k < 2; ++k )
    {
        vec2  L = k == 0 ? L4 : L5;
        vec2  d = p - L;
        float r = length( d );
        float w = exp( -r * r / ( rw * rw ) );
        // The circling's pace from the loops' width without the swell (the swell widens them through w alone):
        // the music set the pace of a clock that only grows, so every change of it moved the picture by the clock times
        // the change -- a whole new picture within a frame minutes into the scene (03.12.2026).
        float om = ( k == 0 ? 1.0 : -1.0 ) * t * 6.0 / ( r / ( rw - 0.06 * clamp( audioSwell, 0.0, 1.0 ) ) + 0.4 );
        vec2  dr = rot2( om * w ) * d;
        q = mix( q, L + dr, w );
        float ell = length( d * vec2( 1.0, 1.7 ) ) / rw;
        psi += w * ell * ell;
        best = min( best, ell );
    }
    q += 0.02 * vec2( sin( 0.3 * t + p.y * 2.0 ), cos( 0.27 * t + p.x * 2.0 ) );
    vec3  c = imgLod( q * 0.85 + 0.5, 0.6 );
    float lines = 0.5 + 0.5 * sin( 6.2831853 * ( psi * 3.0 - 0.3 * t ) );
    vec3  col = c * ( 0.85 + 0.25 * smoothstep( 0.4, 0.9, lines ) * smoothstep( 1.6, 0.4, best ) );
    col += vec3( 0.9, 0.85, 0.7 ) * smoothstep( 0.9, 1.0, lines ) * smoothstep( 1.3, 0.3, best ) * 0.15;
    vec3 bg = imgLod( p * 0.85 + 0.5, 2.5 );
    finish( mix( bg * 0.8, col, 1.0 ) * 1.1 );
}
