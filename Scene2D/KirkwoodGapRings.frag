#version 330 core
/*****************************************************************************\
 *                              KirkwoodGapRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KIRKWOOD GAP RINGS: Kirkwood gaps: orbital resonances with Jupiter empty bands in the asteroid belt; the picture
 *  shows concentric rings of photo in which gaps stand at the simple ratios.
 *
 *  Rings of dust dots, density following the photo, turn at Kepler speeds (the inner ones faster); the gaps lie
 *  where the orbit is in 3:1, 5:2, 7:3 and 2:1 with the planet that circles at the edge.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the gaps wander slightly with the ratios of the key (integrated)
 *    audioAdvance     -> the rings turn at Kepler speeds (integrated)
 *
 *  Knobs: sizeP (the width of the gaps), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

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
    float r = length( p ) + 1e-4;
    float a = atan( p.y, p.x );
    float aj = 0.6;
    float rj = 0.5;
    float w = 0.012 + 0.02 * clamp( sizeP, 0.0, 1.0 );
    float wob = 1.0 + 0.015 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    float gap = 0.0;
    float rat[5];
    rat[0] = 0.4807;
    rat[1] = 0.5428;
    rat[2] = 0.6266;
    rat[3] = 0.6300;
    rat[4] = 0.7937;
    float rr[4];
    for ( int k = 0; k < 4; ++k )
    {
        float kk = k == 0 ? 0.4807 : ( k == 1 ? 0.5848 : ( k == 2 ? 0.6933 : 0.6300 ) );
        float rk = rj * kk * 0.0 + 0.5 * ( 0.18 + 0.2 * float( k ) ) * wob;
        gap += exp( -pow( ( r - rk * ( 1.0 + 0.0 ) ) / w, 2.0 ) );
    }
    float wk = 0.03 * audioAdvance + 0.04 * sceneTime;
    // (each ring of cells turns rigidly, at the pace of its middle, since 04.12.2026: at the pace of every radius the
    // cells of a ring 0.008 wide sheared apart without end -- some 8 radians across a ring after ten minutes, the
    // grains broken into slivers that shimmered; the rings still slide past one another as Kepler has them)
    float cell_r = floor( r / 0.008 );
    float rc = ( cell_r + 0.5 ) * 0.008;
    float om = mod( 3.0 * wk / pow( rc + 0.1, 1.5 ), 6.2831853 );
    float count = floor( rc * 900.0 + 0.5 ); // a whole number of grains to every ring
    float cell_a = floor( ( a + om ) / 6.2831853 * count );
    float h = hash21( vec2( mod( cell_a, count ), cell_r ) );
    float cx = ( cell_a + 0.5 ) / count * 6.2831853 - om;
    vec2  pc = ( cell_r + 0.5 ) * 0.008 * vec2( cos( cx ), sin( cx ) );
    vec3  c = imgLod( pc * 0.85 + 0.5, 1.0 );
    c = mix( vec3( luma( c ) ), c, 1.4 );
    float dens = ( 1.0 - clamp( gap, 0.0, 1.0 ) ) * ( 0.35 + 0.65 * luma( c ) ) * smoothstep( 0.1, 0.16, r )
                 * smoothstep( 0.55, 0.48, r );
    float dot_ = smoothstep( h - 0.05, h + 0.05, dens * 0.85 );
    vec3  col = c * dot_ * 1.6;
    vec2  jp = rj * vec2( cos( aj + 0.01 * audioAdvance ), sin( aj + 0.01 * audioAdvance ) );
    col += vec3( 1.0, 0.85, 0.6 ) * exp( -dot( p - jp, p - jp ) / 0.0008 );
    col += imgLod( p * 0.85 + 0.5, 3.0 ) * 0.1;
    finish( col );
}
