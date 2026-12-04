#version 330 core
/*****************************************************************************\
 *                              ForceDirectedMeshSettle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FORCE DIRECTED MESH SETTLE: a mesh that settles under forces: springs between nodes, repelling forces, and the
 *  photo sets the rest lengths; the mesh swings in with delay.
 *
 *  The nodes of a lattice are pushed off their places by a damped swing whose size and phase come from the photo,
 *  the springs are drawn in a colour that follows their tension, and the photo glows between.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the spring stiffness: how fast the swing dies
 *    audioPhrasePos -> the cycle of kicking and settling (periodic)
 *
 *  Knobs: sizeP (the size of the mesh), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The place of a lattice node of the mesh: pushed off its rest place by a damped swing.
 *
 * @param cj   The lattice node. (in)
 * @param S    The cell size. (in)
 * @param k    The spring stiffness 0..1. (in)
 * @param cyc  The phase of the kick-and-settle cycle. (in)
 *
 * @return
 *   The node's position.
 **/
vec2 nodePos( vec2 cj, float S, float k, float cyc )
{
    vec2  h = hash22( cj );
    vec3  c = imgLod( ( cj + 0.5 ) * S * 0.85 + 0.5, 2.5 );
    float rest = 0.55 * ( luma( c ) - 0.4 );
    float decay = exp( -cyc * ( 2.0 + 4.0 * k ) );
    float ang = 6.2831853 * h.x;
    vec2  kick = ( h - 0.5 ) * 2.0 * 0.4 + rest * vec2( cos( ang ), sin( ang ) );
    // A kicked spring: the node leaves its rest place with a speed, swings at its own pace and dies away to nothing
    // before the next kick.  As a cosine it stood at its farthest in the frame the cycle began -- every node of the
    // mesh somewhere else in one frame, twice a phrase (19 times its neighbourhood on the recheck of the catalogue
    // bench, 03.12.2026) -- and its pace followed the swell, a phase times an audio value.  The swell sets how fast
    // the swing dies.
    // (and eases in over the cycle's first twentieth: a sine starts at rest but at its full speed -- the mesh, the
    // whole frame, was under way within one frame; the last bench of 03.12.2026)
    // (over the first seventh of the cycle since 04.12.2026, about a second, and a fourth smaller: eased in over a
    // twentieth the still mesh was under way at full speed within a third of a second -- two jumps on the catalogue
    // bench with the event piece)
    float swing = sin( cyc * 17.0 * ( 0.7 + 0.6 * h.y ) ) * decay * ( 1.0 - smoothstep( 0.8, 1.0, cyc ) ) * 1.2
                  * smoothstep( 0.0, 0.14, cyc );
    return ( cj + 0.5 + kick * swing ) * S;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.1 + 0.07 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float k = 0.3 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    float cyc = fract( audioPhrasePos * 2.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 1.2 ) * 0.45;
    for ( int dy = -2; dy <= 2; ++dy )
        for ( int dx = -2; dx <= 2; ++dx )
        {
            vec2 cj = gi + vec2( float( dx ), float( dy ) );
            vec2 A = nodePos( cj, S, k, cyc );
            vec3 c_a = imgLod( A * 0.85 + 0.5, 1.2 );
            c_a = mix( vec3( luma( c_a ) ), c_a, 1.4 );
            float dn = length( p - A );
            col = mix( col, c_a * 1.5, 1.0 - smoothstep( S * 0.07, S * 0.1, dn ) );
            for ( int e = 0; e < 3; ++e )
            {
                vec2  o = e == 0 ? vec2( 1.0, 0.0 ) : ( e == 1 ? vec2( 0.0, 1.0 ) : vec2( 1.0, 1.0 ) );
                vec2  B = nodePos( cj + o, S, k, cyc );
                float d = sdSeg( p, A, B );
                float len = length( B - A ) / ( S * length( o ) );
                float tension = clamp( abs( len - 1.0 ) * 2.5, 0.0, 1.0 );
                vec3  lc = mix( vec3( 0.85, 0.9, 1.0 ), vec3( 1.0, 0.45, 0.25 ), tension );
                float line = 1.0 - smoothstep( S * 0.012, S * 0.03, d );
                col = mix( col, lc, line * 0.85 );
            }
        }
    finish( col * 1.1 );
}
