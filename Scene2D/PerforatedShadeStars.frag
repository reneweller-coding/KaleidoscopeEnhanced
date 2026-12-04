#version 330 core
/*****************************************************************************\
 *                              PerforatedShadeStars.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PERFORATED SHADE STARS: a perforated sunshade whose holes fall on the photo as spots of light, little images of
 *  the sun: in the shade between them the photo is dark and cool; when the shade tilts the spots turn to ellipses
 *  and stretch out along the tilt.
 *
 *  The holes are laid in a hexagonal lattice and the photo in each spot is bright and warm.  The tilt follows the
 *  melody (smoothed in a small field of the scene's own), the size of the holes the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelodyPitch -> the tilt of the shade (smoothed, never a jump)
 *    audioSwell      -> the size of the holes
 *
 *  Knobs: holeP (the number of holes), hueP.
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
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float holeP; ///< Hole knob: the number of holes, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 30 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: the melody's pitch, smoothed over a second or two.
 *
 * @return
 *   x the smoothed pitch, 0, 0, 1.
 **/
vec4 stateStep()
{
    float old = stateFrame < 0.5 ? clamp( audioMelodyPitch, 0.0, 1.0 ) : texelFetch( texState, ivec2( 0, 0 ), 0 ).x;
    return vec4( old + ( clamp( audioMelodyPitch, 0.0, 1.0 ) - old ) * 0.02, 0.0, 0.0, 1.0 );
}
/**  The photo lit by a warm light and shaded by a soft shadow.
 *
 * @param c    The photo's colour. (in)
 * @param sh   The shadow, 0 lit .. 1 in shade. (in)
 * @param den  How dark the shade is, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lightAndShade( vec3 c, float sh, float den )
{
    vec3 lit = c * vec3( 1.12, 1.03, 0.88 ) * 1.1;
    vec3 shade = c * vec3( 0.55, 0.66, 0.82 ) * ( 1.0 - 0.6 * den );
    return mix( lit, shade, clamp( sh, 0.0, 1.0 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float tilt = ( texelFetch( texState, ivec2( 0, 0 ), 0 ).x - 0.5 ) * 2.4 + 0.3 * sin( 0.03 * sceneTime );
    float ct = cos( tilt ), sg = sin( tilt );
    vec2  q = vec2( p.x / max( ct, 0.35 ), p.y );
    float s = 0.16 - 0.08 * clamp( holeP, 0.0, 1.0 );
    vec2  g = vec2( q.x / ( s * 1.7321 ), q.y / s );
    vec2  cell = floor( g );
    vec2  best = vec2( 0.0 );
    float dmin = 9.0;
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            float odd = mod( cc.x, 2.0 );
            vec2  pos = vec2( cc.x * s * 1.7321 * 0.5 * 2.0, ( cc.y + 0.5 * odd ) * s );
            vec2  ctr = vec2( cc.x, cc.y + 0.5 * odd ) * vec2( s * 1.7321, s );
            float d = length( ( q - ctr ) * vec2( 1.0, 1.0 ) );
            if ( d < dmin )
            {
                dmin = d;
                best = ctr;
            }
        }
    }
    float hole = ( 0.28 + 0.22 * clamp( audioSwell, 0.0, 1.0 ) ) * s;
    float sh = smoothstep( hole * 0.8, hole * 1.35, dmin );
    vec3  c = imgLod( p * 0.8 + 0.5, 0.7 );
    finish( lightAndShade( c, sh, 0.85 ) );
}
