#version 330 core
/*****************************************************************************\
 *                              CoherentSpeckleBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COHERENT SPECKLE BLOOM: laser speckle -- coherent light scattered by a rough surface interferes into a granular
 *  field of bright and dark specks; as the light grows more ordered, the specks gather into blooms: rings and
 *  petals of interference from a few strong directions.
 *
 *  The field breathes between random grain and ordered rosettes; the specks carry the photo's colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the coherence: loud passages order the speckle into blooms
 *    audioPhase      -> the scatterers drift: the speckle boils (integrated)
 *    audioKick       -> the brightest specks flash (light)
 *
 *  Knobs: grainP (speckle size), petalsP (petals in a bloom), photoP (photo share), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float grainP;  ///< Grain knob: speckle size, 0..1.
uniform float petalsP; ///< Petals knob: petals in a bloom, 0..1.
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
    float k = 60.0 + 80.0 * ( 1.0 - clamp( grainP, 0.0, 1.0 ) );
    float t = 0.05 * audioPhase + 0.08 * sceneTime;
    // random scattering: many waves, random directions and phases, drifting slowly
    vec2 ran = vec2( 0.0 );
    for ( int i = 0; i < 20; ++i )
    {
        float fi = float( i );
        float a = 6.2831853 * hash11( fi * 1.7 + 0.3 ) + 0.2 * sin( t * ( 0.5 + hash11( fi ) ) + fi );
        float ph = k * dot( p, vec2( cos( a ), sin( a ) ) ) + 6.2831853 * hash11( fi * 4.1 )
                   + t * ( 1.0 + hash11( fi * 2.3 ) );
        ran += vec2( cos( ph ), sin( ph ) );
    }
    // ordered light: a few strong directions, evenly spread, forming rosettes
    float np = 3.0 + floor( 5.0 * clamp( petalsP, 0.0, 1.0 ) );
    vec2  ord = vec2( 0.0 );
    for ( int i = 0; i < 8; ++i )
    {
        if ( float( i ) >= np )
            break;
        float a = 3.14159265 * float( i ) / np + 0.02 * sceneTime;
        float ph = k * 0.6 * dot( p, vec2( cos( a ), sin( a ) ) );
        ord += vec2( cos( ph ), sin( ph ) ) * 2.0;
    }
    float coh = smoothstep( 0.1, 0.9, clamp( audioSwell, 0.0, 1.0 ) );
    vec2  f = mix( ran / 4.5, ord / np * 2.0, coh );
    float I = dot( f, f );
    float lit = 1.0 - exp( -I * 0.6 );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.8 );
    vec3  tone = imgPalette( atan( f.y, f.x ) / 6.2831853 + 0.03 * audioPhase );
    vec3  col = photo * 0.08 + mix( tone * 1.3, photo * 1.6, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.85, 1.0, lit ) * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
