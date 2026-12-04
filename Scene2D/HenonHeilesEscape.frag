#version 330 core
/*****************************************************************************\
 *                              HenonHeilesEscape.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HENON-HEILES ESCAPE: a particle in the Henon-Heiles potential, the triangle-shaped well of a star in a galaxy,
 *  with energy above the threshold so it can leave through one of three exits.
 *
 *  Which exit, from each start point, forms Wada basins: three colours interleaved so finely that every boundary
 *  point touches all three.  The exits turn slowly; each basin is one of three cuts of the photo, shaded by how
 *  long the escape took.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the energy (as the music swells the exits open wider, the basins coarsen)
 *    audioPhase      -> the exits turn round the well (integrated)
 *    audioKick       -> the Wada boundaries flash (light)
 *
 *  Knobs: spanP (how much of the well the frame shows), launchP (the launch direction), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float spanP;   ///< Span knob: how much of the well the frame shows, 0..1.
uniform float launchP; ///< Launch knob: the launch direction, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The Henon-Heiles force at a point.
 *
 * @param q  The position. (in)
 *
 * @return
 *   The force -grad V, V = (x^2 + y^2) / 2 + x^2 y - y^3 / 3.
 **/
vec2 force( vec2 q )
{
    return -vec2( q.x + 2.0 * q.x * q.y, q.y + q.x * q.x - q.y * q.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float span = 0.6 + 0.4 * clamp( spanP, 0.0, 1.0 );
    float turn = 0.05 * audioPhase + 0.01 * sceneTime;
    vec2  q = rot2( turn ) * p * span;
    // escape needs E > 1/6.  On the slow swell: the basins' boundaries are fractal, and every one of them moves
    // with the energy -- on the level itself the whole picture was redrawn where the music's level stepped (four
    // jumps of up to nine times the neighbourhood on the bench with the event piece, 03.12.2026).
    float E = 0.19 + 0.08 * clamp( audioSwell, 0.0, 1.0 );
    float V = 0.5 * dot( q, q ) + q.x * q.x * q.y - q.y * q.y * q.y / 3.0;
    vec3  col;
    float idf = -2.0; // which exit (-2: the wall, -1: still trapped)
    if ( V >= E )
    {
        col = imgLod( p * 0.7 + 0.5, 2.5 ) * 0.12; // energetically forbidden: the well's wall
    }
    else
    {
        float sp = sqrt( 2.0 * ( E - V ) );
        float la = 6.2831853 * clamp( launchP, 0.0, 1.0 ) + turn;
        vec2  v = sp * vec2( cos( la ), sin( la ) );
        float dt = 0.06;
        int   exit_id = -1;
        float t = 0.0;
        for ( int i = 0; i < 260; ++i )
        {
            v += 0.5 * dt * force( q );
            q += dt * v;
            v += 0.5 * dt * force( q );
            if ( dot( q, q ) > 1.6 )
            {
                float ang = atan( q.y, q.x );
                exit_id = int( mod( floor( ( ang + 3.14159265 / 2.0 ) / 2.0943951 + 0.5 ), 3.0 ) );
                t = float( i ) / 260.0;
                break;
            }
        }
        idf = float( exit_id );
        if ( exit_id < 0 )
        {
            col = imgLod( p * 0.7 + 0.5, 1.5 ) * 0.3; // still trapped: the chaotic saddle
        }
        else
        {
            float e = float( exit_id );
            vec2  uv = p * 0.7 + 0.5 + vec2( 0.33, 0.61 ) * e;
            vec3  photo = imgLod( uv, 0.5 );
            vec3  tone = imgPalette( e / 3.0 + 0.03 * audioPhase );
            col = mix( tone * 1.2, photo, 0.35 + 0.55 * clamp( photoP, 0.0, 1.0 ) ) * ( 1.2 - 0.9 * sqrt( t ) );
        }
    }
    // the boundaries (derivatives taken outside the branches, where every pixel of a quad runs them)
    float edge = abs( dFdx( idf ) ) + abs( dFdy( idf ) );
    col += imgPalette( 0.5 + 0.03 * audioPhase ) * min( edge, 1.0 ) * 0.2 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
