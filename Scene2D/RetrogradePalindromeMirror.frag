#version 330 core
/*****************************************************************************\
 *                              RetrogradePalindromeMirror.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RETROGRADE PALINDROME MIRROR: a palindrome: the picture runs forward through a deformation and then backward
 *  through the same one, so that the middle of the phrase is the point of mirroring; whoever compares the two
 *  halves sees crab canons.
 *
 *  The left half runs the deformation in the phrase's own time, the right half in the time reversed, and both meet
 *  when the phrase is half over.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the phrase's time: the mirror point is its middle (periodic)
 *    audioAdvance   -> the kind of deformation slowly turns
 *
 *  Knobs: sizeP (the strength of the deformation), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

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

/**  The deformation of the palindrome: a twist, a zoom wave and a small shift, all scaled by s.
 *
 * @param p     The point. (in)
 * @param s     The share of the deformation 0..1. (in)
 * @param kind  The phase of the kind of deformation. (in)
 * @param A     The strength. (in)
 *
 * @return
 *   The deformed point.
 **/
vec2 deform( vec2 p, float s, float kind, float A )
{
    float r = length( p );
    float tw = A * s * exp( -r * r * 2.5 ) * 2.2;
    vec2  q = rot2( tw ) * p;
    float zz = 1.0 + A * s * 0.35 * sin( 5.0 * r - kind );
    q /= zz;
    q += A * s * 0.1 * vec2( sin( 4.0 * q.y + kind ), cos( 4.0 * q.x - kind ) );
    return q;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float tau = audioPhrasePos;
    float s_f = 1.0 - abs( 2.0 * tau - 1.0 );
    float s_b = 1.0 - s_f;
    float A = 0.5 + 0.9 * clamp( sizeP, 0.0, 1.0 );
    float kind = 0.05 * audioAdvance + 0.03 * sceneTime;
    float side = smoothstep( -0.01, 0.01, p.x );
    vec2  pf = deform( p, s_f, kind, A );
    vec2  pb = deform( vec2( -p.x, p.y ), s_f, kind, A );
    vec3  cf = imgLod( pf * 0.85 + 0.5, 0.5 );
    vec3  cb = imgLod( vec2( -pb.x, pb.y ) * 0.85 + 0.5, 0.5 );
    vec3  col = mix( cf, cb, side );
    float seam = 1.0 - smoothstep( 0.0, 0.004, abs( p.x ) );
    finish( col * 1.1 + seam * 0.15 );
}
