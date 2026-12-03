#version 330 core
/*****************************************************************************\
 *                              WavePacketKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVE PACKET KALEIDO: Gaussian wave packets -- little bundles of waves with a carrier inside a bell-shaped
 *  envelope -- travel and spread out (the free Schroedinger packet disperses), inside a kaleidoscope whose mirrors
 *  reflect them, so they meet their own mirror images and interfere in fringes.
 *
 *  The packets are launched anew every few seconds; their density lays bare the photo, their phase colours it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the packets' initial width (narrow ones spread faster)
 *    audioPhase      -> the kaleidoscope turns (integrated)
 *    audioKick       -> the fringes flash (light)
 *
 *  Knobs: mirrorsP (mirrors of the kaleidoscope: 3 .. 8), packetsP (how many packets), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float mirrorsP; ///< Mirrors knob: mirrors of the kaleidoscope: 3 .. 8.
uniform float packetsP; ///< Packets knob: how many packets, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
    // the kaleidoscope: fold the plane into a mirrored wedge
    float nm = 3.0 + floor( 5.99 * clamp( mirrorsP, 0.0, 1.0 ) );
    float r = length( p ), a = atan( p.y, p.x ) + 0.05 * audioPhase + 0.01 * sceneTime;
    float sec = 3.14159265 / nm;
    a = abs( mod( a, 2.0 * sec ) - sec );
    vec2 x = r * vec2( cos( a ), sin( a ) );
    int  n = 3 + int( 5.0 * clamp( packetsP, 0.0, 1.0 ) );
    vec2 psi = vec2( 0.0 );
    for ( int i = 0; i < 8; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        float life = 7.0 + 4.0 * hash11( fi * 1.9 );
        float t0 = sceneTime + life * hash11( fi * 4.3 );
        float gen = floor( t0 / life ), t = fract( t0 / life ) * life;
        // start inside the kaleidoscope's wedge, so the packet is seen
        float sr = 0.15 + 0.6 * hash11( fi * 2.3 + gen ), sa = sec * hash11( fi * 6.1 + gen );
        vec2  start = sr * vec2( cos( sa ), sin( sa ) );
        float ang = 6.2831853 * hash11( fi * 8.7 + gen * 1.3 );
        vec2  kv = 40.0 * vec2( cos( ang ), sin( ang ) );
        float s0 = 0.04 + 0.05 * clamp( audioSwell, 0.0, 1.0 );
        // the free packet: width s(t)^2 = s0^2 (1 + i t / (2 s0^2) * hb), centre moving with k
        float hb = 0.004;
        vec2  c = start + kv * hb * t;
        vec2  q = vec2( s0 * s0, hb * t * 0.5 ); // complex width
        vec2  iq = vec2( q.x, -q.y ) / dot( q, q );
        float fade = sin( 3.14159265 * t / life );
        // the packet and its images in the wedge's two mirrors: it bounces off them and interferes with itself
        for ( int m = 0; m < 3; ++m )
        {
            vec2 xm = x;
            if ( m == 1 )
                xm.y = -xm.y;
            if ( m == 2 )
                xm = reflect( xm, vec2( -sin( sec ), cos( sec ) ) );
            vec2  d = xm - c;
            float ex = -dot( d, d ) * 0.25;
            vec2  env = vec2( ex * iq.x, ex * iq.y ); // -(d.d) / (4 q)
            float mag = exp( env.x ) * s0 / sqrt( length( q ) );
            float ph = env.y + dot( kv, d ) - 0.5 * hb * dot( kv, kv ) * t;
            psi += mag * vec2( cos( ph ), sin( ph ) ) * fade;
        }
    }
    float I = dot( psi, psi );
    float lit = 1.0 - exp( -I * 4.0 );
    vec2  uv = x * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( atan( psi.y, psi.x ) / 6.2831853 + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.4, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit + photo * 0.08;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.8, 1.0, lit ) * 0.25 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
