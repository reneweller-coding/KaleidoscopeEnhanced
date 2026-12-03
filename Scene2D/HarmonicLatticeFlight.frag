#version 330 core
/*****************************************************************************\
 *                              HarmonicLatticeFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HARMONIC LATTICE FLIGHT: a flight through the lattice of just intonation -- every node a pitch reached by steps
 *  of pure fifths (3/2) along one axis, pure major thirds (5/4) along the second and harmonic sevenths (7/4) along
 *  the third, the nodes joined by rods.
 *
 *  Every node knows its pitch class; the ones the music is playing glow, so chords light up as little shapes in the
 *  lattice -- a major triad a triangle, a seventh chord a tetrahedron -- and the eye flies through the endless
 *  crystal of harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma     -> the nodes of the sounding pitch classes glow
 *    audioAdvance    -> the flight (integrated: the music's drive)
 *    audioKick       -> the glowing nodes flash (light)
 *
 *  Knobs: rodP (the rods' thickness), nodeP (the nodes' size), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float rodP;   ///< Rod knob: the rods' thickness, 0..1.
uniform float nodeP;  ///< Node knob: the nodes' size, 0..1.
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

float gPc = 0.0; ///< the pitch class of the node hit (-1: a rod)

/**  The lattice's distance: nodes at the integer points, rods along the three axes.
 *
 * @param x   The point. (in)
 * @param rn  The nodes' radius. (in)
 * @param rr  The rods' radius. (in)
 *
 * @return
 *   The distance (sets gPc).
 **/
float latticeD( vec3 x, float rn, float rr )
{
    vec3  c = floor( x + 0.5 );
    vec3  q = x - c;
    float node = length( q ) - rn;
    float rod = min( min( length( q.xy ), length( q.yz ) ), length( q.xz ) ) - rr;
    // the node's pitch class: a fifth is 7 semitones, a major third 4, a harmonic seventh about 10
    gPc = node < rod ? mod( 7.0 * c.x + 4.0 * c.y + 10.0 * c.z, 12.0 ) : -1.0;
    return min( node, rod );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float rn = 0.13 + 0.08 * clamp( nodeP, 0.0, 1.0 );
    float rr = 0.02 + 0.03 * clamp( rodP, 0.0, 1.0 );
    float s = 0.25 * sceneTime + 0.9 * audioAdvance;
    // the eye flies through the cells' middles, where no node or rod comes nearer than half a cell
    vec3  dir_f = vec3( 1.0, 0.0, 0.0 );
    vec3  ro = vec3( s, 0.5 + 0.15 * sin( 0.37 * s ), 0.5 + 0.15 * cos( 0.29 * s ) );
    float ya = 0.5 * sin( 0.03 * sceneTime ), pa = 0.3 * sin( 0.023 * sceneTime );
    vec3  fw = normalize( dir_f + vec3( sin( ya ), sin( pa ), 0.0 ) * 0.6 );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.3 + rt * p.x + up * p.y );
    float side = latticeD( ro, rn, rr ) < 0.0 ? -1.0 : 1.0;
    float t = 0.0, glow = 0.0;
    bool  hit = false;
    vec3  glow_c = vec3( 0.0 );
    for ( int i = 0; i < 100; ++i )
    {
        vec3  x = ro + rd * t;
        float d = side * latticeD( x, rn, rr );
        if ( gPc >= 0.0 )
        {
            float lit = clamp( audioChroma[int( gPc )], 0.0, 1.0 );
            glow_c += imgPalette( gPc / 12.0 + 0.03 * audioPhase ) * exp( -max( d, 0.0 ) * 12.0 ) * lit * 0.03
                      * exp( -0.1 * t );
        }
        if ( d < 0.001 * ( 1.0 + t ) )
        {
            hit = true;
            break;
        }
        t += d;
        if ( t > 20.0 )
            break;
    }
    vec3 tone = imgPalette( 0.45 + 0.03 * audioPhase );
    vec3 col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1 + tone * 0.03;
    if ( hit )
    {
        vec3  x = ro + rd * t;
        float pc = gPc;
        vec2  e = vec2( 0.002, 0.0 );
        vec3  n = normalize( vec3( latticeD( x + e.xyy, rn, rr ) - latticeD( x - e.xyy, rn, rr ),
                                   latticeD( x + e.yxy, rn, rr ) - latticeD( x - e.yxy, rn, rr ),
                                   latticeD( x + e.yyx, rn, rr ) - latticeD( x - e.yyx, rn, rr ) ) );
        float diff = 0.35 + 0.65 * max( -side * dot( n, rd ), 0.0 );
        vec3  c;
        if ( pc >= 0.0 )
        {
            float lit = clamp( audioChroma[int( pc )], 0.0, 1.0 );
            vec3  tn = imgPalette( pc / 12.0 + 0.03 * audioPhase );
            vec3  photo = imgLod( vec2( pc / 12.0, 0.5 ) + n.xy * 0.25, 1.0 );
            c = mix( tn * 1.2, photo * 1.4, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * diff * ( 0.3 + 1.3 * lit )
                + mix( tn, vec3( 1.0 ), 0.5 ) * lit * lit * 0.4 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
        }
        else
        {
            c = imgLod( x.xy * 0.05 + x.z * 0.03, 1.5 ) * diff * 0.5;
        }
        col = mix( col, c, exp( -0.09 * max( t - 1.5, 0.0 ) ) );
    }
    col += glow_c;
    finish( col );
}
