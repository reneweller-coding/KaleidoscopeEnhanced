#version 330 core
/*****************************************************************************\
 *                              RunLengthStreaks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RUN LENGTH STREAKS: run-length coding: equal colour values in a row are gathered into one stripe whose length is
 *  the run; the photo turns into horizontal strokes of different length that grow and break up with the threshold
 *  of the gathering.
 *
 *  Each pixel walks left and right while the brightness stays near its own, and takes the colour of what it passed.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell       -> the threshold of the gathering (longer runs)
 *    audioHarmAdvance -> the rows tilt (integrated)
 *
 *  Knobs: sizeP (the height of the rows), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
    vec2  fc = gl_FragCoord.xy - 0.5 * resolution;
    float px = resolution.y / 270.0;
    float tilt = 0.12 * sin( 0.2 * audioHarmAdvance ) + 0.05 * sin( 0.04 * sceneTime );
    vec2  u = rot2( tilt ) * fc;
    float h = ( 2.0 + 4.0 * clamp( sizeP, 0.0, 1.0 ) ) * px;
    float row = floor( u.y / h );
    float fy = fract( u.y / h );
    vec2  base = vec2( u.x, ( row + 0.5 ) * h );
    float thr = 0.05 + 0.2 * ( 0.5 + 0.5 * sin( 0.06 * sceneTime + 1.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
    float st = 6.0 * px;
    vec3  c0 = imgLod( ( rot2( -tilt ) * base ) / resolution.y * 0.8 + 0.5, 1.0 );
    float l0 = luma( c0 );
    vec3  sum = c0;
    float ws = 1.0;
    for ( int dir = 0; dir < 2; ++dir )
    {
        float sg = dir == 0 ? -1.0 : 1.0;
        float alive = 1.0;
        for ( int i = 1; i <= 20; ++i )
        {
            vec2 b = base + vec2( sg * st * float( i ), 0.0 );
            vec3 c = imgLod( ( rot2( -tilt ) * b ) / resolution.y * 0.8 + 0.5, 1.0 );
            alive *= 1.0 - smoothstep( 0.8 * thr, 1.2 * thr, abs( luma( c ) - l0 ) );
            sum += c * alive;
            ws += alive;
        }
    }
    vec3  col = sum / ws;
    float gapm = smoothstep( 0.0, 0.12, fy ) * ( 1.0 - smoothstep( 0.88, 1.0, fy ) );
    finish( col * ( 0.35 + 0.65 * gapm ) * 1.1 );
}
