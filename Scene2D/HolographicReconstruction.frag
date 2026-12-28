#version 330 core
/*****************************************************************************\
 *                              HolographicReconstruction.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HOLOGRAPHIC RECONSTRUCTION: a hologram -- a field of fine interference fringes that look like nothing -- and, as
 *  the viewing angle sweeps toward the reference beam's, the picture it stores rises out of the fringes: the photo,
 *  first as a ghost in the moire, then whole, then dissolving again into fringes as the angle passes.
 *
 *  The fringes encode the photo as a phase (its brightness bends them), so the photo is always there, hidden.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the viewing angle sweeps (integrated): the photo rises and sinks with the music's advance
 *    audioSwell      -> the reconstructed picture's light
 *    audioKick       -> the fringes flash (light)
 *
 *  Knobs: fringeP (the base fringe density), depthP (how strongly the photo bends the fringes), sweepP (the sweep's
 *  speed), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float fringeP; ///< Fringe knob: the base fringe density, 0..1.
uniform float depthP;  ///< Depth knob, 0..1.
uniform float sweepP;  ///< Sweep knob: the sweep's speed, 0..1.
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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
    vec2 p = screenP();
    vec2 uv = p * 0.7 + 0.5;
    // (the fringes' spacing no longer on the swell: 280 fringes a unit scaled about the centre moved those at the
    // edge by a radian and more for a small change of the swell -- a jump on the catalogue bench with the event
    // piece, 04.12.2026; the swell lights the reconstruction instead)
    float k = 45.0 + 60.0 * clamp( fringeP, 0.0, 1.0 );
    // the object wave's phase: the photo's brightness (a phase hologram)
    float obj = luma( imgLod( uv, 1.5 ) ) * ( 3.0 + 9.0 * clamp( depthP, 0.0, 1.0 ) );
    float ref_ang = 0.6;
    float fph = k * p.x * sin( ref_ang ) + k * 0.3 * p.y + obj;
    // fringes that come near the pixel fade to their mean, so they never alias into a crawling moire
    float fringe = cos( fph ) * ( 1.0 - smoothstep( 1.2, 2.6, length( vec2( dFdx( fph ), dFdy( fph ) ) ) ) );
    // the viewing angle sweeps; near the reference angle the fringes cancel into the stored picture
    float view = ref_ang + 0.5 * sin( ( 0.05 + 0.1 * clamp( sweepP, 0.0, 1.0 ) ) * sceneTime + 0.05 * audioPhase );
    float mis = ( view - ref_ang ) * k * 0.6;
    float recon = exp( -mis * mis * 0.02 );                               // how well the picture reconstructs
    float beat = cos( k * p.x * ( sin( view ) - sin( ref_ang ) ) + obj ); // the moire between viewing and recording
    vec3  photo = richOf( uv, 0.3 );
    vec3  tone = imgPalette( 0.5 + 0.2 * beat + 0.03 * audioPhase );
    vec3  fr = mix( tone, vec3( 0.9 ), 0.3 ) * ( 0.5 + 0.5 * fringe ) * 0.6;
    vec3  ghost = photo * ( 0.5 + 0.5 * beat );
    vec3  col = mix( fr, mix( ghost, photo * ( 0.95 + 0.25 * clamp( audioSwell, 0.0, 1.0 ) ), recon ),
                     smoothstep( 0.0, 0.6, recon + 0.3 * ( 0.5 + 0.5 * beat ) ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * pow( 0.5 + 0.5 * fringe, 8.0 ) * 0.15
           * ( 0.7 + 0.28 * clamp( audioKick, 0.0, 1.0 ) ) * ( 1.0 - recon );
    finish( col );
}
