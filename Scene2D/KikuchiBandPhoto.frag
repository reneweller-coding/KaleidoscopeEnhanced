#version 330 core
/*****************************************************************************\
 *                              KikuchiBandPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KIKUCHI BAND PHOTO: Kikuchi bands as in electron diffraction: a net of crossing bright bands running together
 *  into poles with star knots, the brightness of the bands modulated by the photo; the crystal tilts so the whole
 *  net sweeps over the picture.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the crystal tilts (integrated)
 *    audioSwell      -> the bands' width
 *
 *  Knobs: bandP (the base band width), tiltP (how far the crystal tilts), hueP.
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

uniform float bandP; ///< Band knob, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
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

/**  The normal of the nth lattice plane of the crystal (the cube's faces, edges and corners).
 *
 * @param i  The plane, 0..12. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 kikNormal( int i )
{
    if ( i == 0 )
        return vec3( 1.0, 0.0, 0.0 );
    if ( i == 1 )
        return vec3( 0.0, 1.0, 0.0 );
    if ( i == 2 )
        return vec3( 0.0, 0.0, 1.0 );
    if ( i == 3 )
        return vec3( 0.7071068, 0.7071068, 0.0 );
    if ( i == 4 )
        return vec3( 0.7071068, -0.7071068, 0.0 );
    if ( i == 5 )
        return vec3( 0.7071068, 0.0, 0.7071068 );
    if ( i == 6 )
        return vec3( 0.7071068, 0.0, -0.7071068 );
    if ( i == 7 )
        return vec3( 0.0, 0.7071068, 0.7071068 );
    if ( i == 8 )
        return vec3( 0.0, 0.7071068, -0.7071068 );
    if ( i == 9 )
        return vec3( 0.5773503, 0.5773503, 0.5773503 );
    if ( i == 10 )
        return vec3( 0.5773503, 0.5773503, -0.5773503 );
    if ( i == 11 )
        return vec3( 0.5773503, -0.5773503, 0.5773503 );
    return vec3( -0.5773503, 0.5773503, 0.5773503 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  uv = p * 0.8 + 0.5;
    float t = sceneTime * 0.15 + 1.2 * audioPhase;
    float tilt = 0.2 + 0.5 * clamp( tiltP, 0.0, 1.0 );
    vec3  v = normalize( vec3( p * 1.4, 1.0 ) );
    float c1 = cos( tilt * sin( t ) ), s1 = sin( tilt * sin( t ) );
    float c2 = cos( 0.5 * t ), s2 = sin( 0.5 * t );
    float w = 0.02 + 0.03 * clamp( bandP, 0.0, 1.0 ) + 0.012 * clamp( audioSwell, 0.0, 1.0 );
    float sum = 0.0;
    for ( int i = 0; i < 13; ++i )
    {
        vec3 n = kikNormal( i );
        n.xz = mat2( c1, -s1, s1, c1 ) * n.xz;
        n.xy = mat2( c2, -s2, s2, c2 ) * n.xy;
        float d = abs( dot( v, n ) );
        sum += smoothstep( w, w * 0.55, d ) * ( 0.6 + 0.4 * smoothstep( w * 0.75, w * 0.5, d ) );
    }
    vec3 c = imgLod( uv, 0.6 );
    vec3 col = c * ( 0.18 + 0.9 * clamp( sum, 0.0, 1.6 ) ) + 0.05 * imgLod( uv, 4.0 );
    finish( col );
}
