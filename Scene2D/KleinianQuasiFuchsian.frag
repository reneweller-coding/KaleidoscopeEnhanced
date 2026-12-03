#version 330 core
/*****************************************************************************\
 *                              KleinianQuasiFuchsian.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KLEINIAN QUASI-FUCHSIAN: the limit set of a Schottky group of circle inversions -- a necklace of circles whose
 *  inversions, applied again and again, nest circles within circles.
 *
 *  While all the circles stand orthogonal to one great circle, the limit set is that circle, perfectly round (the
 *  group is Fuchsian); as they are pushed off it, the limit set breaks into a fractal Jordan curve, then a dust --
 *  the deformation itself is the show.  Tiles of the photo fill the nested discs, the limit set glows.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the deformation: every change of harmony pushes the circles further off (or back), gliding
 *    audioPhase      -> the necklace turns (integrated)
 *    audioSwell      -> the circles' size (they nearly touch in loud passages)
 *    audioKick       -> the limit set flashes (light)
 *
 *  Knobs: beadsP (circles in the necklace: 4 to 8), bendP (the base deformation), photoP (photo share), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float beadsP; ///< Beads knob: circles in the necklace: 4 to 8, 0..1.
uniform float bendP;  ///< Bend knob: the base deformation, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    int   n = 4 + int( 4.99 * clamp( beadsP, 0.0, 1.0 ) );
    float fn = float( n );
    float tri = abs( fract( max( audioHarmAdvance, 0.0 ) / 6.0 ) * 2.0 - 1.0 );
    float bend = ( 0.15 + 0.6 * clamp( bendP, 0.0, 1.0 ) ) * smoothstep( 0.0, 1.0, tri );
    float spin = 0.03 * audioPhase + 0.02 * sceneTime;
    // circles orthogonal to the unit circle: centre at distance d, radius sqrt(d^2 - 1); pushed off by 'bend'
    float hseg = 3.14159265 / fn;
    float rad0 = tan( hseg ) * ( 0.92 + 0.07 * clamp( audioSwell, 0.0, 1.0 ) );
    vec2  z = p * 2.6;
    float depth = 0.0;
    vec2  last = vec2( 0.0 );
    for ( int it = 0; it < 30; ++it )
    {
        bool moved = false;
        for ( int k = 0; k < 8; ++k )
        {
            if ( k >= n )
                break;
            float a = 2.0 * hseg * float( k ) + spin;
            float dk = sqrt( 1.0 + rad0 * rad0 ) * ( 1.0 + bend * 0.35 * sin( 3.0 * a + 1.3 * float( k ) ) );
            vec2  c = dk * vec2( cos( a ), sin( a ) );
            float r = rad0 * ( 1.0 + bend * 0.25 * cos( 2.0 * a ) );
            vec2  d = z - c;
            float dd = dot( d, d );
            if ( dd < r * r )
            {
                z = c + d * ( r * r / dd ); // invert in the circle
                depth += 1.0;
                last = c;
                moved = true;
                break;
            }
        }
        if ( !moved )
            break;
    }
    float dl = depth / 30.0;
    float hue = atan( last.y, last.x ) / 6.2831853;
    vec2  uv = z * 0.25 + 0.5;
    vec3  photo = imgLod( uv, 0.5 + 2.0 * dl );
    vec3  tone = imgPalette( hue + 0.15 * depth + 0.03 * audioPhase );
    // the fundamental region dark, every generation of nested discs a step brighter in its own tone
    float gen = min( depth, 6.0 ) / 6.0;
    vec3  col = depth < 0.5
                    ? imgLod( p * 0.7 + 0.5, 2.0 ) * 0.12
                    : mix( tone * 1.3, photo * 1.2, 0.3 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.35 + 0.8 * gen );
    // the limit set: where the depth climbs fastest
    float lim = clamp( abs( dFdx( depth ) ) + abs( dFdy( depth ) ), 0.0, 3.0 ) / 3.0;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * ( lim + smoothstep( 0.3, 0.9, dl ) ) * 0.4
           * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
