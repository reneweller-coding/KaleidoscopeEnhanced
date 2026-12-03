#version 330 core
/*****************************************************************************\
 *                              PhotoCanyonRun.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO CANYON RUN: a flight low over the photo as a mountain land (brightness is height): canyons cut where the
 *  photo is dark, crests rise where it is bright, and the photo's own colours lie on the ground; the sky is the
 *  photo's soft blur, so the picture is always the whole land.
 *
 *  The ground is the photo mirrored without end, so the flight never runs out.  The flight follows the drive of the
 *  music, the height of the land the swell, the sun circles with the phase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated)
 *    audioSwell      -> the height of the land
 *    audioPhase      -> the sun circles (integrated)
 *
 *  Knobs: heightP (the base height of the land), hueP.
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

uniform float heightP; ///< Height knob, 0..1.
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

/**  The height of the land at a place: the photo's brightness, softened.
 *
 * @param xz   The place on the ground. (in)
 * @param amp  The height scale. (in)
 *
 * @return
 *   The height.
 **/
float landH( vec2 xz, float amp )
{
    return amp * luma( imgLod( xz * 0.35 + 0.5, 1.8 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float amp = ( 0.2 + 0.35 * clamp( heightP, 0.0, 1.0 ) ) * ( 0.6 + 0.7 * clamp( audioSwell, 0.0, 1.0 ) );
    float adv = 0.02 * audioAdvance + 0.03 * sceneTime;
    vec3  ro = vec3( 0.6 * sin( 0.4 * adv * 0.5 ), 1.2 * amp + 0.3, 1.6 * adv );
    vec3  fw = normalize( vec3( 0.12 * sin( 0.3 * adv ), -0.42, 1.0 ) );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) );
    vec3  up = cross( fw, rt );
    vec3  rd = normalize( fw + p.x * 1.0 * rt + p.y * 1.0 * up );
    float t = 0.05;
    float hit = 0.0;
    vec3  pos = ro;
    for ( int i = 0; i < 80; ++i )
    {
        pos = ro + rd * t;
        if ( pos.y < landH( pos.xz, amp ) )
        {
            hit = 1.0;
            break;
        }
        t += 0.03 + 0.045 * t;
        if ( t > 14.0 )
            break;
    }
    vec3 sky = imgLod( vec2( 0.5 + 0.2 * p.x, 0.6 + 0.4 * p.y ), 5.0 ) * ( 0.85 + 0.35 * smoothstep( -0.3, 0.5, p.y ) );
    vec3 col = sky;
    if ( hit > 0.5 )
    {
        vec2  e = vec2( 0.03, 0.0 );
        float h0 = landH( pos.xz, amp );
        float hx = landH( pos.xz + e.xy, amp ), hz = landH( pos.xz + e.yx, amp );
        vec3  n = normalize( vec3( -( hx - h0 ) / e.x, 1.0, -( hz - h0 ) / e.x ) );
        float sa = 0.1 * audioPhase + 0.02 * sceneTime;
        vec3  L = normalize( vec3( cos( sa ) * 0.8, 0.55, sin( sa ) * 0.8 ) );
        float lam = clamp( dot( n, L ), 0.0, 1.0 );
        vec3  c = imgLod( pos.xz * 0.35 + 0.5, 0.8 );
        float fog = 1.0 - exp( -0.09 * t );
        col = mix( c * ( 0.3 + 1.0 * lam ) * 1.15, sky, fog );
    }
    finish( col );
}
