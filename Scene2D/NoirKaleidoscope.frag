#version 330 core
/*****************************************************************************\
 *                              NoirKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NOIR KALEIDOSCOPE: the turning kaleidoscope of the photograph, printed as a silver-gelatin image -- deep blacks,
 *  cold silver highlights, the photo's texture raised into a relief by a raking light whose direction slowly turns,
 *  and a broad beam that sweeps across the field as if a lamp were carried past; outside the beam the pattern sinks
 *  into darkness.
 *
 *  The kaleidoscope never stops turning (the trick of the original Kaleidoscope scene), endless and mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the beam travels (integrated, jump-free)
 *    audioPhase      -> the kaleidoscope turns (integrated)
 *    audioSpread     -> the beam widens
 *    audioRoughness  -> the relief deepens (finer texture raised)
 *    audioMode       -> silver cold in minor, warm platinum in major (slow blend)
 *    audioHarmChange -> the raking light swings round (slow envelope)
 *    audioBass       -> the light's strength (light)
 *
 *  Knobs: sidesP (mirror wedges, set per activation), reliefP (relief against
 *  plain print), beamP (how dark it is outside the beam), zoomP (scale), hueP (tint).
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
uniform float audioSpread;     ///< Spectral spread, 0..1.
uniform float audioRoughness;  ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;       ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHarmChange; ///< Harmonic change (chord change) envelope, 0..1.
uniform float audioBass;       ///< Bass band level, 0..1.

uniform float sidesP;  ///< Sides knob: mirror wedges, set per activation, 0..1.
uniform float reliefP; ///< Relief knob, 0..1.
uniform float beamP;   ///< Beam knob: how dark it is outside the beam, 0..1.
uniform float zoomP;   ///< Zoom knob, 0..1.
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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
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
    float bass = clamp( audioBass, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float sides = 2.0 * floor( 3.0 + 3.0 * clamp( sidesP, 0.0, 1.0 ) ); // 6..12 wedges, set per activation
    vec2  uv = p * ( 0.8 + 0.7 * clamp( zoomP, 0.0, 1.0 ) ) + 0.5;
    vec2  k = kaleidoUV( uv, sides );
    // The print: the kaleidoscoped photo in silver tones, blacks crushed, printed to the photo's own exposure: its mean
    // brightness sets the paper grade (a dark photo still prints).
    float l = luma( imgLod( k, 1.2 ) );
    float m = luma( imgLod( vec2( 0.5 ), 9.0 ) );
    float tone = pow( smoothstep( 0.35 * m, min( 1.9 * m + 0.08, 1.0 ), l ), 1.4 );
    // Relief: the photo's texture raised by a raking light that slowly turns.
    float la = 0.7 + 0.017 * sceneTime + 1.2 * clamp( audioHarmChange, 0.0, 1.0 ) * 0.3;
    vec2  ld = vec2( cos( la ), sin( la ) );
    float lod = mix( 3.0, 1.5, rough );
    vec2  e = vec2( exp2( lod ) / 1024.0 + 0.001, 0.0 );
    vec2  g = vec2(
        luma( imgLod( kaleidoUV( uv + e.xy, sides ), lod ) ) - luma( imgLod( kaleidoUV( uv - e.xy, sides ), lod ) ),
        luma( imgLod( kaleidoUV( uv + e.yx, sides ), lod ) ) - luma( imgLod( kaleidoUV( uv - e.yx, sides ), lod ) ) );
    float relief = clamp( 0.5 + 6.0 * dot( g, ld ), 0.0, 1.0 );
    float print = mix( tone, tone * ( 0.35 + 1.3 * relief ), clamp( reliefP, 0.0, 1.0 ) );
    // The beam: a broad band of light sweeping across, its direction turning slowly.
    float ba = 0.3 + 0.011 * sceneTime;
    vec2  bn = vec2( cos( ba ), sin( ba ) );
    float off = 0.45 * sin( 0.05 * sceneTime + 0.12 * audioAdvance );
    float width = 0.22 + 0.25 * clamp( audioSpread, 0.0, 1.0 );
    float beam = exp( -pow( ( dot( p, bn ) - off ) / width, 2.0 ) );
    float outside = 0.04 + 0.22 * ( 1.0 - clamp( beamP, 0.0, 1.0 ) );
    float light = mix( outside, 1.0, beam ) * ( 0.75 + 0.6 * bass );
    vec3  silver = mix( vec3( 0.82, 0.88, 1.0 ), vec3( 1.0, 0.92, 0.80 ), clamp( audioMode, 0.0, 1.0 ) );
    silver = mix( silver, hsv2rgb( vec3( hueP, 0.3, 1.0 ) ), 0.1 );
    vec3 col = silver * print * light * 1.6;
    finish( col );
}
