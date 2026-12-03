#version 330 core
/*****************************************************************************\
 *                              CornerDiffractionWedgeField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CORNER DIFFRACTION WEDGE FIELD: diffraction at an edge: a wave meets an edge, and behind the edge a border of
 *  stripes arises; the picture shows many edges at which waves are diffracted, with the photo in the shadow.
 *
 *  Three half planes lie at different angles; the field behind and beside each is the Fresnel edge pattern
 *  (oscillating on the lit side, a soft fall in the shadow), and the product of the three is taken.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the wavelength (the width of the stripes) (smoothed)
 *    audioAdvance -> the edges wander (integrated)
 *
 *  Knobs: sizeP (the distance from the edge), hueP.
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

/**  The intensity of the Fresnel edge pattern at a distance from the shadow's edge (lit side oscillating, shadow
 * falling off).
 *
 * @param u  The distance from the shadow edge in Fresnel units. (in)
 *
 * @return
 *   The intensity.
 **/
float edgeI( float u )
{
    float a = abs( u );
    float lit = 1.0 + 1.4142 / ( 3.1415927 * max( u, 0.2 ) ) * sin( 1.5707963 * u * u + 0.7853982 );
    float sh = 1.0 / ( 2.0 * 9.8696 * max( a, 0.3 ) * max( a, 0.3 ) + 0.5 );
    float s = smoothstep( -0.3, 0.3, u );
    return mix( sh * 2.5, lit, s ) * 0.5 * ( 1.0 + 0.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float lam = 0.02 + 0.04 * clamp( audioSpread, 0.0, 1.0 );
    float z = 0.5 + 1.5 * clamp( sizeP, 0.0, 1.0 );
    float t = 0.01 * audioAdvance + 0.015 * sceneTime;
    float I = 0.0;
    float sh = 1.0;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float ang = 0.9 + 2.1 * fk + 0.6 * sin( t * ( 1.0 + 0.4 * fk ) + fk );
        vec2  n = vec2( cos( ang ), sin( ang ) );
        float off = 0.12 * sin( t * 2.0 + 2.0 * fk );
        float u = ( dot( p, n ) - off ) / sqrt( lam * z * 0.6 ) * 1.0;
        float v = edgeI( -u );
        I += clamp( v, 0.0, 1.7 ) / 3.0;
    }
    vec3 c = imgLod( p * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 );
    float lit = clamp( I, 0.0, 1.6 );
    vec3  col = c * ( 0.04 + 1.15 * lit ) + c * 0.06 * ( 1.0 - smoothstep( 0.0, 0.5, lit ) );
    finish( col * 1.1 );
}
