#version 330 core
/*****************************************************************************\
 *                              ColorSolidSliceCycle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLOUR SOLID SLICE CYCLE: the RGB cube in slices: the picture shows sections through the colour cube that glide
 *  through the surface as triangles and hexagons; the photo lies in the sections.
 *
 *  A plane that turns through the cube cuts a triangle, a hexagon or a rectangle; every pixel takes the colour of
 *  its point on the plane, and the photo's brightness moves the plane to and fro, so the sections follow the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the plane turns and glides through the cube (integrated)
 *    audioSwell   -> how far the photo moves the plane
 *
 *  Knobs: sizeP (the size of the section), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.02 * audioAdvance + 0.04 * sceneTime;
    vec3  n = normalize(
        vec3( sin( t * 1.3 ) * 0.8 + 0.6, cos( t * 0.9 ) * 0.7 + 0.5, sin( t * 0.7 + 1.0 ) * 0.8 + 0.6 ) );
    vec3  u = normalize( cross( n, vec3( 0.0, 1.0, 0.3 * sin( t ) ) ) );
    vec3  v = cross( n, u );
    vec3  c = imgLod( p * 0.85 + 0.5, 1.0 );
    float off = ( luma( c ) - 0.5 ) * ( 0.15 + 0.45 * clamp( audioSwell, 0.0, 1.0 ) ) + 0.25 * sin( 0.7 * t * 3.0 );
    float sz = 0.7 + 0.7 * clamp( sizeP, 0.0, 1.0 );
    vec3  q = vec3( 0.5 ) + n * off + u * p.x * sz + v * p.y * sz;
    float inside = step( 0.0, min( q.x, min( q.y, q.z ) ) ) * step( max( q.x, max( q.y, q.z ) ), 1.0 );
    vec3  col = clamp( q, 0.0, 1.0 ) * inside;
    float edge = smoothstep( 0.0, 0.03,
                             min( min( q.x, 1.0 - q.x ), min( min( q.y, 1.0 - q.y ), min( q.z, 1.0 - q.z ) ) ) );
    col *= 0.7 + 0.3 * edge;
    vec3 ph = imgLod( p * 0.85 + 0.5, 1.5 );
    col = mix( col, col * ( 0.5 + ph ), 0.4 );
    finish( col * 1.1 + ( 1.0 - inside ) * ph * 0.08 );
}
