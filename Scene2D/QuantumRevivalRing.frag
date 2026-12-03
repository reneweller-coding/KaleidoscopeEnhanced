#version 330 core
/*****************************************************************************\
 *                              QuantumRevivalRing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUANTUM REVIVAL RING: a particle on a ring, released as a narrow packet: it spreads round the ring, breaks into
 *  fractional copies -- two, three, four little packets at the rational fractions of the revival time -- and at the
 *  full revival time it is one packet again, exactly (the quantum carpet of the rotor).
 *
 *  Drawn as concentric rings, each an earlier moment, so the history spirals outward from the present; the revival
 *  time is a phrase. The density lays bare the photo arranged round the ring.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the time through the revival period: whole on the phrase's one (continuous)
 *    audioPhase      -> the ring turns (integrated)
 *    audioKick       -> the packets flash (light)
 *
 *  Knobs: widthP (the packet's width), historyP (how far back the outer rings reach), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float widthP;   ///< Width knob, 0..1.
uniform float historyP; ///< History knob: how far back the outer rings reach, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The rotor's wave function on the ring: a Gaussian packet's angular-momentum components, each turning with m^2 t
 * (so everything returns at t = 2 pi).
 *
 * @param th  The angle on the ring. (in)
 * @param t   The time, 0..2 pi for one revival. (in)
 * @param w   The packet's width. (in)
 *
 * @return
 *   The complex amplitude.
 **/
vec2 rotor( float th, float t, float w )
{
    vec2 s = vec2( 0.0 );
    for ( int m = -14; m <= 14; ++m )
    {
        float fm = float( m );
        float c = exp( -0.5 * fm * fm * w * w );
        float ph = fm * th - fm * fm * t;
        s += c * vec2( cos( ph ), sin( ph ) );
    }
    return s * w * 0.4;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float r = length( p ), th = atan( p.y, p.x ) + 0.05 * audioPhase + 0.01 * sceneTime;
    float prog = audioPhrasePos;
    float hist = 0.15 + 0.35 * clamp( historyP, 0.0, 1.0 );
    // the present at the centre, earlier moments outward (the history wraps round the period)
    float t = 6.2831853 * ( prog - r * hist );
    float w = 0.15 + 0.25 * clamp( widthP, 0.0, 1.0 );
    vec2  a = rotor( th, t, w );
    float I = dot( a, a );
    float lit = 1.0 - exp( -I * 2.5 );
    vec2  uv = vec2( abs( mod( th, 6.2831853 ) - 3.14159265 ) / 3.14159265, r ) * vec2( 1.0, 0.9 )
               + vec2( 0.0, 0.05 ); // mirrored: no seam
    vec3  photo = imgLod( uv, 0.5 );
    vec3  tone = imgPalette( atan( a.y, a.x ) / 6.2831853 + 0.03 * audioPhase );
    vec3  col = mix( tone * 1.2, photo * 1.4, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * lit + photo * 0.06;
    col += mix( tone, vec3( 1.0 ), 0.6 ) * smoothstep( 0.85, 1.0, lit ) * 0.3 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
