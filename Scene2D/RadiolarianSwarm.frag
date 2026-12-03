#version 330 core
/*****************************************************************************\
 *                              RadiolarianSwarm.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RADIOLARIAN SWARM: a field of radiolarian skeletons drifting in the deep -- glassy lattice spheres, their shells
 *  pierced by rings of pores like a geodesic dome, long spines standing out from them, each turning slowly on its
 *  own axis.
 *
 *  They hang at different depths, the far ones small and dim and soft, the near ones large and crisp; through the
 *  pores of the front of each shell the back of it shows.  The photo colours the glass.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the skeletons turn (integrated)
 *    audioAdvance    -> the swarm drifts past (integrated)
 *    audioKick       -> the spines' tips flash (light)
 *
 *  Knobs: poresP (how many pores), spinesP (how long the spines), photoP (photo share), hueP.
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

uniform float poresP;  ///< Pores knob: how many pores, 0..1.
uniform float spinesP; ///< Spines knob: how long the spines, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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

/**  The nearest and the second-nearest of N points spread evenly on the sphere (a Fibonacci sphere).
 *
 * @param n  The direction (unit). (in)
 * @param N  The points. (in)
 *
 * @return
 *   The nearest distance (x), the second-nearest (y), the nearest point's index (z).
 **/
vec3 fibNearest( vec3 n, float N )
{
    float best = 1e9, second = 1e9, bi = 0.0;
    for ( int i = 0; i < 48; ++i )
    {
        if ( float( i ) >= N )
            break;
        float fi = float( i ) + 0.5;
        float z = 1.0 - 2.0 * fi / N, rr = sqrt( max( 1.0 - z * z, 0.0 ) );
        float ph = 2.3999632 * fi;
        vec3  c = vec3( rr * cos( ph ), rr * sin( ph ), z );
        float d = length( n - c );
        if ( d < best )
        {
            second = best;
            best = d;
            bi = float( i );
        }
        else if ( d < second )
            second = d;
    }
    return vec3( best, second, bi );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float N = floor( 18.0 + 30.0 * clamp( poresP, 0.0, 1.0 ) );
    float spine_l = 0.3 + 0.5 * clamp( spinesP, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.55 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.08 + tone * 0.05;
    // three depth layers, the far first
    for ( int layer = 0; layer < 3; ++layer )
    {
        float fl = float( layer );
        float S = 0.24 + 0.16 * fl; // the near ones larger
        float fog = 0.35 + 0.32 * fl;
        vec2  drift = vec2( 0.02 + 0.015 * fl, 0.006 ) * ( sceneTime + 3.0 * audioAdvance );
        vec2  q = p + drift + fl * vec2( 0.37, 0.71 );
        vec2  cell = floor( q / S );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 cc = cell + vec2( float( i ), float( j ) );
                vec2 hh = hash22( cc + fl * 11.0 );
                if ( hh.x < 0.35 )
                    continue; // not every cell holds one
                vec2  c = ( cc + 0.5 + 0.4 * ( hh - 0.5 ) ) * S;
                float R = S * ( 0.22 + 0.1 * hh.y );
                vec2  d = ( q - c ) / R;
                float r2 = dot( d, d );
                mat2  rot = rot2( 0.02 * audioPhase * ( hh.y - 0.4 ) + 6.2831853 * hh.x );
                // the spines: rays out of the shell at a few of the points
                float spine = 0.0;
                for ( int s = 0; s < 6; ++s )
                {
                    float a = 6.2831853 * ( float( s ) + hh.y ) / 6.0 + 0.03 * audioPhase * ( hh.x - 0.5 )
                              + 0.05 * sceneTime * ( hh.y - 0.5 );
                    vec2  dir = vec2( cos( a ), sin( a ) );
                    float along = dot( d, dir ), acr = abs( dot( d, vec2( -dir.y, dir.x ) ) );
                    float len = 1.0 + spine_l * ( 0.6 + 0.8 * hash11( hh.x * 9.0 + float( s ) ) );
                    spine = max( spine, smoothstep( 0.05, 0.0, acr - 0.03 * ( len - along ) )
                                            * smoothstep( 0.85, 0.95, along ) * smoothstep( len, len - 0.05, along ) );
                }
                if ( r2 > 1.0 && spine < 0.01 )
                    continue;
                vec3 cg = mix( tone * 1.2, imgLod( c * 0.5 + 0.5, 1.5 ) * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
                if ( r2 <= 1.0 )
                {
                    float z = sqrt( 1.0 - r2 );
                    vec3  nf = vec3( d, z ), nb = vec3( d, -z );
                    nf.xy = rot * nf.xy;
                    nb.xy = rot * nb.xy;
                    vec3  f1 = fibNearest( nf, N ), f2 = fibNearest( nb, N );
                    float bar_f = smoothstep( 0.06, 0.02, f1.y - f1.x ); // the lattice between the pores
                    float bar_b = smoothstep( 0.06, 0.02, f2.y - f2.x );
                    float glass_f = bar_f * ( 0.55 + 0.45 * z ), glass_b = bar_b * 0.45;
                    vec3  g = cg * max( glass_f, glass_b * ( 1.0 - glass_f ) ) + cg * pow( 1.0 - z, 3.0 ) * 0.6;
                    col = mix( col, g * fog,
                               clamp( max( glass_f, glass_b * 0.6 ) + pow( 1.0 - z, 3.0 ) * 0.5, 0.0, 1.0 ) );
                }
                vec3 sc = mix( cg, vec3( 1.0 ), 0.4 ) * ( 0.8 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, sc * fog, spine * 0.9 );
            }
    }
    finish( col * 1.15 );
}
