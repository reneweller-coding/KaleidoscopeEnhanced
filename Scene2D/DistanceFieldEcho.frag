#version 330 core
/*****************************************************************************\
 *                              DistanceFieldEcho.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DISTANCE FIELD ECHO: rings of echo running outward from the photo's own brightness steps -- every level of
 *  brightness is a contour, the distance from it a field, and waves travel out along that field from each contour,
 *  one wavelength per beat.
 *
 *  The waves do not draw lines: they push the photo to and fro, so the picture ripples outward from all its edges
 *  at once, like rings on water from every shape in it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the rings run out one wavelength per beat (continuous across the beats)
 *    audioSwell      -> how far the rings push the picture
 *    audioAdvance    -> the photo drifts (integrated)
 *
 *  Knobs: levelsP (how many brightness steps send rings), waveP (the rings' spacing), photoP (photo share), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float levelsP; ///< Levels knob: how many brightness steps send rings, 0..1.
uniform float waveP;   ///< Wave knob.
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
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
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
    vec2  drift = 0.04 * vec2( sin( 0.016 * sceneTime + 0.01 * audioAdvance ), cos( 0.013 * sceneTime ) );
    vec2  uv = p * 0.5 + 0.5 + drift;
    float n = 3.0 + 5.0 * clamp( levelsP, 0.0, 1.0 );
    float L = luma( imgLod( uv, 3.0 ) );
    vec2  gr = texGrad( uv, 3.0 );
    float gl = max( length( gr ), 0.3 );
    float lv = ( floor( L * n ) + 0.5 ) / n;
    float d = abs( L - lv ) / gl; // the distance to the nearest brightness step (first order)
    float wl = 0.012 + 0.02 * clamp( waveP, 0.0, 1.0 );
    float ph = 6.2831853 * ( d / wl - audioBeatPhase );
    float amp = ( 0.004 + 0.01 * clamp( audioSwell, 0.0, 1.0 ) ) * exp( -d * 6.0 );
    vec2  nrm = gr / gl;
    vec2  uv2 = uv + nrm * amp * sin( ph );
    vec3  col = imgLod( uv2, 0.3 );
    col *= 0.92 + 0.12 * cos( ph ) * exp( -d * 6.0 );
    vec3 tone = imgPalette( lv + 0.03 * audioPhase );
    col = mix( col * tone * 1.6, col, 0.55 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
