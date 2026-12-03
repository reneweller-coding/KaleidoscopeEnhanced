#version 330 core
/*****************************************************************************\
 *                              ModularTessellationFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MODULAR TESSELLATION FLOW: the upper half-plane tiled by the modular group -- every tile a copy of the same
 *  curved triangle, mapped by an integer matrix of determinant one, the tiles shrinking toward the real line and
 *  crowding at every rational point -- seen in the disc model: the half-plane folded into a disc that spans the
 *  frame's height, the real line become its rim, mirrored in the rim beyond it.
 *
 *  A one-parameter flow of the group slides the whole tessellation: turning about the disc's middle, or streaming
 *  along a hyperbolic axis, or creeping parabolically round the cusp -- the kind of flow changes with the harmony.
 *  Every tile shows the photo, mapped through its own matrix; its two halves are light and dark, so the triangles
 *  alternate like Klein's picture of the group.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony switches the kind of flow (elliptic, hyperbolic, parabolic;
 *    crossfaded)
 *    audioPhase      -> the flow's progress (integrated)
 *    audioKick       -> the tile edges flash (light)
 *
 *  Knobs: viewP (how much of the disc), speedP (the flow's speed), photoP (photo share), hueP.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float viewP;  ///< View knob: how much of the disc, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   a / b.
 **/
vec2 cdivM( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}
/**  A Moebius map (a z + b) / (c z + d) with real coefficients.
 *
 * @param z  The point. (in)
 * @param m  The coefficients a, b, c, d. (in)
 *
 * @return
 *   The image.
 **/
vec2 moebius( vec2 z, vec4 m )
{
    return cdivM( m.x * z + vec2( m.y, 0.0 ), m.z * z + vec2( m.w, 0.0 ) );
}

/**  The tile of the modular tessellation holding a point: reduction to the fundamental domain, keeping the word.
 *
 * @param z  The point (Im z > 0). (in)
 *
 * @return
 *   The point in the fundamental domain (xy), a hash of the reducing word (z), the distance to the domain's edge
 *   (w).
 **/
vec4 reduce( vec2 z )
{
    float word = 0.0;
    for ( int i = 0; i < 40; ++i )
    {
        float n = floor( z.x + 0.5 );
        z.x -= n;
        word = fract( word * 1.618 + n * 0.125 + 0.31 ); // n and n + 8 alike: the slide wraps unseen
        if ( dot( z, z ) >= 1.0 )
            break;
        z = cdivM( vec2( -1.0, 0.0 ), z );
        word = fract( word * 2.71 + 0.53 );
    }
    float edge = min( abs( abs( z.x ) - 0.5 ), length( z ) - 1.0 );
    return vec4( z, word, edge );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  w = p / ( 1.15 - 0.2 * clamp( viewP, 0.0, 1.0 ) ); // the disc
    float ww = dot( w, w );
    if ( ww > 1.0 )
    {
        w /= ww;
        ww = 1.0 / ww;
    } // beyond the rim: its mirror image
    vec2 z = cdivM( vec2( 1.0 + w.x, w.y ), vec2( 1.0 - w.x, -w.y ) );
    z = vec2( -z.y, max( z.x, 1e-4 ) ); // times i: the Cayley map onto the half-plane
    float t = ( 0.1 + 0.25 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 0.03 * audioPhase;
    float h = max( audioHarmAdvance, 0.0 );
    int   k_a = int( mod( floor( h ), 3.0 ) ), k_b = int( mod( floor( h ) + 1.0, 3.0 ) );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    vec3  col = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        int   kind = j == 0 ? k_a : k_b;
        float w = j == 0 ? 1.0 - g : g;
        if ( w < 0.001 )
            continue;
        vec4 m;
        if ( kind == 0 )
            m = vec4( cos( t ), sin( t ), -sin( t ), cos( t ) ); // elliptic: a turn about i
        else if ( kind == 1 )
            m = vec4( exp( 0.5 * sin( t ) ), 0.0, 0.0, exp( -0.5 * sin( t ) ) ); // hyperbolic: along i R
        else
            m = vec4( 1.0, mod( t * 0.3, 8.0 ), 0.0, 1.0 ); // parabolic: along the line
        vec4  r = reduce( moebius( z, m ) );
        vec2  uv = vec2( r.x + 0.5, ( min( r.y, 2.2 ) - 0.8 ) * 0.6 ) * 0.7 + 0.15
                   + vec2( r.z, fract( r.z * 3.7 ) ) * 0.2;
        vec3  photo = imgLod( uv, 0.4 );
        vec3  tone = imgPalette( r.z + 0.03 * audioPhase );
        vec3  c = mix( tone * 1.1, photo * 1.25, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * ( r.x > 0.0 ? 1.2 : 0.45 );
        float edge = 1.0 - smoothstep( 0.0, 0.03, r.w );
        c = mix( c, mix( tone, vec3( 1.0 ), 0.5 ) * ( 0.5 + 0.7 * clamp( audioKick, 0.0, 1.0 ) ), edge * 0.7 );
        col += w * c;
    }
    col *= smoothstep( 0.0, 0.04, 1.0 - ww ); // the rim itself: the tiles' limit, dark
    finish( col );
}
