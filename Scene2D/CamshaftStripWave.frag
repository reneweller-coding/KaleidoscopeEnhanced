#version 330 core
/*****************************************************************************\
 *                              CamshaftStripWave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CAMSHAFT STRIP WAVE: a camshaft with a hundred cams that pushes a band of photo strips up and down: every strip
 *  rides on its own cam, set at its own angle on the shaft, so the band runs in a wave; the shape of the cams
 *  changes -- round and eccentric, two-lobed, or the sharp drop of a tear-shaped cam -- and the wave takes on the
 *  cams' character.
 *
 *  The shaft turns once through a bar; the cams follow the key (the shapes crossing over), the lift the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase   -> the shaft turns once a bar
 *    audioHarmAdvance -> the cam shape changes (crossing over)
 *    audioSwell      -> the lift
 *
 *  Knobs: stripP (the number of strips), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float stripP; ///< Strip knob: the number of strips, 0..1.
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


/**  The position inside the bar (four beats), 0..1, continuous (it stands where the tempo is not known).
 *
 * @return
 *   The phase; it wraps once a bar.
 **/
float rhyBar()
{
    return audioBarPhase;
}
/**  The lift of a cam of a given shape at an angle of the shaft.
 *
 * @param x   The angle in radians. (in)
 * @param sh  The shape, 0 round and eccentric, 1 two-lobed, 2 tear-shaped. (in)
 *
 * @return
 *   The lift, -1..1.
 **/
float camLift( float x, float sh )
{
    float a = cos( x );
    float b = cos( 2.0 * x );
    float c = pow( 0.5 + 0.5 * cos( x ), 2.5 ) * 2.0 - 0.7;
    return sh < 1.0 ? mix( a, b, sh ) : mix( b, c, sh - 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float N = 40.0 + 80.0 * clamp( stripP, 0.0, 1.0 );
    float xs = ( p.x / asp + 0.5 ) * N;
    float k = floor( xs );
    float f = fract( xs );
    float shp = 2.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance ) );
    float ang = 6.2831853 * rhyBar() + k * 0.3 / ( 1.0 + 0.0 * N );
    float lift = ( 0.04 + 0.14 * clamp( audioSwell, 0.0, 1.0 ) ) * camLift( ang, shp );
    vec3  c = imgLod( vec2( p.x * 0.8 + 0.5, ( p.y - lift ) * 0.8 + 0.5 ), 0.8 );
    float joint = smoothstep( 0.0, 0.12, f ) * smoothstep( 1.0, 0.88, f );
    finish( c * ( 0.7 + 0.3 * joint ) * 1.1 );
}
