#version 330 core
/*****************************************************************************\
 *                              SpiderwebTessellation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPIDERWEB TESSELLATION: a spider web as a tiling -- spokes from a centre and rings of straight threads between
 *  them, each ring a fixed factor wider than the last, so the web is self-similar: zooming by that factor gives the
 *  same web again.
 *
 *  It zooms endlessly into its own centre (or out of it), the cells between the threads holding cuts of the photo,
 *  the threads glistening.  Mirrored copies of the web fill the frame's corners.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony changes the number of spokes (crossfaded)
 *    audioAdvance    -> the zoom (integrated: the web streams toward its centre)
 *    audioKick       -> the threads glisten (light)
 *
 *  Knobs: spokesP (the base number of spokes), ringP (the ring factor), threadP (thread width), hueP.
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

uniform float spokesP; ///< Spokes knob: the base number of spokes, 0..1.
uniform float ringP;   ///< Ring knob, 0..1.
uniform float threadP; ///< Thread knob: thread width, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The web at a point: which cell, and the distance to the nearest thread.
 *
 * @param p  The point (centred on the web). (in)
 * @param n  The number of spokes. (in)
 * @param q  The ring factor. (in)
 * @param z  The zoom (in rings, fractional). (in)
 *
 * @return
 *   Ring index (x), spoke index (y), distance to a thread (z).
 **/
vec3 web( vec2 p, float n, float q, float z )
{
    float a = atan( p.y, p.x ), r = length( p );
    float sec = 6.2831853 / n;
    float k = floor( a / sec );
    float am = a - ( k + 0.5 ) * sec; // the angle within the sector, centred
    // the ring threads are straight chords between the spokes: the radius along the sector's bisector
    float rr = r * cos( am ) / cos( 0.5 * sec );
    float lr = log( max( rr, 1e-4 ) ) / log( q ) + z;
    float ring = floor( lr );
    float d_ring = min( fract( lr ), 1.0 - fract( lr ) ) * rr * log( q );
    float d_spoke = abs( abs( am ) - 0.5 * sec ) * r;
    return vec3( ring, mod( k, n ), min( d_ring, d_spoke ) ); // (with an odd number of spokes the angle's jump lies
                                                              // inside a cell)
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = max( audioHarmAdvance, 0.0 );
    float base = 6.0 + floor( 6.0 * clamp( spokesP, 0.0, 0.999 ) );
    float n_a = base + 2.0 * mod( floor( h ), 3.0 ), n_b = base + 2.0 * mod( floor( h ) + 1.0, 3.0 );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    float q = 1.3 + 0.4 * clamp( ringP, 0.0, 1.0 );
    float z = 0.08 * sceneTime + 0.01 * audioAdvance;
    float tw = 0.002 + 0.004 * clamp( threadP, 0.0, 1.0 );
    vec3  col = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        float n = j == 0 ? n_a : n_b;
        float w = j == 0 ? 1.0 - g : g;
        if ( w < 0.001 )
            continue;
        vec3  c = web( p, n, q, z );
        float hh = hash21( vec2( mod( c.x, 7.0 ), c.y ) );
        vec2  uv = p * 0.6 + 0.5 + vec2( hh, fract( hh * 3.7 ) ) * 0.25;
        vec3  photo = imgLod( uv, 0.5 );
        vec3  tone = imgPalette( hh + 0.03 * audioPhase );
        vec3  cc = mix( photo, photo * tone * 1.6, 0.3 ) * ( 0.6 + 0.5 * hh );
        float thread = 1.0 - smoothstep( tw * 0.5, tw * 1.5, c.z );
        cc = mix( cc, mix( tone, vec3( 1.0 ), 0.6 ) * ( 0.6 + 0.8 * clamp( audioKick, 0.0, 1.0 ) ), thread );
        col += w * cc;
    }
    finish( col );
}
