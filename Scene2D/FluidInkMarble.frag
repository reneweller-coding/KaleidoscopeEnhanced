#version 330 core
/*****************************************************************************\
 *                              FluidInkMarble.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FLUID INK MARBLE: 100% Full-screen liquid hydrodynamics & reaction-diffusion surface.
 *
 *  Loaded photos act as vibrant floating inks in turbulent vorticity and Curl-Noise fluid streams.
 *
 *    audioKick    -> radial liquid splash & shockwaves
 *    audioFlux    -> turbulent swirl generation & fluid vorticity
 *    audioValence -> color temperature & palette shifting
 *    audioSwell   -> fluid expansion & flow velocity
 *
 *  Per-activation variety (0 = default):
 *    viscosityP float liquid viscosity multiplier (0 -> 1.0; 0.5..1.8)
 *    swirlP     float vorticity swirl intensity   (0 -> 1.0; 0.6..2.0)
 *    flowP      float fluid flow speed multiplier (0 -> 1.0; 0.4..1.6)
 *    hueP       float global hue rotation         (0 -> none; 0..6.28)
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
uniform float audioSubBass;  ///< Sub-bass band level, 0..1.
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioFlux;     ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float viscosityP;     ///< Viscosity knob: liquid viscosity multiplier (0 -> 1.0; 0.5..1.8).
uniform float swirlP;         ///< Swirl knob, 0..1.
uniform float flowP;          ///< Flow knob: fluid flow speed multiplier (0 -> 1.0; 0.4..1.6).
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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
    p = fract( p * vec2( 234.34, 435.14 ) );
    p += dot( p, p + 54.23 );
    return fract( p.x * p.y );
}

/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value.
 **/
float noise2D( vec2 p )
{
    vec2 i = floor( p );
    vec2 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    float a = hash21( i );
    float b = hash21( i + vec2( 1.0, 0.0 ) );
    float c = hash21( i + vec2( 0.0, 1.0 ) );
    float d = hash21( i + vec2( 1.0, 1.0 ) );
    return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}

/**  Compute 2D Curl Noise for divergence-free incompressible fluid simulation
 *
 * @param p  The point. (in)
 *
 * @return
 *   The flow vector.
 **/
vec2 curlNoise( vec2 p )
{
    float eps = 0.005;
    float n1 = noise2D( p + vec2( 0.0, eps ) );
    float n2 = noise2D( p - vec2( 0.0, eps ) );
    float n3 = noise2D( p + vec2( eps, 0.0 ) );
    float n4 = noise2D( p - vec2( eps, 0.0 ) );

    float dx = ( n1 - n2 ) / ( 2.0 * eps );
    float dy = ( n3 - n4 ) / ( 2.0 * eps );

    return vec2( dy, -dx );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float visc = ( viscosityP > 0.0 ) ? viscosityP : 1.0;
    float swrl = ( swirlP > 0.0 ) ? swirlP : 1.0;
    float flw = ( flowP > 0.0 ) ? flowP : 1.0;

    vec2 st = gl_FragCoord.xy / resolution;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Multiscale fluid displacement
    vec2  v = vec2( 0.0 );
    float scale = 2.5;
    float weight = 0.5;

    float flow_time = time * 0.3 * flw + audioAdvance * 0.2;

    for ( int i = 0; i < 4; ++i )
    {
        vec2 curl = curlNoise( p * scale + vec2( flow_time, -flow_time * 0.5 ) );
        v += curl * weight;
        scale *= 2.1;
        weight *= 0.5 * visc;
    }

    // Audio-driven splash ripples from kick drum
    float r = length( p );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float splash_wave = sin( r * 18.0 - time * 6.0 ) * exp( -r * 2.5 ) * audioSwell * 0.15;
    vec2  splash_disp = normalize( p + 1e-5 ) * splash_wave;

    // Advect texture UV coordinates through fluid velocity field
    vec2 fluid_uv = st + ( v * 0.12 * swrl + splash_disp );
    // (03.12.2026: the frame follows the slow swell, V7d)
    fluid_uv += vec2( sin( flow_time + audioSwell ), cos( flow_time * 0.8 ) ) * 0.02;

    // Sample source ink texture
    vec3 ink_col = img( 1.0 - abs( fract( 0.5 * ( fluid_uv ) ) * 2.0 - 1.0 ) );

    // Marble sheen lighting (pseudo 3D heightfield gradient from fluid velocity)
    float height = length( v );
    vec2  grad = vec2(
        length( curlNoise( p * 5.0 + vec2( 0.01, 0.0 ) ) ) - height,
        length( curlNoise( p * 5.0 + vec2( 0.0, 0.01 ) ) ) - height );

    vec3  normal = normalize( vec3( -grad * 10.0, 1.0 ) );
    vec3  light_dir = normalize( vec3( 0.5, 0.8, 1.0 ) );
    float specular = pow( max( dot( normal, light_dir ), 0.0 ), 12.0 ) * 0.4 * ( 1.0 + audioKick );

    vec3 final_col = ink_col + vec3( specular );

    // Color reaction based on audio valence & centroid
    vec3 shift_col = imgPalette( 0.30 * audioValence ) * 1.3;
    final_col = mix( final_col, final_col * shift_col * 1.4, 0.25 * audioSwell );

    if ( hueP > 0.0 )
    {
        final_col = hueRot( final_col, hueP );
    }

    fragColor = vec4( final_col, 1.0 );
}
