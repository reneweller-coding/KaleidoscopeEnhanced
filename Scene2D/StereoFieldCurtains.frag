#version 330 core
/*****************************************************************************\
 *                              StereoFieldCurtains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEREO FIELD CURTAINS: the stereo image as a pair of curtains made of the photo -- what sounds on the left sets
 *  the left curtain's folds swaying, what sounds on the right the right one's, mirrored about the middle; the
 *  balance between the two draws the parting to one side, and the stereo width opens the gap between them.
 *
 *  The folds catch the light like heavy cloth; behind the parting glows the photo, blurred and deep.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioStereoL    -> the left curtain's folds: the left channel's energy over its three bands (smoothed on the
 *    state
 *                       pass)
 *    audioStereoR    -> the right curtain's folds, the same for the right channel
 *    audioStereo     -> the stereo width: how far the curtains part
 *    audioKick       -> the folds' sheen flashes (light)
 *
 *  Knobs: foldsP (how many folds), swayP (how far they sway), photoP (photo share), hueP.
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
uniform vec3  audioStereoL;   ///< Energy of the left channel per band (low, mid, high), 0..1.
uniform vec3  audioStereoR;   ///< Energy of the right channel per band (low, mid, high), 0..1.
uniform float audioStereo;    ///< Stereo width of the music, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float foldsP; ///< Folds knob: how many folds, 0..1.
uniform float swayP;  ///< Sway knob: how far they sway, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 3 1 60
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


/**  The state pass: the left level, the right level and the width, each smoothed over about a second.
 *
 * @return
 *   The smoothed value, 0, 0, 1.
 **/
vec4 stateStep()
{
    int   i = int( gl_FragCoord.x );
    float v = clamp( i == 0 ? dot( audioStereoL, vec3( 0.3333333 ) )
                            : ( i == 1 ? dot( audioStereoR, vec3( 0.3333333 ) ) : audioStereo ),
                     0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( v, 0.0, 0.0, 1.0 );
    return vec4( mix( texelFetch( texState, ivec2( i, 0 ), 0 ).r, v, 0.03 ), 0.0, 0.0, 1.0 );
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
    float L = texelFetch( texState, ivec2( 0, 0 ), 0 ).r, R = texelFetch( texState, ivec2( 1, 0 ), 0 ).r;
    float width = texelFetch( texState, ivec2( 2, 0 ), 0 ).r;
    float bal = clamp( ( R - L ) * 1.5, -0.6, 0.6 );
    float centre = 0.25 * bal; // the parting drawn toward the louder side
    float gap = 0.03 + 0.25 * width;
    bool  left = p.x < centre;
    float lvl = left ? L : R;
    float xr = left ? centre - p.x : p.x - centre; // the distance from the parting, mirrored
    float folds = 9.0 + 10.0 * clamp( foldsP, 0.0, 1.0 );
    float sway = ( 0.3 + 0.7 * clamp( swayP, 0.0, 1.0 ) ) * ( 0.3 + 1.2 * lvl );
    float t = 0.6 * sceneTime + ( left ? 0.0 : 2.0 );
    // the cloth: folds whose phase sways downward like heavy fabric, gathered toward the parting
    float gather = smoothstep( gap, gap + 0.25, xr );
    float ph = folds * xr * ( 0.6 + 0.4 * gather ) + sway * sin( t + 2.0 * p.y + 3.0 * xr )
               + 0.3 * sway * sin( 1.7 * t - 3.0 * p.y );
    float h = sin( ph ), dh = cos( ph );
    vec3  n = normalize( vec3( -dh * folds * 0.09, 0.0, 1.0 ) );
    float diff = 0.25 + 0.85 * max( dot( n, normalize( vec3( left ? 0.5 : -0.5, 0.3, 0.8 ) ) ), 0.0 );
    float sheen = pow( max( dot( n, normalize( vec3( 0.0, 0.2, 1.0 ) ) ), 0.0 ), 40.0 )
                  * ( 0.3 + 0.7 * clamp( audioKick, 0.0, 1.0 ) );
    vec2  uv = vec2( ( left ? -xr : xr ) + centre + 0.012 * h, p.y ) * 0.55 + 0.5;
    vec3  cloth = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( ( left ? 0.15 : 0.55 ) + 0.03 * audioPhase );
    vec3 c = mix( cloth * tone * 1.6, cloth * 1.2, 0.55 + 0.4 * clamp( photoP, 0.0, 1.0 ) ) * diff * ( 0.75 + 0.25 * h )
             + sheen * 0.4;
    // behind the parting: the photo, deep and soft
    vec3  back = imgLod( p * 0.4 + 0.5, 3.5 ) * 0.45;
    float cover = smoothstep( gap - 0.01, gap + 0.01, xr );
    vec3  col = mix( back, c, cover );
    finish( col );
}
