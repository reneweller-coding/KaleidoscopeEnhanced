#version 330 core
/*****************************************************************************\
 *                              PhenakistoscopeDiscFan.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHENAKISTOSCOPE DISC FAN: a phenakistoscope disc: the photo lies as a ring of twelve sectors, each changed by a
 *  small step against its neighbour, and slits at the rim sweep across them; in the sum the photo stands still and
 *  runs at the same time.
 *
 *  The disc turns slowly, the slits turn a little faster, and the sectors are separated by thin dark gaps.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the turn of the disc and of the slits (integrated)
 *    audioSwell   -> the step between the sectors
 *
 *  Knobs: sizeP (the width of the slits), hueP.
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float r = length( p );
    float a = atan( p.y, p.x );
    float rot = 0.05 * audioAdvance + 0.03 * sceneTime;
    float wedge = 6.2831853 / 12.0;
    float aa = a - rot;
    float kf = aa / wedge;
    float k = floor( kf );
    float fk = fract( kf );
    float step_ = 0.018 + 0.03 * clamp( audioSwell, 0.0, 1.0 );
    vec2  dir = vec2( cos( 0.6 ), sin( 0.6 ) );
    k = 6.0 - abs( mod( k, 12.0 ) - 6.0 ); // the steps go there and back: the ring closes
    vec2  sh = ( k + 3.0 ) * step_ * dir;
    float zoom = 1.0 + 0.012 * ( k - 3.0 );
    vec3  c = imgLod( ( rot2( rot ) * p ) * 0.9 / zoom + 0.5 - sh * 0.5, 0.4 );
    float gap = smoothstep( 0.0, 0.03, fk ) * ( 1.0 - smoothstep( 0.97, 1.0, fk ) );
    float sa = a - 1.7 * rot;
    float sl = 0.5 + 0.5 * cos( 12.0 * sa );
    float sw = 0.25 + 0.4 * clamp( sizeP, 0.0, 1.0 );
    float slit = 0.3 + 0.7 * smoothstep( 1.0 - sw - 0.12, 1.0 - sw, sl ) * smoothstep( 0.1, 0.22, r );
    float rim = 1.0 - 0.5 * smoothstep( 0.52, 0.62, r );
    finish( c * ( 0.35 + 0.65 * gap ) * slit * rim * 1.35 );
}
