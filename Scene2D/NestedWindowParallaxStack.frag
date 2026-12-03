#version 330 core
/*****************************************************************************\
 *                              NestedWindowParallaxStack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NESTED WINDOW PARALLAX STACK: windows in windows: the photo appears in a window in which the photo appears in a
 *  window; every stage has a slight offset, and the stages move against each other.
 *
 *  Eight windows, each a little smaller than the one before, show the photo in their own frame; the deepest window
 *  that contains the point is seen, the frames are drawn as thin lines and the centres swing slowly against each
 *  other.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of stages (smoothed)
 *    audioAdvance -> the stages swing against each other (integrated)
 *
 *  Knobs: sizeP (the ratio of the windows), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.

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
    float sc = 0.62 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    float n = 4.0 + 4.0 * clamp( audioSpread, 0.0, 1.0 );
    float t = 0.03 * audioAdvance + 0.04 * sceneTime;
    vec2  q = p;
    vec3  col = imgLod( p * 0.85 + 0.5, 0.6 );
    float edge_acc = 0.0;
    vec2  off = vec2( 0.0 );
    float s = 1.0;
    for ( int i = 1; i < 9; ++i )
    {
        float fi = float( i );
        // The innermost window fades in: as `if (fi > n) break` it stood there whole from one frame to the next
        // whenever the sound's spread crossed a quarter (02.12.2026).
        float w = clamp( n - fi + 1.0, 0.0, 1.0 );
        if ( w <= 0.0 )
            break;
        s *= sc;
        off += 0.06 * s * vec2( sin( t * ( 1.0 + 0.2 * fi ) + 1.7 * fi ), cos( t * ( 0.8 + 0.2 * fi ) + 2.3 * fi ) );
        vec2 d = ( p - off ) / ( s * vec2( asp, 1.0 ) * 0.5 );
        if ( abs( d.x ) < 1.0 && abs( d.y ) < 1.0 )
        {
            vec2  uv = ( p - off ) / s;
            vec3  c = imgLod( uv * 0.85 + 0.5 + 0.02 * vec2( cos( fi ), sin( fi ) ), 0.6 );
            float tint = 0.9 + 0.2 * sin( fi );
            col = mix( col, c * tint * 1.05, w );
            float e = max( abs( d.x ), abs( d.y ) );
            edge_acc = max( edge_acc, w * ( 1.0 - smoothstep( 0.0, 0.02, abs( e - 1.0 ) ) ) );
        }
    }
    col = mix( col, vec3( 0.05, 0.05, 0.07 ), edge_acc * 0.8 );
    finish( col );
}
