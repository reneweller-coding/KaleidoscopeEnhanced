#version 330 core
/*****************************************************************************\
 *                              FaradayQuasipattern.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FARADAY QUASIPATTERN: Faraday waves on a shaken liquid, driven at two frequencies so the surface takes an
 *  eight-, ten- or twelve-fold quasipattern -- never repeating, rotationally symmetric, rosettes within rosettes.
 *
 *  The surface rises and falls with the beat; the photo below it is refracted by every slope and gathered into
 *  bright caustic lines where the surface curves.  An endless field without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each section moves to another symmetry (8, 10 or 12 waves; crossfaded over four seconds)
 *    audioBass       -> the wave height
 *    audioBarPhase   -> the surface's rise and fall (twice a bar, continuous)
 *    audioPhase      -> the pattern turns (integrated)
 *    audioKick       -> the caustics flash (light)
 *
 *  Knobs: foldP (the first symmetry), waveP (the wavelength), depthP (how strongly the surface refracts), hueP.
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
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;    ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float foldP;  ///< Fold knob, 0..1.
uniform float waveP;  ///< Wave knob.
uniform float depthP; ///< Depth knob, 0..1.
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

/**  The surface height of a quasipattern of n plane waves at a point.
 *
 * @param x  The point (screen units). (in)
 * @param n  The number of waves (the symmetry). (in)
 * @param k  The wavenumber. (in)
 *
 * @return
 *   The height, about -1..1.
 **/
float quasi( vec2 x, float n, float k )
{
    float s = 0.0;
    float rot = 0.05 * audioPhase + 0.004 * sceneTime;
    for ( int i = 0; i < 12; ++i )
    {
        if ( float( i ) >= n )
            break;
        float a = 3.14159265 * float( i ) / n + rot;
        s += cos( k * dot( x, vec2( cos( a ), sin( a ) ) ) + 0.3 * sin( 0.05 * sceneTime + float( i ) ) );
    }
    return s / n * 2.0;
}
/**  The symmetry of a section: 8, 10 or 12 waves.
 *
 * @param k  The section's index (with the knob). (in)
 *
 * @return
 *   The number of waves.
 **/
float foldOf( float k )
{
    float m = mod( k, 3.0 );
    return m < 0.5 ? 8.0 : ( m < 1.5 ? 10.0 : 12.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float k = 6.2831853 / ( 0.045 + 0.05 * clamp( waveP, 0.0, 1.0 ) );
    float k0 = floor( clamp( foldP, 0.0, 0.999 ) * 3.0 ) + max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float n_now = foldOf( k0 ), n_before = foldOf( k0 - max( audioSectionId, 0.0 ) + max( audioSectionPrev, 0.0 ) );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    float amp = ( 0.5 + 0.8 * clamp( audioBassSlow, 0.0, 1.0 ) ) * sin( 6.2831853 * 2.0 * audioBarPhase + 0.7 );
    float e = 0.002;
    vec3  h = vec3( 0.0 ); // height and its two slopes
    for ( int j = 0; j < 3; ++j )
    {
        vec2  x = p + ( j == 1 ? vec2( e, 0.0 ) : ( j == 2 ? vec2( 0.0, e ) : vec2( 0.0 ) ) );
        float v = m > 0.999 ? quasi( x, n_now, k ) : mix( quasi( x, n_before, k ), quasi( x, n_now, k ), m );
        h[j] = v * amp;
    }
    vec2 grad = vec2( h.y - h.x, h.z - h.x ) / e;
    // the photo below, refracted by the slope; the caustics where the surface curves most
    float depth = 0.0008 + 0.0025 * clamp( depthP, 0.0, 1.0 );
    vec2  uv = p * 0.75 + 0.5 + grad * depth + 0.004 * sceneTime * vec2( 1.0, 0.4 );
    vec3  photo = imgLod( uv, 0.4 );
    float caus = smoothstep( 0.55, 1.0, h.x / max( abs( amp ), 0.2 ) );
    vec3  tone = imgPalette( 0.4 + 0.1 * h.x + 0.03 * audioPhase );
    vec3  col = photo * ( 0.7 + 0.3 * h.x )
                + mix( tone, vec3( 1.0 ), 0.5 ) * caus * ( 0.25 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
