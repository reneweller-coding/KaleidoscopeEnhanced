#version 330 core
/*****************************************************************************\
 *                              NovaFractalRelaxationPhoto.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOVA FRACTAL RELAXATION PHOTO: the Nova fractal: Newton's method with relaxation, in which basins of attraction
 *  and Julia-like spirals mix; the photo sets the colour of the basins, and the relaxation parameter glides.
 *
 *  The iteration z -> z - R (z^3 - 1) / (3 z^2) + c is run twenty-four times from the point under every pixel; the
 *  photo is read at the final point, tinted by the root it fell to.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the relaxation parameter R glides
 *    audioAdvance -> the picture drifts through the parameter plane (integrated)
 *
 *  Knobs: sizeP (the zoom), hueP.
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

/**  The product of two complex numbers.
 *
 * @param a  The first argument. (in)
 * @param b  The second argument. (in)
 *
 * @return
 *   The product.
 **/
vec2 cm( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}
/**  The quotient of two complex numbers (safe against zero).
 *
 * @param a  The first argument. (in)
 * @param b  The second argument. (in)
 *
 * @return
 *   The quotient.
 **/
vec2 cd( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / ( dot( b, b ) + 1e-6 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  z = screenP() * ( 1.4 + 1.2 * ( 1.0 - clamp( sizeP, 0.0, 1.0 ) ) );
    float R = 1.0 + 0.25 * sin( 0.05 * sceneTime ) + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    vec2  c = vec2( 0.0, 0.0 )
              + 0.03 * vec2( sin( 0.02 * audioAdvance + 0.03 * sceneTime ), cos( 0.017 * audioAdvance ) );
    float it = 0.0;
    for ( int i = 0; i < 24; ++i )
    {
        vec2 z2 = cm( z, z );
        vec2 z3 = cm( z2, z );
        vec2 num = z3 - vec2( 1.0, 0.0 );
        vec2 den = 3.0 * z2;
        z = z - R * cd( num, den ) + c;
        z = clamp( z, vec2( -6.0 ), vec2( 6.0 ) );
        if ( dot( z - vec2( 1.0, 0.0 ), z - vec2( 1.0, 0.0 ) ) < 1e-6 )
        {
            it = float( i );
            break;
        }
        it = float( i );
    }
    float root = atan( z.y, z.x );
    vec3  c0 = imgLod( screenP() * 0.85 + 0.5, 0.8 );
    c0 = mix( vec3( luma( c0 ) ), c0, 1.3 );
    vec3  tint = 0.7 + 0.5 * cos( vec3( 0.0, 2.1, 4.2 ) + root * 1.0 );
    float shade = 0.6 + 0.4 * ( 1.0 - it / 24.0 );
    finish( c0 * mix( vec3( 1.0 ), tint, 0.5 ) * shade * 1.25 );
}
