#version 330 core
/*****************************************************************************\
 *                              KotekanInterlockLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KOTEKAN INTERLOCK LATTICE: the kotekan of the gamelan: two voices play interlocking patterns that together give
 *  a whole that neither has alone; the picture is a chessboard of two lattices that interlock into a dense photo
 *  when both are lit.
 *
 *  Each voice has every second cell, and their lights alternate by the phrase; where both are on, the photo is
 *  complete, where one is on, only its half stands.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the interlocking (which voice is lit) over the phrase (periodic)
 *    audioSwell     -> the density: how long both are lit together
 *
 *  Knobs: sizeP (the cell size), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  fc = gl_FragCoord.xy;
    float px = resolution.y / 270.0;
    float cb = 8.0 + 14.0 * clamp( sizeP, 0.0, 1.0 );
    float C = cb * px;
    vec2  ci = floor( fc / C );
    vec2  f = fract( fc / C );
    float par = mod( ci.x + ci.y, 2.0 );
    float ph = 6.2831853 * audioPhrasePos;
    float dens = 0.1 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
    // The two halves of the lattice hand the light over as a sine over the phrase.  Through smoothstep( -dens, dens
    // + 0.3, sin ) half of all cells went dark and the other half lit within a second at every crossing (11 jumps
    // in 21 s on the catalogue bench, 03.12.2026); the swell sets how deep the dark half goes.
    float a = mix( 0.5, 0.5 + 0.5 * sin( ph ), 0.6 + 0.6 * dens );
    float b = mix( 0.5, 0.5 - 0.5 * sin( ph ), 0.6 + 0.6 * dens );
    float lit = par < 0.5 ? a : b;
    vec2  uvp = ( fc - 0.5 * resolution ) / resolution.y * 0.85 + 0.5;
    vec3  c = imgLod( uvp, 0.4 );
    vec3  dim = imgLod( uvp, 2.5 ) * 0.12;
    float edge = smoothstep( 0.0, 0.05, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) );
    float inner = mix( 0.55, 1.0, edge );
    finish( ( dim + c * lit * inner ) * 1.15 );
}
