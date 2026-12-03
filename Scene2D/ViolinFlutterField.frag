#version 330 core
/*****************************************************************************\
 *                              ViolinFlutterField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VIOLIN FLUTTER FIELD: a field of violin plots: strips of the distribution of brightness in the photo, mirrored,
 *  as slender violins that bend wavily with the shift of the window.
 *
 *  Each violin belongs to a column of the photo and shows how its brightness values are spread (sixteen samples,
 *  smoothed into a density); the violins take the mean colour of their column.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the window of the photo shifts (integrated), and the violins' bending runs on
 *    audioSwell   -> the width of the violins
 *
 *  Knobs: sizeP (the number of violins), hueP.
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
    vec2  q = gl_FragCoord.xy / resolution;
    float asp = resolution.x / resolution.y;
    float n = 7.0 + 7.0 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.04 * audioAdvance + 0.03 * sceneTime;
    float bend = 0.18 * sin( 6.0 * q.y + 3.0 * t ) / n;
    float cx = ( q.x + bend ) * n;
    float c = floor( cx );
    float fx = fract( cx ) - 0.5;
    float xc = ( c + 0.5 ) / n;
    float val = q.y;
    float dens = 0.0;
    vec3  mean = vec3( 0.0 );
    for ( int k = 0; k < 16; ++k )
    {
        float yk = ( float( k ) + 0.5 ) / 16.0;
        vec3  col = imgLod(
            vec2( xc * 0.85 + 0.075 + 0.05 * sin( t + c ), yk * 0.85 + 0.075 + 0.04 * sin( 0.7 * t + 0.5 * c ) ), 2.3 );
        float v = luma( col );
        float d = ( val - v ) / 0.09;
        dens += exp( -d * d );
        mean += col;
    }
    mean /= 16.0;
    dens /= 4.0;
    float hw = ( 0.12 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) * dens;
    float inside = 1.0 - smoothstep( hw - 0.02, hw, abs( fx ) );
    vec3  bg = imgLod( vec2( q.x, q.y ) * 0.85 + 0.075, 2.5 ) * 0.12;
    vec3  body = mix( vec3( luma( mean ) ), mean, 1.4 ) * ( 0.6 + 0.6 * dens );
    float rim = smoothstep( 0.03, 0.0, abs( abs( fx ) - hw ) );
    vec3  col = mix( bg, body * 1.2, inside );
    col += rim * 0.2;
    finish( col );
}
