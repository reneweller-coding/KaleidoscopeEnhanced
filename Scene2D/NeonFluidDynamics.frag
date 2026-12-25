#version 330 core
/*****************************************************************************\
 *                              NeonFluidDynamics.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEON FLUID DYNAMICS: Multi-scale Navier-Stokes curl-noise vorticity fluid advection.
 *
 *  High-luminance neon ink plumes, collision shockwaves, turbulent viscous marbling, and audio-driven dye injection
 *  pulses over photos.
 *
 *    audioKick    -> injects explosive new expanding neon dye vortex rings
 *    audioSwell   -> swirls macroscopic fluid bodies and advection currents (the photo warp)
 *    audioHigh    -> creates fine turbulent viscous tendrils and sparkling eddies
 *    audioSwell   -> thickens fluid viscosity & increases color saturation
 *
 *  Per-activation variety:
 *    viscosityP  float fluid drag / viscosity modifier     (0.5..1.8)
 *    swirlP      float curl vortex rotation intensity      (0.5..2.2)
 *    flowP       float overall advection velocity          (0.4..1.8)
 *    hueP        float dye color palette shift             (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioFlux;     ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float viscosityP; ///< Viscosity knob: fluid drag / viscosity modifier, 0.5..1.8.
uniform float swirlP;     ///< Swirl knob, 0..1.
uniform float flowP;      ///< Flow knob: overall advection velocity, 0.4..1.8.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    p = fract( p * vec2( 345.67, 567.89 ) );
    p += dot( p, p + 23.45 );
    return fract( p.x * p.y );
}

/**  Smooth value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise( vec2 p )
{
    vec2 i = floor( p );
    vec2 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

/**  Analytical curl of noise potential field to generate divergence-free velocity field
 *
 * @param p      The point. (in)
 * @param t      The scene's time. (in)
 * @param swirl  Strength of the swirl. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 getVelocity( vec2 p, float t, float swirl )
{
    const float eps = 0.04;
    float       n1 = noise( p + vec2( 0.0, eps ) + vec2( t * 0.2 ) );
    float       n2 = noise( p - vec2( 0.0, eps ) + vec2( t * 0.2 ) );
    float       n3 = noise( p + vec2( eps, 0.0 ) + vec2( t * 0.2 ) );
    float       n4 = noise( p - vec2( eps, 0.0 ) + vec2( t * 0.2 ) );

    vec2 curl = vec2( n1 - n2, -( n3 - n4 ) ) / ( 2.0 * eps );

    // Add rotating vortex centers
    vec2 center1 = vec2( sin( t * 0.7 ) * 0.5, cos( t * 0.5 ) * 0.3 );
    vec2 d1 = p - center1;
    vec2 v1 = vec2( -d1.y, d1.x ) / ( dot( d1, d1 ) + 0.15 );

    vec2 center2 = vec2( cos( t * 0.6 ) * 0.6, sin( t * 0.8 ) * 0.4 );
    vec2 d2 = p - center2;
    vec2 v2 = vec2( d2.y, -d2.x ) / ( dot( d2, d2 ) + 0.15 );

    return ( curl * 1.5 + ( v1 - v2 ) * 0.8 ) * swirl;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float visc = ( viscosityP > 0.0 ) ? viscosityP : 1.0;
    float swrl = ( swirlP > 0.0 ) ? swirlP : 1.0;
    float flw = ( flowP > 0.0 ) ? flowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.35 * flw + audioAdvance * 0.15;

    // Multi-step Runge-Kutta 2nd order advection simulation in fragment shader
    vec2  p = uv * 2.2;
    vec2  advected_p = p;
    float dt = 0.12 / visc;

    // Advect across 4 time steps
    for ( int step = 0; step < 4; ++step )
    {
        vec2 v1 = getVelocity( advected_p, t - float( step ) * dt, swrl );
        vec2 mid_p = advected_p - 0.5 * dt * v1;
        vec2 v2 = getVelocity( mid_p, t - ( float( step ) + 0.5 ) * dt, swrl );
        advected_p -= dt * v2;
    }

    // Dye density accumulation from advected coordinates
    float dye1 = noise( advected_p * 2.0 + vec2( t * 0.1, -t * 0.15 ) );
    float dye2 = noise( advected_p * 4.5 - vec2( t * 0.2, t * 0.1 ) );
    float dye3 = noise( advected_p * 9.0 + vec2( t * 0.3, t * 0.2 ) );

    float fluid_pattern = ( dye1 * 0.5 + dye2 * 0.3 + dye3 * 0.2 );

    // Neon dye palette generation: Electric cyan, ultraviolet, hot pink, solar gold
    vec3 c_cyan = vec3( 0.0, 1.0, 0.9 );
    vec3 c_pink = vec3( 1.0, 0.05, 0.6 );
    vec3 c_gold = vec3( 1.0, 0.8, 0.1 );
    vec3 c_purple = vec3( 0.5, 0.0, 1.0 );

    vec3 dye_col = mix( c_cyan, c_pink, sin( fluid_pattern * 6.28 + t ) * 0.5 + 0.5 );
    dye_col = mix( dye_col, c_gold, sin( fluid_pattern * 12.56 - t * 2.0 ) * 0.5 + 0.5 );
    dye_col = mix( dye_col, c_purple, pow( dye3, 3.0 ) );

    // Dynamic dye injection blast on audioKick
    float shock_dist = length( uv );
    // (the sub-bass shifted the rings' phase by up to 6 rad until 02.12.2026: they leapt with every note)
    float shockwave = sin( shock_dist * 16.0 - t * 8.0 ) * exp( -shock_dist * 2.5 );
    float kick_blast = shockwave * audioKick * 2.0;

    // Liquid marbling of input photo
    vec2 photo_warp = st + ( advected_p - p ) * 0.18 * ( 1.0 + audioSwell * 0.8 ); // on the swell (the bass pumped it)
    vec3 photo = img( clamp( photo_warp, 0.0, 1.0 ) );

    // Combine fluid luminescence
    vec3 col = mix( vec3( 0.02, 0.01, 0.04 ), photo * 1.2, 0.45 + 0.3 * audioLevel );
    col += dye_col * ( fluid_pattern * 1.5 ) * ( 0.8 + audioSwell * 0.6 );
    col += kick_blast * vec3( 1.0, 0.4, 0.8 );

    // Fine viscous sparkles on high frequencies
    {
        float gate = smoothstep( 0.3, 0.55, audioHigh ); // eases in instead of switching on at the threshold
                                                         // (02.12.2026: the step read as flicker)
        float sparkle = pow( dye3, 6.0 ) * audioHigh * 3.0 * gate;
        col += vec3( 0.9, 1.0, 1.0 ) * sparkle;
    }

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Film tone mapping
    col = col / ( col + vec3( 0.8 ) );
    col = pow( max( col, 0.0 ), vec3( 0.9 ) );

    fragColor = vec4( col, 1.0 );
}
