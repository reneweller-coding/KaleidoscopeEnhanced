#version 330 core
/*****************************************************************************\
 *                              DiatomKaleidoField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DIATOM KALEIDO FIELD: a living field of diatoms -- the glass shells of single-celled algae, each a tiny
 *  kaleidoscope: round centric shells with striae running out from the middle in rays and rings of pores, and long
 *  pennate shells with a central rib and rows of pores along it.
 *
 *  They lie scattered across the frame turning slowly, lit like glass under a microscope; with the key the field's
 *  kind and its symmetry change.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony changes the shells' symmetry (5 to 12 rays) and the mix of kinds
 *                        (crossfaded)
 *    audioPhase      -> the shells turn (integrated)
 *    audioKick       -> the shells' rims flash (light)
 *
 *  Knobs: sizeP (the shells' size), poreP (how fine the pores), photoP (photo share), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float poreP;  ///< Pore knob: how fine the pores, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  One diatom shell: its glass in a local frame (radius 1 for centric shells).
 *
 * @param q     The point in the shell's frame. (in)
 * @param rays  The rays' symmetry. (in)
 * @param pen   1 for a long pennate shell, 0 for a round centric one. (in)
 * @param fine  How fine the pores are. (in)
 *
 * @return
 *   The glass's density (x, 0 outside) and the rim (y).
 **/
vec2 diatom( vec2 q, float rays, float pen, float fine )
{
    vec2  e = q * vec2( 1.0, mix( 1.0, 3.2, pen ) ); // the pennate shell is long and narrow
    float r = length( e );
    if ( r > 1.0 )
        return vec2( 0.0 );
    float a = atan( e.y, e.x );
    float rim = smoothstep( 0.86, 0.98, r );
    // centric: rays of pores; pennate: a central rib with rows across
    float ray_a = abs( fract( a / 6.2831853 * rays ) - 0.5 ) * 2.0;
    float ring_r = abs( fract( r * ( 5.0 + 5.0 * fine ) ) - 0.5 ) * 2.0;
    float pore_c = smoothstep( 0.55, 0.25, length( vec2( ray_a * 0.9, ring_r ) ) );
    float rows = abs( fract( q.x * ( 6.0 + 6.0 * fine ) * 1.6 ) - 0.5 ) * 2.0;
    float across = abs( fract( q.y * 3.2 * ( 4.0 + 3.0 * fine ) ) - 0.5 ) * 2.0;
    float poreP = smoothstep( 0.6, 0.25, length( vec2( rows, across ) ) );
    float rib = smoothstep( 0.08, 0.0, abs( q.y * 3.2 ) );
    float pore = mix( pore_c, max( poreP, rib ), pen );
    float glass = 0.55 + 0.45 * ( 1.0 - pore ) - 0.25 * smoothstep( 0.0, 0.2, 1.0 - r );
    return vec2( glass, rim );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.11 + 0.06 * clamp( sizeP, 0.0, 1.0 );
    float fine = clamp( poreP, 0.0, 1.0 );
    float h = max( audioHarmAdvance, 0.0 );
    float gl = smoothstep( 0.2, 0.8, fract( h ) );
    vec3  tone = imgPalette( 0.5 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 4.0 ) * 0.12 + tone * 0.04; // the dark field of the microscope
    vec2  cell = floor( p / S );
    float best_z = -1.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            vec2  hh = hash22( cc );
            vec2  c = ( cc + 0.5 + 0.5 * ( hh - 0.5 ) ) * S;
            float sz = S * ( 0.4 + 0.25 * hh.y );
            float spin = 6.2831853 * hh.x + ( hh.y - 0.5 ) * 0.04 * audioPhase + 0.05 * sceneTime * ( hh.x - 0.5 );
            vec2  q = rot2( spin ) * ( p - c ) / sz;
            vec2  g = vec2( 0.0 );
            for ( int s = 0; s < 2; ++s )
            {
                float w = s == 0 ? 1.0 - gl : gl;
                if ( w < 0.001 )
                    continue;
                float k = float( int( floor( h ) ) + s ); // (through an integer: the hashes multiply it)
                float rays = 5.0 + floor( 8.0 * hash11( k * 3.7 + 0.2 ) );
                float pen = step( 0.65 - 0.3 * hash11( k * 1.9 ), hh.y ) * 1.0;
                g += w * diatom( q, rays, pen, fine );
            }
            if ( g.x > 0.001 && hh.x > best_z )
            {
                best_z = hh.x;
                vec3 photo = imgLod( c * 0.6 + 0.5 + q * 0.03, 1.0 );
                vec3 glass = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * g.x;
                glass += mix( tone, vec3( 1.0 ), 0.6 ) * g.y * ( 0.35 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, glass, smoothstep( 0.0, 0.05, g.x ) );
            }
        }
    finish( col * 1.15 );
}
