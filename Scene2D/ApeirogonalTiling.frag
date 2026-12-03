#version 330 core
/*****************************************************************************\
 *                              ApeirogonalTiling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  APEIROGONAL TILING: a hyperbolic tiling of the Poincare disc whose polygons have so many sides that they
 *  approach apeirogons -- polygons with infinitely many corners, their edges hugging horocycles -- three, four or
 *  five meeting at every corner.
 *
 *  The disc fills the frame's height and is mirrored in its rim beyond it; a hyperbolic translation slides the net
 *  through itself, so the polygons stream from the rim, swell in the middle and shrink away again.  Each polygon
 *  holds a cut of the photo, light and dark by turns like a chessboard.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony changes how many polygons meet at a corner (crossfaded)
 *    audioPhase      -> the net streams (integrated)
 *    audioKick       -> the edges flash (light)
 *
 *  Knobs: sidesP (the polygons' sides: 7 up to 20), driftP (how fast the net streams), photoP (photo
 *  share), hueP.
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

uniform float sidesP; ///< Sides knob: the polygons' sides: 7 up to 20, 0..1.
uniform float driftP; ///< Drift knob: how fast the net streams, 0..1.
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

/**  A point of the Poincare disc folded into the fundamental triangle of the {p, q} tiling, counting the inversions.
 *
 * @param z  The point (|z| < 1). (in)
 * @param p  The polygons' sides. (in)
 * @param q  The polygons at a corner. (in)
 *
 * @return
 *   The folded point (xy), the number of reflections (z), the distance to the polygon's edge circle (w).
 **/
vec4 foldPQ( vec2 z, float p, float q )
{
    float a = 3.14159265 / p, b = 3.14159265 / q;
    float d = 1.0 / sqrt( max( 1.0 - sin( a ) * sin( a ) / ( cos( b ) * cos( b ) ), 1e-5 ) ); // the edge circle's
                                                                                              // centre
    float r = sqrt( max( d * d - 1.0, 0.0 ) );
    vec2  c = vec2( d, 0.0 );
    float n = 0.0;
    for ( int i = 0; i < 40; ++i )
    {
        // fold into the sector |angle| <= a (the polygon's rotations and mirrors)
        float ang = atan( z.y, z.x ), rad = length( z );
        ang = abs( mod( ang + a, 2.0 * a ) - a );
        z = rad * vec2( cos( ang ), sin( ang ) );
        vec2  v = z - c;
        float vv = dot( v, v );
        if ( vv >= r * r )
            break;
        z = c + v * ( r * r / vv ); // invert in the edge circle: into the next polygon
        n += 1.0;
    }
    return vec4( z, n, abs( length( z - c ) - r ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  z = p / 1.02; // the disc spans the frame's height
    float rr = dot( z, z );
    if ( rr > 1.0 )
        z /= rr; // beyond the rim: its mirror image
    if ( dot( z, z ) >= 0.999 )
        z *= 0.999 / length( z );
    vec2 zd = z;
    // a hyperbolic translation along a slowly turning direction: z -> (z + a) / (1 + conj(a) z)
    float t = ( 0.05 + 0.15 * clamp( driftP, 0.0, 1.0 ) ) * sceneTime + 0.02 * audioPhase;
    vec2  av = 0.8 * sin( t ) * vec2( cos( 0.3 * t ), sin( 0.3 * t ) );
    vec2  num = z + av;
    vec2  den = vec2( 1.0, 0.0 ) + vec2( av.x * z.x + av.y * z.y, av.x * z.y - av.y * z.x );
    z = vec2( num.x * den.x + num.y * den.y, num.y * den.x - num.x * den.y ) / dot( den, den );
    float pp = 7.0 + floor( 13.0 * clamp( sidesP, 0.0, 1.0 ) );
    float h = max( audioHarmAdvance, 0.0 );
    float q_a = 3.0 + mod( floor( h ), 3.0 ), q_b = 3.0 + mod( floor( h ) + 1.0, 3.0 );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    vec3  col = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        float qq = j == 0 ? q_a : q_b;
        float w = j == 0 ? 1.0 - g : g;
        if ( w < 0.001 )
            continue;
        vec4  f = foldPQ( z, pp, qq );
        float hh = fract( f.z * 0.618 + 0.17 );
        vec2  uv = f.xy * 0.5 + 0.5 + vec2( hh, fract( hh * 3.3 ) ) * 0.3;
        vec3  photo = imgLod( uv, 0.5 );
        vec3  tone = imgPalette( hh + 0.03 * audioPhase );
        vec3  c = mix( tone * 1.1, photo * 1.3, 0.35 + 0.55 * clamp( photoP, 0.0, 1.0 ) )
                  * ( mod( f.z, 2.0 ) > 0.5 ? 0.5 : 1.15 );
        // the edge, its width shrinking toward the rim as the disc's metric does
        float scale = 1.0 - dot( zd, zd );
        float edge = 1.0 - smoothstep( 0.0, 0.012 * max( scale, 0.05 ), f.w );
        c = mix( c, mix( tone, vec3( 1.0 ), 0.5 ) * ( 0.5 + 0.7 * clamp( audioKick, 0.0, 1.0 ) ), edge * 0.7 );
        col += w * c;
    }
    finish( col );
}
