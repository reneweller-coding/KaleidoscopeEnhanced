#version 330 core
/*****************************************************************************\
 *                              RogueWanderer.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ROGUE WANDERER: An icy, dark planet drifting entirely without a star in the cold depths of interstellar space.
 *
 *  It is illuminated only by intensely glowing volcanic fissures that pulse to the beat.
 *
 *    audioAdvance -> slow rotation of the rogue planet
 *    audioKick    -> volcanic eruptions and fissure flashes
 *    audioSwell   -> ambient glow of the magma under the ice
 *    audioChromaHue-> palette offset for the volcanic energy
 *
 *  Per-activation variety:
 *    iceP float roughness of the icy surface (0.5..1.5)
 *    magmaP float intensity of the glowing fissures (0.5..2.0)
 *    hueP float palette offset (0..6.28)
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float iceP;   ///< Ice knob: roughness of the icy surface (0.5..1.5).
uniform float magmaP; ///< Magma knob: intensity of the glowing fissures (0.5..2.0).
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Smooth value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float noise( vec3 p )
{
    vec3 i = floor( p );
    vec3 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(
        mix( mix( hash11( n + 0.0 ), hash11( n + 1.0 ), f.x ),
             mix( hash11( n + 57.0 ), hash11( n + 58.0 ), f.x ), f.y ),
        mix( mix( hash11( n + 113.0 ), hash11( n + 114.0 ), f.x ),
             mix( hash11( n + 170.0 ), hash11( n + 171.0 ), f.x ), f.y ),
        f.z );
}

/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec3 p )
{
    float f = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        f += a * noise( p );
        p *= 2.0;
        a *= 0.5;
    }
    return f;
}

/**  Ridged noise for sharp ice cracks
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value.
 **/
float ridged( vec3 p )
{
    float f = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        f += a * ( 1.0 - abs( noise( p ) * 2.0 - 1.0 ) );
        p *= 2.0;
        a *= 0.5;
    }
    return f;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float ip = ( iceP > 0.01 ? iceP : 1.0 );
    float mp = ( magmaP > 0.01 ? magmaP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    vec3 col = vec3( 0.0 );
    vec3 ice_color = vec3( 0.02, 0.05, 0.1 ); // Deep, dark, frozen blue
    vec3 magma_color = max( imgPalette( 0.8 + audioCentroid * 0.1 ), vec3( 0.60, 0.24, 0.08 ) ); // Hot glowing fissures

    // Planet parameters
    vec2  planet_center = vec2( 0.0 );
    float planet_rad = 0.8;
    float dist = length( uv - planet_center );

    // Slow rotation
    float rot = time * 0.05 + audioAdvance * 0.2;
    mat2  rot_m = mat2( cos( rot ), -sin( rot ), sin( rot ), cos( rot ) );

    // Deep space background (extremely sparse/dark)
    if ( dist > planet_rad )
    {
        // Round, jittered stars: brightening whole floor() cells gives SQUARES
        // (the repeatedly reported "giant pixel" fault).
        vec2  sgrid = uv * 55.0;
        vec2  sid = floor( sgrid );
        vec2  sfr = fract( sgrid ) - 0.5;
        float sh = fract( sin( dot( sid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        if ( sh > 0.90 )
        {
            vec2  spos = ( vec2( fract( sh * 7.31 ), fract( sh * 13.7 ) ) - 0.5 ) * 0.8;
            float sd2 = dot( sfr - spos, sfr - spos );
            float stw = 0.7 + 0.3 * sin( time * ( 1.0 + 2.0 * fract( sh * 29.0 ) ) + sh * 40.0 );
            col += vec3( 1.0 ) * exp( -sd2 * 250.0 ) * stw * ( 0.35 + audioSwell * 0.3 );
        }

        // Faint outgassing from the planet hitting the vacuum
        float atmos = exp( -( dist - planet_rad ) * 15.0 );
        float gas_noise = fbm( vec3( rot_m * uv * 10.0, time * 0.1 ) );
        col += magma_color * atmos * gas_noise * 0.2 * ( 0.5 + audioSwell );
    }
    else
    {
        // We are on the planet surface
        // Map 2D to 3D sphere
        float z = sqrt( max( 0.0, planet_rad * planet_rad - dist * dist ) );
        vec3  p3 = vec3( uv.x, uv.y, z );

        // Apply rotation
        p3.xz = mat2( cos( rot ), -sin( rot ), sin( rot ), cos( rot ) ) * p3.xz;
        p3.yz = mat2( cos( 0.2 ), -sin( 0.2 ), sin( 0.2 ), cos( 0.2 ) ) * p3.yz; // static tilt

        // Generate ice surface
        float surface_noise = fbm( p3 * 4.0 * ip );

        // Generate deep cracks/fissures (we use ridged noise inverted)
        // High values are the bottom of the cracks
        float cracks = ridged( p3 * 5.0 );
        cracks = smoothstep( 0.7, 0.9, cracks ); // only show the deepest cuts

        // Add secondary smaller cracks
        float small_cracks = ridged( p3 * 15.0 );
        small_cracks = smoothstep( 0.8, 1.0, small_cracks ) * 0.5;

        float total_cracks = max( cracks, small_cracks );

        // Magma pulsing through the cracks
        // Flowing noise inside the cracks
        float magma_flow = fbm( vec3( p3 * 20.0 + vec3( 0.0, time + audioAdvance, 0.0 ) ) );
        float magma_glow = total_cracks * ( 0.2 + magma_flow * 0.8 ) * mp;

        // Kicks cause eruptions/flashes in the magma
        // The erupting stripes fade into the next draw (they were re-rolled four times a second and switched in a
        // frame) and flare half as much (the jump screening of 02.12.2026).
        float sel = time * 4.00;
        float eruption = mix( step( 0.9, hash11( floor( p3.x * 5.0 ) + floor( sel ) ) ),
                              step( 0.9, hash11( floor( p3.x * 5.0 ) + floor( sel ) + 1.0 ) ),
                              smoothstep( 0.0, 1.0, fract( sel ) ) );
        magma_glow *= ( 1.0 + eruption * audioKick * 2.5 );

        // Subsurface scattering (ice glowing from the magma underneath)
        float subsurface = smoothstep( 0.5, 0.8, ridged( p3 * 5.0 ) ) * 0.5;

        // Combine surface
        vec3 surface_col = mix( ice_color * ( 0.5 + surface_noise * 0.5 ), magma_color, magma_glow );
        surface_col += magma_color * subsurface * ( 0.5 + audioSwell ) * mp;

        // Limb darkening (it's dark space, no sun, only internal light)
        float limb = smoothstep( planet_rad, planet_rad * 0.5, dist );

        col += surface_col * limb;
    }

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
