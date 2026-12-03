#version 330 core
/*****************************************************************************\
 *                              PaisleyBotehDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PAISLEY BOTEH DRIFT: paisley: the drop shape with a curved tip in rows, every drop filled with the photo and
 *  edged with small patterns; the drops tip one after the other like a wave.
 *
 *  Each boteh is a round head and a tail that narrows and bends, drawn with a double outline and a row of dots, and
 *  the photo shows through the drop in its own colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the tilting runs through the rows like a wave (integrated)
 *    audioSwell   -> the swing of the tilt
 *
 *  Knobs: sizeP (the size of the drops), hueP.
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
    float S = 0.24 + 0.18 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / S;
    float row = floor( q.y );
    q.x += 0.5 * mod( row, 2.0 );
    vec2  ci = floor( q );
    vec2  f = fract( q ) - 0.5;
    float tilt = ( 0.35 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) )
                 * sin( 0.5 * ci.x + 0.3 * ci.y - 0.06 * audioAdvance - 0.1 * sceneTime );
    vec2  u = rot2( tilt ) * f * 1.7;
    u.x -= 0.45 * ( u.y + 0.1 ) * ( u.y + 0.1 ) * sign( 0.5 );
    float y = u.y;
    float w = y < -0.1 ? sqrt( max( 0.1089 - ( y + 0.1 ) * ( y + 0.1 ), 0.0 ) )
                       : 0.33 * clamp( ( 0.55 - y ) / 0.65, 0.0, 1.0 );
    float d = abs( u.x ) - w;
    float inside = 1.0 - smoothstep( -0.01, 0.01, d );
    float ring = 1.0 - smoothstep( 0.0, 0.025, abs( d + 0.05 ) );
    float dots = ( 1.0
                   - smoothstep( 0.0, 0.03, length( vec2( fract( u.y * 9.0 ) - 0.5, 0.0 ) ) * 0.12 + abs( d + 0.11 ) ) )
                 * step( -0.28, y );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.6 );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.2 + vec3( 0.02, 0.02, 0.04 );
    vec3  col = mix( bg, c * 1.15, inside );
    col = mix( col, vec3( 1.0, 0.85, 0.5 ), ring * inside * 0.8 );
    col = mix( col, vec3( 1.0, 0.9, 0.7 ), dots * inside * 0.7 );
    float outl = 1.0 - smoothstep( 0.0, 0.02, abs( d ) );
    col = mix( col, vec3( 0.95, 0.8, 0.45 ), outl * 0.9 );
    finish( col );
}
