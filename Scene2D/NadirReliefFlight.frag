#version 330 core
/*****************************************************************************\
 *                              NadirReliefFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NADIR RELIEF FLIGHT: a flight with the view straight down over the photo as a relief: the parallax of the
 *  heights (the near crests slide faster than the valleys) and long cast shadows from a low sun, without a horizon;
 *  the photo's colours lie on the land, mirrored without end so that the flight never runs out.
 *
 *  The flight follows the drive of the music, the height of the relief the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated)
 *    audioSwell      -> the height of the relief
 *
 *  Knobs: heightP (the base height of the relief), hueP.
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
float nadirH( vec2 xz, float amp )
{
    return amp * luma( imgLod( xz * 0.4 + 0.5, 3.6 ) );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float amp = ( 0.25 + 0.4 * clamp( heightP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) );
    float adv = 0.02 * audioAdvance + 0.03 * sceneTime;
    vec3  ro = vec3( 0.3 * sin( 0.2 * adv ), 1.2, 1.0 * adv );
    vec3  rd = normalize( vec3( p.x * 0.9, -1.0, p.y * 0.9 ) );
    float t = 0.1;
    vec3  pos = ro;
    float hit = 0.0;
    for ( int i = 0; i < 48; ++i )
    {
        pos = ro + rd * t;
        if ( pos.y < nadirH( pos.xz, amp ) )
        {
            hit = 1.0;
            break;
        }
        t += 0.04 + 0.03 * t;
        if ( t > 4.0 )
            break;
    }
    vec3 col = imgLod( p * 0.8 + 0.5, 5.0 ) * 0.5;
    if ( hit > 0.5 )
    {
        vec2  e = vec2( 0.02, 0.0 );
        float h0 = nadirH( pos.xz, amp );
        float hx = nadirH( pos.xz + e.xy, amp ), hz = nadirH( pos.xz + e.yx, amp );
        vec3  n = normalize( vec3( -( hx - h0 ) / e.x, 1.0, -( hz - h0 ) / e.x ) );
        vec3  L = normalize( vec3( 0.7, 0.45, 0.5 ) );
        float lam = clamp( dot( n, L ), 0.0, 1.0 );
        float sh = 1.0;
        for ( int j = 1; j < 14; ++j )
        {
            vec3 sp = pos + L * ( 0.03 * float( j ) * ( 1.0 + 0.15 * float( j ) ) );
            if ( sp.y < nadirH( sp.xz, amp ) )
            {
                sh = 0.35;
                break;
            }
        }
        vec3 c = richOf( pos.xz * 0.4 + 0.5, 0.8 );
        col = c * ( 0.25 + 0.95 * lam ) * sh * 1.2;
    }
    finish( col );
}
