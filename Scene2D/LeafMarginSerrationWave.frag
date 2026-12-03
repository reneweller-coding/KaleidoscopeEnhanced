#version 330 core
/*****************************************************************************\
 *                              LeafMarginSerrationWave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LEAF MARGIN SERRATION WAVE: toothed leaf margins: leaves with teeth whose row runs as a wave over the surface;
 *  the photo fills the leaves, and the number of teeth glides.
 *
 *  Leaves lie in rows, each a pointed oval with a serrated edge and a midrib with side veins; the teeth run along
 *  the edge as a wave.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the number of teeth glides with the key: a chord change moves it on (integrated)
 *    sceneAdvance     -> the wave of teeth runs along the edges and the leaves sway: the music carries both
 *                        (integrated)
 *    audioSwell       -> the leaves sway wider (slow)
 *    audioKick        -> the leaves' ribs and veins light up (light only)
 *
 *  Knobs: sizeP (the size of the leaves), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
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
    float S = 0.22 + 0.16 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec2  f = fract( g ) - 0.5;
    float h = hash21( gi );
    float ang = ( 0.45 + 0.35 * clamp( audioSwell, 0.0, 1.0 ) )
                    * sin( 0.4 * gi.x + 0.5 * gi.y + 1.6 * sceneAdvance + 0.04 * sceneTime )
                + ( h - 0.5 ) * 0.5;
    vec2  q = rot2( ang ) * f * vec2( 1.0, 1.0 );
    float u = q.x * 1.0 + 0.5;
    float wlen = 0.46;
    float tn = 7.0 + 3.0 * sin( 0.4 * audioHarmAdvance + 0.012 * sceneTime );
    float saw = fract( tn * u - 1.2 * sceneAdvance - 0.06 * sceneTime );
    float tooth = saw * 0.07;
    float w = 0.28 * sin( 3.1415927 * clamp( u, 0.0, 1.0 ) ) * ( 1.0 - 0.3 * u )
              + tooth * smoothstep( 0.0, 0.2, u ) * ( 1.0 - smoothstep( 0.8, 1.0, u ) );
    float d = abs( q.y ) - w;
    float inside = ( 1.0 - smoothstep( -0.004, 0.012, d ) ) * step( 0.0, u ) * step( u, 1.0 );
    vec3  c = imgLod( ( gi * S + q * S ) * 0.85 + 0.5, 0.8 );
    c = mix( vec3( luma( c ) ), c, 1.3 ) * vec3( 0.8, 1.1, 0.75 );
    float rib = 1.0 - smoothstep( 0.0, 0.012, abs( q.y ) );
    float veins = 1.0 - smoothstep( 0.0, 0.015, abs( abs( q.y ) - 0.35 * ( fract( tn * u * 0.5 ) - 0.2 ) * 0.5 ) );
    vec3  col = c * ( 0.75 + 0.3 * smoothstep( 0.0, 0.3, w - abs( q.y ) ) );
    float kick = clamp( audioKick, 0.0, 1.0 );
    col = mix( col, vec3( 0.9, 0.95, 0.7 ), ( rib * 0.35 + veins * 0.12 ) * ( 1.0 + 1.2 * kick ) );
    col *= 1.0 + 0.25 * kick;
    vec3 bg = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.12;
    finish( mix( bg, col * 1.2, inside ) );
}
