#version 330 core
/*****************************************************************************\
 *                              LloydMirrorGrazingFringes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LLOYD MIRROR GRAZING FRINGES: Lloyd's mirror: a light beam and its mirror image at a grazing mirror make fringes
 *  with a dark middle; the picture shows fringes that start dark at an edge and shift with the angle.
 *
 *  The intensity is four times the square of a sine that depends on the height over the mirror divided by the
 *  distance, so the fringes fan out from the mirror's end; the photo colours the interference field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the angle of the source moves (integrated)
 *    audioSpread  -> the number of fringes (the source's height over the mirror) (smoothed)
 *
 *  Knobs: sizeP (the wavelength), hueP.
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
    float h = 0.02 + 0.03 * clamp( audioSpread, 0.0, 1.0 ) + 0.003 * sin( 0.03 * audioAdvance + 0.04 * sceneTime );
    float lam = 0.004 + 0.004 * clamp( sizeP, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    float tilt = 0.12 * sin( 0.015 * audioAdvance + 0.02 * sceneTime );
    vec2  q = rot2( tilt ) * p;
    float x = q.x + 0.5 * asp + 0.02;
    float y = q.y;
    float ay = abs( y );
    float I = pow( sin( 3.1415927 * ( 2.0 * h * ay ) / ( lam * max( x, 0.03 ) ) ), 2.0 );
    float fade = smoothstep( 0.0, 0.15, x ) * exp( -ay * 0.6 );
    vec3  c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    float mirror = 1.0 - smoothstep( 0.0, 0.004, abs( y ) );
    col = c * ( 0.1 + 1.15 * I ) * fade + imgLod( p * 0.85 + 0.5, 2.5 ) * 0.08;
    col += vec3( 0.9, 0.85, 0.7 ) * mirror * 0.4;
    finish( col * 1.15 );
}
