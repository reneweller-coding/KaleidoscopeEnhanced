#version 330 core
/*****************************************************************************\
 *                              KrillSwarmPulse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KRILL SWARM PULSE: krill swarms: clouds of thousands of particles that twitch and split together; the picture is
 *  a field of such clouds over the photo, each cloud with a swarm colour of its own.
 *
 *  Every cloud holds twenty-four little bodies on wandering orbits that breathe in and out together (the phrase's
 *  pulse), and the cloud divides into two when it is wide.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the twitching: the pulse of the clouds over the phrase (periodic)
 *    audioAdvance   -> the clouds drift (integrated)
 *
 *  Knobs: sizeP (the size of the clouds), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.2 + 0.14 * clamp( sizeP, 0.0, 1.0 );
    vec2  drift = 0.05 * vec2( sin( 0.02 * audioAdvance + 0.03 * sceneTime ), cos( 0.017 * audioAdvance ) );
    vec2  g = ( p + drift ) / S;
    vec2  gi = floor( g );
    vec3  bg = imgLod( p * 0.85 + 0.5, 1.5 ) * 0.3;
    vec3  col = bg;
    float pulse = 0.5 - 0.5 * cos( 6.2831853 * audioPhrasePos );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2 cj = gi + vec2( float( dx ), float( dy ) );
            vec2 hc = hash22( cj );
            vec2 cen = cj + 0.5 + 0.3 * ( hc - 0.5 ) * 2.0;
            vec3 sc = imgLod( ( cen * S - drift ) * 0.85 + 0.5, 1.5 );
            sc = mix( vec3( luma( sc ) ), sc, 1.5 ) * 1.3 + 0.1;
            float spread = 0.18 + 0.2 * pulse + 0.1 * hc.x;
            float split = smoothstep( 0.35, 0.5, spread );
            for ( int k = 0; k < 24; ++k )
            {
                float fk = float( k );
                vec2  h = hash22( cj * 7.0 + fk );
                float a = 6.2831853 * h.x + 0.3 * sceneTime * ( 0.3 + h.y ) * ( h.y > 0.5 ? 1.0 : -1.0 );
                float rr = spread * sqrt( h.y );
                vec2  off = rr * vec2( cos( a ), sin( a ) );
                off.x += ( h.x > 0.5 ? 1.0 : -1.0 ) * split * 0.18;
                vec2  pt = cen + off;
                float d = length( g - pt );
                col += sc * exp( -d * d / 0.0011 ) * 0.9;
            }
        }
    finish( col );
}
