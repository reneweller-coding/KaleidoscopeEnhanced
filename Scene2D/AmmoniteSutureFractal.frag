#version 330 core
/*****************************************************************************\
 *                              AmmoniteSutureFractal.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  AMMONITE SUTURE FRACTAL: ammonite sutures: the septa of a shell draw fractal lines where they meet the wall; the
 *  picture shows the suture lines in growing branching, with the photo in the chambers.
 *
 *  The chambers are the turns of a logarithmic spiral cut by wiggling lines whose wiggle is a sum of doubled
 *  frequencies; the number of doublings (the depth of the branching) glides.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the depth of the branching (the number of octaves in the wiggle)
 *    audioAdvance -> the shell turns slowly (integrated)
 *
 *  Knobs: sizeP (the number of chambers per turn), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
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
    float r = length( p ) + 1e-4;
    float th = atan( p.y, p.x ) + 0.01 * audioAdvance + 0.01 * sceneTime;
    float N = 14.0 + 12.0 * clamp( sizeP, 0.0, 1.0 );
    float depth = 1.0 + 4.0 * clamp( audioSwell, 0.0, 1.0 );
    float wig = 0.0;
    for ( int k = 0; k < 6; ++k )
    {
        float w = clamp( depth - float( k ), 0.0, 1.0 );
        float f = exp2( float( k ) );
        wig += w * sin( f * 5.0 * th + 1.3 * float( k ) ) / f;
    }
    float s = log( r / 0.025 ) * 2.4 - th / 6.2831853 * 1.0 + 0.0;
    float u = s * 1.0;
    float cham = fract( u * 1.0 + 0.04 * wig * 4.0 );
    float idx = floor( u + 0.04 * wig * 4.0 );
    float line_d = abs( cham - 0.5 );
    float suture = 1.0 - smoothstep( 0.43, 0.49, line_d );
    float spiral_turn = 0.0;
    // (the photo's turn runs on along the spiral: by the chamber's number alone it jumped left of the middle, where one
    // round has passed)
    vec3 c = imgLod( rot2( 0.6 * ( idx + th / 6.2831853 ) ) * p * 0.85 + 0.5, 1.0 );
    c = mix( vec3( luma( c ) ), c, 1.3 ) * ( 0.6 + 0.5 * cham );
    float rim = smoothstep( 0.52, 0.48, r );
    vec3  col = mix( c * 1.2, vec3( 0.04, 0.03, 0.03 ), suture * 0.85 );
    vec3  bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.12;
    finish( mix( bg, col, smoothstep( 1.0, 0.88, r ) * smoothstep( 0.02, 0.04, r ) ) );
}
