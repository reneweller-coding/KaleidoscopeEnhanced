#version 330 core
/*****************************************************************************\
 *                              StandingWaveMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STANDING WAVE MOSAIC: standing waves from four to twelve directions superposed -- with four, a square lattice;
 *  with six, hexagons; with five, eight, ten or twelve, quasicrystal mosaics, never repeating, full of rosettes and
 *  stars.
 *
 *  The field's levels are cut into flat tiles of colour like a mosaic, each tile a cut of the photo, its grout the
 *  nodal lines; the waves pulse, so the tiles grow and shrink.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony changes the number of directions (4 .. 12, crossfaded)
 *    audioBeatPhase  -> the pulsation (continuous)
 *    audioPhase      -> the mosaic turns (integrated)
 *    audioKick       -> the grout flashes (light)
 *
 *  Knobs: waveP (the wavelength), levelsP (tile levels), photoP (photo share), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.

uniform float waveP;   ///< Wave knob.
uniform float levelsP; ///< Levels knob: tile levels, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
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

/**  Standing waves from n directions, superposed.
 *
 * @param x  The point. (in)
 * @param n  The number of directions. (in)
 * @param k  The wavenumber. (in)
 *
 * @return
 *   The field, about -1..1.
 **/
float standing( vec2 x, float n, float k )
{
    float s = 0.0;
    float rot = 0.04 * audioPhase + 0.003 * sceneTime;
    for ( int i = 0; i < 12; ++i )
    {
        if ( float( i ) >= n )
            break;
        float a = 3.14159265 * float( i ) / n + rot;
        s += cos( k * dot( x, vec2( cos( a ), sin( a ) ) ) );
    }
    return s / n * 2.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = max( audioHarmAdvance, 0.0 );
    float n_a = 4.0 + mod( floor( h ) * 3.0, 9.0 ), n_b = 4.0 + mod( ( floor( h ) + 1.0 ) * 3.0, 9.0 );
    float g = smoothstep( 0.2, 0.8, fract( h ) );
    float k = 6.2831853 / ( 0.06 + 0.08 * clamp( waveP, 0.0, 1.0 ) );
    float pulse = 0.8 + 0.2 * cos( 6.2831853 * audioBeatPhase );
    float f = mix( standing( p, n_a, k ), standing( p, n_b, k ), g ) * pulse;
    float levels = 3.0 + 4.0 * clamp( levelsP, 0.0, 1.0 );
    float lv = floor( ( f * 0.5 + 0.5 ) * levels );
    float within = fract( ( f * 0.5 + 0.5 ) * levels );
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.23, 0.41 ) * lv;
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( lv / levels + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.3, photo * 1.2, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) )
                * ( 0.5 + 0.5 * lv / levels + 0.2 );
    float grout = 1.0 - smoothstep( 0.0, 0.08, min( within, 1.0 - within ) );
    col = mix( col, mix( tone, vec3( 1.0 ), 0.5 ) * ( 0.4 + 0.8 * clamp( audioKick, 0.0, 1.0 ) ), grout * 0.6 );
    finish( col );
}
