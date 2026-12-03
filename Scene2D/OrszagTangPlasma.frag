#version 330 core
/*****************************************************************************\
 *                              OrszagTangPlasma.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ORSZAG-TANG PLASMA: the look of the Orszag-Tang vortex of magnetohydrodynamics -- magnetic field lines crowded
 *  together by the flow into thin current sheets, which tear into chains of plasmoids, little magnetic islands that
 *  drift along the sheets.
 *
 *  The field lines are drawn as fine glowing contours; the photo streams along them (smeared along the field), and
 *  the current sheets blaze.  A periodic field: it wraps without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness  -> the resistivity: rough music thickens the sheets and breeds more plasmoids
 *    audioAdvance    -> the flow that bends the field moves on (integrated)
 *    audioKick       -> the sheets flare where they tear (light, local)
 *    audioPhase      -> the palette turns (integrated)
 *
 *  Knobs: linesP (field-line density), sheetP (how bright the sheets are), streamP (how far the photo streams),
 *  hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float linesP;  ///< Lines knob: field-line density, 0..1.
uniform float sheetP;  ///< Sheet knob: how bright the sheets are, 0..1.
uniform float streamP; ///< Stream knob: how far the photo streams, 0..1.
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

/**  The magnetic potential A: the Orszag-Tang field, bent by a slowly moving flow, with plasmoid chains.
 *
 * @param x  The point (the period is 2 pi). (in)
 *
 * @return
 *   A at the point.
 **/
float potential( vec2 x )
{
    float t = 0.05 * sceneTime + 0.01 * audioAdvance;
    vec2  w = x
              + 0.55
                    * vec2( sin( x.y + t ) + 0.3 * sin( 2.0 * x.y - 1.3 * t ),
                            sin( x.x - 0.8 * t ) + 0.3 * sin( 2.0 * x.x + t ) );
    float A = 0.5 * cos( 2.0 * w.x ) + cos( w.y );
    float isl = 0.12 + 0.12 * clamp( audioRoughness, 0.0, 1.0 );
    A += isl * cos( 6.0 * w.x + 2.0 * t ) * cos( 3.0 * w.y - t );
    return A;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  x = p * 6.2831853 * 0.75 + vec2( 1.0, 0.5 );
    float e = 0.004;
    float A = potential( x );
    float ax = potential( x + vec2( e, 0.0 ) ), ay = potential( x + vec2( 0.0, e ) );
    float bx = potential( x - vec2( e, 0.0 ) ), by = potential( x - vec2( 0.0, e ) );
    vec2  g = vec2( ax - bx, ay - by ) / ( 2.0 * e );
    float J = -( ax + bx + ay + by - 4.0 * A ) / ( e * e ); // the current: minus the Laplacian of A
    vec2  B = vec2( g.y, -g.x );                            // the field runs along the contours of A
    vec2  dir = B / max( length( B ), 1e-3 );
    // the photo smeared along the field lines
    vec3  photo = vec3( 0.0 );
    float sl = 0.0015 + 0.005 * clamp( streamP, 0.0, 1.0 );
    vec2  uv = p * 0.75 + 0.5;
    for ( int i = -3; i <= 3; ++i )
        photo += imgLod( uv + dir * float( i ) * sl, 0.3 );
    photo /= 7.0;
    // the field lines: contours of A
    float dens = 8.0 + 14.0 * clamp( linesP, 0.0, 1.0 );
    float fl = abs( fract( A * dens ) - 0.5 ) / max( length( g ) * dens * 0.004, 1e-3 );
    float line = 1.0 - smoothstep( 0.5, 1.5, fl );
    float sheet = smoothstep( 4.0, 14.0, abs( J ) ) * ( 0.3 + 0.7 * clamp( sheetP, 0.0, 1.0 ) );
    vec3  tone = imgPalette( 0.1 + 0.05 * A + 0.03 * audioPhase );
    // the plasma: dark between the lines, the photo lit along them, the sheets blazing
    vec3 col = photo * ( 0.3 + 0.9 * line );
    col += mix( tone, vec3( 1.0 ), 0.4 ) * line * 0.25;
    col = mix( col, mix( tone, vec3( 1.0, 0.85, 0.7 ), 0.5 ) * 1.6,
               sheet * ( 0.6 + 0.4 * clamp( audioKick, 0.0, 1.0 ) ) );
    finish( col );
}
