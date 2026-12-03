#version 330 core
/*****************************************************************************\
 *                              HairCellBundleBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HAIR CELL BUNDLE BLOOM: the field of hair cells: thousands of stereocilia in three rows that tilt with the sound
 *  pressure, a carpet of hair tufts over the photo that sway with the wave.
 *
 *  Each tuft is three hairs in a row of rising height; the tilt runs as a wave over the whole carpet.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the tilt of the hairs
 *    audioAdvance -> the wave runs over the carpet (integrated)
 *
 *  Knobs: sizeP (the size of the tufts), hueP.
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

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float S = ( 12.0 + 12.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    vec2  g = fc / S;
    vec2  ci = floor( g );
    vec3  floorc = imgLod( ( fc - 0.5 * resolution ) / resolution.y * 0.85 + 0.5, 0.8 ) * 0.45;
    vec3  col = floorc;
    float tilt = 0.3 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    float acc = 0.0;
    vec3  hc = vec3( 0.0 );
    for ( int dy = -1; dy <= 2; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = ci + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  base = ( cj + 0.2 + 0.6 * h ) * S;
            float wv = sin( 0.012 * base.x / px * 6.0 + 0.9 * sin( 0.01 * base.y / px ) - 0.05 * audioAdvance
                            - 0.1 * sceneTime );
            for ( int r = 0; r < 3; ++r )
            {
                float fr = float( r );
                vec2  b = base + vec2( 0.0, ( fr - 1.0 ) * S * 0.18 );
                float len = S * ( 0.55 + 0.25 * fr );
                vec2  tip = b + vec2( wv * tilt * len * 0.7, len * ( 1.0 - 0.2 * abs( wv ) * tilt ) );
                float d = sdSeg( fc, b, tip ) / px;
                float w = 1.0 - smoothstep( 0.5, 1.4, d );
                vec3  c = imgLod( ( tip - 0.5 * resolution ) / resolution.y * 0.85 + 0.5, 1.0 );
                float t = clamp( dot( fc - b, tip - b ) / max( dot( tip - b, tip - b ), 1e-3 ), 0.0, 1.0 );
                hc += c * w * ( 0.5 + 1.1 * t );
                acc += w;
            }
        }
    col = mix( col, hc / max( acc, 1.0 ) * 1.2, clamp( acc, 0.0, 1.0 ) );
    finish( col );
}
