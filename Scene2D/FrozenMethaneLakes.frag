#version 330 core
/*****************************************************************************\
 *                              FrozenMethaneLakes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FROZEN METHANE LAKES: The surface of an icy moon (like Titan).
 *
 *  Still, alien lakes of liquid methane reflect the colossal, ringed gas giant hanging in the sky. Gentle alien
 *  winds and distant ring-glints pulse to the audio.
 *
 *    audioAdvance -> gentle panning across the landscape
 *    audioKick    -> flashes from meteor impacts on the rings
 *    audioSwell   -> ambient brightness of the rings and reflection
 *    audioChromaHue-> palette offset for the icy landscape
 *
 *  Per-activation variety:
 *    iceP float ruggedness of the icy terrain (0.5..1.5)
 *    ringP float brightness and size of the planetary rings (0.5..2.0)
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

uniform float iceP;  ///< Ice knob: ruggedness of the icy terrain (0.5..1.5).
uniform float ringP; ///< Ring knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float ip = ( iceP > 0.01 ? iceP : 1.0 );
    float rp = ( ringP > 0.01 ? ringP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    vec3 col = vec3( 0.0 );

    vec3 ice_color = vec3( 0.1, 0.15, 0.2 );                   // Cold, dark ice
    vec3 methane_color = imgPalette( 0.3 );                    // Opaque, dark liquid
    vec3 sky_color = vec3( 0.02, 0.05, 0.1 );                  // Hazy atmosphere
    vec3 ring_color = imgPalette( 0.8 + audioCentroid * 0.1 ); // Bright icy rings

    float drift = time * 0.2 + audioAdvance * 0.5;

    // Horizon line
    float horizon = -0.1;

    // 1. The Sky (Gas giant and rings)
    vec3 sky_render = vec3( 0.0 );

    // We render the sky first so we can reflect it
    vec2 sky_uv = uv;
    // For reflection later, we will flip uv.y

    // Function to render the sky
    // We define it inline since we need it twice (direct and reflection)

    // Let's create a sky mask based on uv.y
    if ( uv.y > horizon )
    {
        // Direct sky
        sky_uv = uv;
    }
    else
    {
        // Reflected sky (distorted by calm ripples)
        float d_plane = 0.1 / abs( uv.y - horizon );
        vec2  plane_uv = vec2( uv.x * d_plane + drift, d_plane - drift );

        // Very slow, viscous ripples (methane is cold and dense)
        float ripples = fbm( vec3( plane_uv * 2.0, time * 0.1 ) ) * 0.02;

        sky_uv = vec2( uv.x + ripples, 2.0 * horizon - uv.y + ripples );
    }

    // Draw the Gas Giant
    vec2  planet_pos = vec2( 0.3, horizon + 0.3 );
    float d_planet = length( sky_uv - planet_pos );
    float planet_rad = 0.4 * rp;

    if ( d_planet < planet_rad )
    {
        // Planet surface (bands)
        float bands = sin( ( sky_uv.y - planet_pos.y ) * 30.0 + fbm( vec3( sky_uv * 5.0, time * 0.01 ) ) * 2.0 );
        sky_render = mix( ice_color, ring_color * 0.5, smoothstep( -1.0, 1.0, bands ) );

        // Edge shadow
        sky_render *= smoothstep( planet_rad, planet_rad * 0.8, d_planet );
    }
    else
    {
        // Atmospheric haze
        sky_render = sky_color * ( 0.2 + audioSwell * 0.2 );
    }

    // Draw the majestic rings
    // The rings are an ellipse intersecting the planet
    vec2 ring_center = planet_pos;
    // Tilt the rings
    mat2 ring_rot = mat2( cos( 0.3 ), -sin( 0.3 ), sin( 0.3 ), cos( 0.3 ) );
    vec2 ruv = ring_rot * ( sky_uv - ring_center );

    // Ellipse distance approximation
    float d_ring = length( vec2( ruv.x, ruv.y * 5.0 ) ); // stretched Y

    if ( d_ring > 0.4 * rp && d_ring < 0.8 * rp )
    {
        // We are in the ring plane
        // Determine if we are in front of or behind the planet
        // ruv.y > 0 means the back half, ruv.y < 0 means front half
        bool is_front = ruv.y < 0.0;

        if ( is_front || d_planet > planet_rad )
        {
            // Ring texture (radial noise)
            float ring_tex = fbm( vec3( d_ring * 20.0, 0.0, 0.0 ) );

            // Mask out gaps in the rings
            float gaps = sin( d_ring * 100.0 ) * sin( d_ring * 50.0 );

            if ( gaps > 0.0 )
            {
                // Flash on kick (meteor impacts in the rings)
                // the selection fades into the next one over the interval instead of switching in a frame (the jump
                // screening of 02.12.2026)
                float sel = time * 4.00;
                float ring_flash = mix( step( 0.95, hash11( floor( ruv.x * 10.0 ) + floor( sel ) ) ),
                                        step( 0.95, hash11( floor( ruv.x * 10.0 ) + floor( sel ) + 1.0 ) ),
                                        smoothstep( 0.0, 1.0, fract( sel ) ) )
                                   * audioKick * 3.0 * rp;

                vec3 local_ring_col = ring_color * ( 0.5 + ring_tex * 0.5 ) * ( 1.0 + audioSwell ) * gaps;
                local_ring_col += ring_color * ring_flash;

                // Additive blend for rings
                sky_render += local_ring_col;
            }
        }
    }

    // 2. The Landscape (Ice and Methane Lakes)
    if ( uv.y < horizon )
    {
        float d_plane = 0.1 / abs( uv.y - horizon );
        vec2  plane_uv = vec2( uv.x * d_plane + drift, d_plane - drift );

        // Terrain height (Islands of ice vs lakes)
        float terrain = fbm( vec3( plane_uv * 2.0, 0.0 ) );

        // Smooth threshold to separate land and liquid
        float shore = smoothstep( 0.4, 0.5, terrain );

        // Ice land
        vec3 land_col = ice_color * ( 0.5 + fbm( vec3( plane_uv * 10.0, 0.0 ) ) * 0.5 ) * ip;

        // Methane lake (reflects the sky)
        // Methane is dark, so reflection is prominent
        vec3 lake_col = mix( methane_color * 0.2, sky_render, 0.8 );

        // Combine land and lake
        vec3 surface_col = mix( lake_col, land_col, shore );

        // Distance fog / haze (thick atmosphere)
        float fog = exp( -d_plane * 0.5 );
        col = mix( sky_color, surface_col, fog );
    }
    else
    {
        // We look at the sky
        col = sky_render;
    }

    // Overall atmospheric haze
    col += sky_color * 0.1 * ( 1.0 + audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
