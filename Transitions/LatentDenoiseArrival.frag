#version 330 core
/*****************************************************************************\
 *                              LatentDenoiseArrival.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION LATENT DENOISE ARRIVAL: the incoming scene comes out of noise the way a diffusion model samples it --
 *  the noise level falls, coarse structure settles first, detail last, and on the way there are shapes that look
 *  right and are not.
 *
 *  The order is what makes this recognisable.  A denoiser cannot recover fine
 *  detail while the noise still swamps it, so what survives early is only the
 *  low frequencies: big blocks of roughly the right colour in roughly the right
 *  place.  Detail arrives at the end, quickly.  Fading the finished picture in
 *  would show every frequency at once, which is what a cross-fade already does.
 *
 *  The intermediate wrongness is deliberate too.  Early in the reverse process
 *  the estimate is confidently wrong -- shapes that belong to no part of the
 *  final picture -- so the coarse estimate here is warped by its own noise while
 *  the level is high, and settles into place as the level falls.
 *
 *  Audio Reactivity:
 *    audioHigh  -> the residual noise (light)
 *    audioMid   -> the colour of the noise (colour)
 *    audioKick  -> the light in the noise (light)
 *
 *  Per-activation variety: stepsP, warpP, hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< slow loudness swell: the only envelope allowed to shape geometry
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float stepsP; ///< Steps knob, 0.7..1.4.
uniform float warpP;  ///< Warp knob, 0.6..1.5.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

const float Pi = 3.14159265358979; ///< Pi.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

/**  A band of the picture: a ring of samples at one radius keeps the frequencies below it and throws the ones above
 * it away.
 *
 * @param tx  The texture. (in)
 * @param uv  The coordinate. (in)
 * @param r   Radius of the ring. (in)
 * @param sc  Aspect scale of the ring. (in)
 *
 * @return
 *   The low-passed colour (RGB).
 **/
vec3 band( sampler2D tx, vec2 uv, float r, vec2 sc )
{
    if ( r < 0.002 )
        return textureLod( tx, clamp( uv, 0.0, 1.0 ), 0.0 ).rgb;
    vec3  s = textureLod( tx, clamp( uv, 0.0, 1.0 ), 0.0 ).rgb * 0.28;
    float w = 0.28;
    for ( int i = 0; i < 8; ++i )
    {
        float a = 6.2831853 * float( i ) / 8.0 + 0.4;
        s += textureLod( tx, clamp( uv + vec2( cos( a ), sin( a ) ) * r * sc, 0.0, 1.0 ), 0.0 ).rgb * 0.09;
        w += 0.09;
    }
    return s / w;
}

/**  The progress, re-timed so that the change is spread evenly over the fade (knots measured by
 * Tools/transition_warp.py; a monotone cubic through them, identity at 0 and 1).
 *
 * @param d  The progress, 0..1. (in)
 *
 * @return
 *   The re-timed progress, 0..1.
 **/
float evenProgress( float d )
{
    const float K[17] = float[17]( 0.0000, 0.0336, 0.0511, 0.0664, 0.0808, 0.0956, 0.1112, 0.1288, 0.1520, 0.1847,
                                   0.2213, 0.2603, 0.3053, 0.3787, 0.4400, 0.4883, 1.0000 );
    float       x = clamp( d, 0.0, 1.0 ) * 16.0;
    int         i = int( min( floor( x ), 15.0 ) );
    float       f = x - float( i );
    float       p0 = K[i];
    float       p1 = K[i + 1];
    float       pm = K[max( i - 1, 0 )];
    float       pn = K[min( i + 2, 16 )];
    float       dl = p1 - p0;
    // Tangents limited to three times the flatter neighbouring slope: the curve never runs backwards.  At both ends
    // no slope (04.12.2026): the first and the last stretch often skip, at five times the mean pace, a part where
    // the transition shows nothing -- and the change set off at that pace in the first frames of the fade and
    // stopped from it in the last (SpinodalDecomposition, WaveFunctionCollapseTiles on the bench).
    float m0 = ( i == 0 ) ? 0.0 : min( 0.5 * ( p1 - pm ), 3.0 * min( dl, p0 - pm ) );
    float m1 = ( i == 15 ) ? 0.0 : min( 0.5 * ( pn - p0 ), 3.0 * min( dl, pn - p1 ) );
    float f2 = f * f;
    float f3 = f2 * f;
    return ( 2.0 * f3 - 3.0 * f2 + 1.0 ) * p0 + ( f3 - 2.0 * f2 + f ) * m0 + ( 3.0 * f2 - 2.0 * f3 ) * p1
           + ( f3 - f2 ) * m1;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float steps = ( stepsP > 0.0 ) ? stepsP : 1.0;
    float warp = ( warpP > 0.0 ) ? warpP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    vec2  sc = vec2( 1.0 / aspect, 1.0 );

    float d = evenProgress( clamp( 1.0 - interpolation, 0.0, 1.0 ) );
    float arc = sin( d * Pi );

    // The noise level falls across the turn.
    float pace = steps * 1.05; // constant: an envelope on a scale re-lays the whole pattern (speed pass 14.09.2026)
    float sigma = clamp( 1.0 - d * 1.55 * pace, 0.0, 1.0 );

    // Early on the estimate is confidently wrong: the coarse picture is pushed
    // around by its own noise, and settles as the level falls.
    vec2 wv = vec2( valueNoise2( p * 2.1 + 5.0 ), valueNoise2( p * 2.1 + 19.0 ) ) - 0.5;
    vec2 wuv = clamp( uv + wv * 0.16 * warp * sigma * sigma * sc, 0.0, 1.0 );

    // Frequencies arrive in order: coarse, then middle, then everything.
    vec3 coarse = band( tex1, wuv, 0.075, sc );
    vec3 middle = band( tex1, uv, 0.022, sc );
    vec3 fine = textureLod( tex1, uv, 0.0 ).rgb;

    vec3 target = mix( coarse, middle, smoothstep( 0.80, 0.42, sigma ) );
    target = mix( target, fine, smoothstep( 0.42, 0.08, sigma ) );

    // The noise itself, coloured a little the way a latent's is.
    float n1 = hash21( floor( uv * resolution.y * 0.75 ) + 3.7 );
    float n2 = hash21( floor( uv * resolution.y * 0.75 ) + 91.3 );
    float n3 = hash21( floor( uv * resolution.y * 0.75 ) + 47.1 );
    vec3  grain = vec3( n1, n2, n3 ) - 0.5;
    // The noise carries the colour of what it is going to become: a latent is
    // not flat grey, and flat grey is what made this read as static.
    vec3 tint = mix( coarse * 1.15, vec3( 0.55, 0.58, 0.66 ), 0.35 );
    tint = mix( tint, tint.gbr, fract( hue * 0.159 ) * 0.4 );
    tint = mix( tint, tint * vec3( 1.06, 1.0, 0.94 ), clamp( audioMid * 2.0, 0.0, 1.0 ) * 0.35 );
    vec3 noisy = tint + grain * ( 0.6 + 0.24 * clamp( audioHigh * 2.0, 0.0, 1.0 ) );
    noisy += vec3( 0.04 ) * clamp( audioKick, 0.0, 1.0 ) * arc;

    // The sample at this noise level.
    vec3 x = mix( target, noisy, sigma * sigma * 0.95 );

    // The two ends are the untouched scenes.
    vec3 col = mix( texture( tex0, uv ).rgb, x, smoothstep( 0.0, 0.16, d ) );
    col = mix( col, fine, smoothstep( 0.86, 1.0, d ) );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
