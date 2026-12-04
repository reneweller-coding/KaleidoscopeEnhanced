#version 330 core
/*****************************************************************************\
 *                              QuasiperiodicDualGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUASIPERIODIC DUAL GRID: de Bruijn's multigrid -- five to thirteen families of parallel lines, each family
 *  turned by an equal step, cut the plane into a quasiperiodic mosaic of polygons that never repeats; every region
 *  is labelled by its index in each family, and the labels' sum decides its shade.
 *
 *  The families slide along their normals, so the whole mosaic rebuilds itself continuously -- regions shrink to
 *  points and new ones open. Each region carries its own cut of the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> every second change of harmony adds two families (five, seven ... thirteen, crossfaded)
 *    audioPhase      -> the families slide (integrated)
 *    audioKick       -> the grid lines flash (light)
 *
 *  Knobs: densityP (lines per screen), linesP (how strongly the lines show), photoP (photo share), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float linesP;   ///< Lines knob: how strongly the lines show, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The multigrid's region at a point: the index sum, a hash of the indices, and the distance to the nearest line.
 *
 * @param x  The point. (in)
 * @param n  The number of families. (in)
 *
 * @return
 *   Index sum (x), index hash (y), distance to the nearest line (z).
 **/
vec3 multigrid( vec2 x, float n )
{
    float sum = 0.0, hsh = 0.0, dmin = 1e9;
    float t = 0.05 * audioPhase + 0.03 * sceneTime;
    for ( int i = 0; i < 13; ++i )
    {
        if ( float( i ) >= n )
            break;
        float a = 3.14159265 * float( i ) / n;
        float gam = 0.2 + 0.6 * fract( 0.37 * float( i ) + 0.1 * sin( t + float( i ) * 1.3 ) );
        float s = dot( x, vec2( cos( a ), sin( a ) ) ) + gam;
        float k = floor( s );
        sum += k;
        hsh = fract( hsh * 3.71 + k * 0.137 + float( i ) * 0.31 );
        dmin = min( dmin, min( fract( s ), 1.0 - fract( s ) ) );
    }
    return vec3( sum, hsh, dmin );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float dens = 4.0 + 8.0 * clamp( densityP, 0.0, 1.0 );
    vec2  x = p * dens;
    // (every second change of harmony, faded over the whole step, since 04.12.2026: the two mosaics of different
    // family counts were swapped within 0.6 of one change -- the whole frame rebuilt in about a second while the
    // families slide far slower; 2 jumps 6.5 on the catalogue bench with the event piece)
    float h = 0.5 * max( audioHarmAdvance, 0.0 );
    float n_a = 5.0 + 2.0 * mod( floor( h ), 5.0 ), n_b = 5.0 + 2.0 * mod( floor( h ) + 1.0, 5.0 );
    float g = smoothstep( 0.0, 1.0, fract( h ) );
    vec3  a = multigrid( x, n_a ), b = multigrid( x, n_b );
    vec3  col = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        vec3  m = j == 0 ? a : b;
        float w = j == 0 ? 1.0 - g : g;
        if ( w < 0.001 )
            continue;
        // (the shade's period and the photo offset's factor are constants the modulation may not move, since
        // 04.12.2026: m.x and m.y are a tile's whole numbers, and with 4.0 or 7.3 moved the tiles changed shade or
        // photo one after another; m also carries a distance, so the scanner took them for continuous)
        const float Levels = 4.0, OffsetK = 7.3;
        float       lvl = mod( m.x, Levels ) / ( Levels - 1.0 );
        vec2        uv = p * 0.6 + 0.5 + vec2( m.y, fract( m.y * OffsetK ) ) * 0.3;
        vec3        photo = imgLod( uv, 0.5 );
        vec3        tone = imgPalette( m.y + 0.03 * audioPhase );
        vec3 c = mix( tone * ( 0.5 + 0.6 * lvl ), photo * ( 0.6 + 0.6 * lvl ), 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) );
        float       line = 1.0 - smoothstep( 0.0, 0.06, m.z );
        // (the kick's light at 40 % since 04.12.2026: 0.4 + 0.8 kick tripled every line of the fine mosaic at once)
        c = mix( c, mix( tone, vec3( 1.0 ), 0.5 ) * ( 0.4 + 0.16 * clamp( audioKick, 0.0, 1.0 ) ),
                 line * ( 0.2 + 0.6 * clamp( linesP, 0.0, 1.0 ) ) );
        col += w * c;
    }
    finish( col );
}
