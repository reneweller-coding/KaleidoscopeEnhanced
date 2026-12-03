#version 330 core
/*****************************************************************************\
 *                              TriangleMedialRecursion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRIANGLE MEDIAL RECURSION: the triangle cut into its four medial triangles, the middle one turned over
 *  (mirrored), and so on to the pixel: the photo in an endless triangle spiral, mirrored in every inverted
 *  triangle.
 *
 *  The depth follows the phrase, one more level fading in as the finest fades out, and the whole picture turns
 *  slowly.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the depth flows with the phrase (cross-faded, continuous)
 *    audioAdvance    -> the picture turns (integrated)
 *    audioSwell      -> the triangles' shading
 *
 *  Knobs: baseP (the depth it flows around), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float baseP; ///< Base knob: the depth it flows around, 0..1.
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

/**  The colour of the medial triangle recursion at a place, to a given depth.
 *
 * @param bary   The place in barycentric coordinates of the big triangle. (in)
 * @param depth  The number of levels. (in)
 *
 * @return
 *   The colour.
 **/
vec3 triMedial( vec3 bary, int depth )
{
    float flips = 0.0;
    float path = 0.0;
    for ( int i = 0; i < 9; ++i )
    {
        if ( i >= depth )
            break;
        if ( bary.x > 0.5 )
        {
            bary = vec3( 2.0 * bary.x - 1.0, 2.0 * bary.y, 2.0 * bary.z );
            path = path * 3.0 + 1.0;
        }
        else if ( bary.y > 0.5 )
        {
            bary = vec3( 2.0 * bary.x, 2.0 * bary.y - 1.0, 2.0 * bary.z );
            path = path * 3.0 + 2.0;
        }
        else if ( bary.z > 0.5 )
        {
            bary = vec3( 2.0 * bary.x, 2.0 * bary.y, 2.0 * bary.z - 1.0 );
            path = path * 3.0 + 0.0;
        }
        else
        {
            bary = vec3( 1.0 ) - 2.0 * bary;
            flips += 1.0;
            path = path * 3.0 + 1.5;
        }
    }
    vec2  A = vec2( 0.0, 2.4 ), B = vec2( -1.8, -0.6 ), C = vec2( 1.8, -0.6 );
    vec2  pt = bary.x * A + bary.y * B + bary.z * C;
    vec2  uv = pt * 0.35 + 0.5;
    vec3  col = imgLod( uv, 0.5 + 0.9 * float( depth ) );
    float edge = min( bary.x, min( bary.y, bary.z ) );
    return col * ( 0.85 + 0.2 * smoothstep( 0.0, 0.05, edge ) ) * ( 0.9 + 0.12 * mod( flips, 2.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.03 * sceneTime + 0.15 * audioAdvance;
    vec2  q = rot2( 0.1 * sin( t ) ) * p;
    vec2  A = vec2( 0.0, 2.4 ), B = vec2( -1.8, -0.6 ), C = vec2( 1.8, -0.6 );
    vec2  v0 = B - A, v1 = C - A, v2 = q - A;
    float d00 = dot( v0, v0 ), d01 = dot( v0, v1 ), d11 = dot( v1, v1 ), d20 = dot( v2, v0 ), d21 = dot( v2, v1 );
    float den = d00 * d11 - d01 * d01;
    float bv = ( d11 * d20 - d01 * d21 ) / den, bw = ( d00 * d21 - d01 * d20 ) / den;
    vec3  bary = vec3( 1.0 - bv - bw, bv, bw );
    vec3  col;
    if ( bary.x < 0.0 || bary.y < 0.0 || bary.z < 0.0 )
    {
        bary = clamp( bary, 0.0, 1.0 );
        bary /= max( bary.x + bary.y + bary.z, 1e-3 );
    }
    float d = 2.5 + 2.0 * clamp( baseP, 0.0, 1.0 ) + 1.2 * sin( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    int   di = int( floor( d ) );
    col = mix( triMedial( bary, di ), triMedial( bary, di + 1 ), smoothstep( 0.55, 1.0, fract( d ) ) );
    finish( col * ( 0.95 + 0.15 * clamp( audioSwell, 0.0, 1.0 ) ) );
}
