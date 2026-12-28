#version 330 core
/*****************************************************************************\
 *                              SupernovaRemnant.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERNOVA REMNANT: A beautiful, chaotic expanding shell of colorful ionized gas from a recent stellar explosion.
 *
 *  The gas filaments ripple and pulse intensely to the music.
 *
 *    audioAdvance -> slow expansion / flight through the gas
 *    audioKick    -> shockwaves propagating through the nebula
 *    audioSwell   -> brightness of the ionized gas
 *    audioChromaHue-> palette offset for the colorful gas layers
 *
 *  Per-activation variety:
 *    gasP float complexity of the gas filaments (0.5..1.5)
 *    shockP float intensity of the shockwaves (0.5..2.0)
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
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float gasP;   ///< Gas knob: complexity of the gas filaments (0.5..1.5).
uniform float shockP; ///< Shock knob: intensity of the shockwaves (0.5..2.0).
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

// Its flight runs on the scene clocks (sceneTime, sceneAdvance): on `time` and `audioAdvance`, counted since the
// program started, a run with the clocks a day ahead found it collapsed (17.10.2026).
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float gp = ( gasP > 0.01 ? gasP : 1.0 );
    float sp = ( shockP > 0.01 ? shockP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float drift = sceneTime * 0.3 + sceneAdvance * 0.5; // (0.5 and 2.0: the filaments raced by, 28.12.2026)

    vec3 ro = vec3( 0.0, 0.0, drift );

    // Slow camera panning across the remnant
    vec3 ta = ro + vec3( sin( sceneTime * 0.1 ) * 0.5, cos( sceneTime * 0.15 ) * 0.3, 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = 0.2 * sin( sceneTime * 0.05 );
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.0 * ww );

    vec3 col = vec3( 0.0 );

    // Core remnant (pulsar or black hole) off in the distance
    vec3 core_color = imgPalette( 0.9 + audioCentroid * 0.1 );

    // Outer expanding gas shells
    // Emission-line identity (H-alpha red outside, O-III teal inside),
    // leaned toward the photo: grey photos made the remnant a grey disc.
    vec3 gas_color1 = mix( vec3( 1.0, 0.25, 0.2 ), imgPalette( 0.2 ), 0.25 ); // outer cool gas
    vec3 gas_color2 = mix( vec3( 0.2, 0.85, 0.8 ), imgPalette( 0.6 ), 0.25 ); // inner hot gas

    float d = 0.0;
    float density_accum = 0.0;
    vec3  p;

    // We render this as a thick volumetric shell
    for ( int i = 0; i < 76; ++i )
    {
        p = ro + rd * d;

        // Simulating an expanding spherical shell structure with turbulence
        // We offset the center far ahead
        vec3  center = vec3( 0.0, 0.0, drift + 15.0 );
        float dist_to_center = length( p - center );

        // Base shell structure (thick region between r=5 and r=10)
        float shell = smoothstep( 12.0, 8.0, dist_to_center ) * smoothstep( 4.0, 8.0, dist_to_center );

        if ( shell > 0.01 )
        {
            // Chaotic filaments inside the shell
            // Filaments are thin ridges of the turbulence, not a fill: a
            // ridged transform turns the smooth fbm into lace.
            float detail = fbm( p * 0.85 * gp - vec3( sceneTime * 0.05 ) );
            float ridge = 1.0 - abs( detail * 2.0 - 1.0 );
            float filament = pow( smoothstep( 0.72, 0.99, ridge ), 2.0 );

            float density = shell * filament * gp;

            if ( density > 0.01 )
            {
                // Color gradient based on distance from center (cooler outside, hotter inside)
                float temp = smoothstep( 12.0, 4.0, dist_to_center );
                // ... and by where the gas lies: whole regions of it shine teal, others red
                float region = fbm( p * 0.22 + 7.0 );
                vec3 local_col = mix( gas_color1, gas_color2, clamp( 0.4 * temp + 5.0 * ( region - 0.47 ), 0.0, 1.0 ) );

                // Shockwaves propagating outward
                // We use distance from center and time/audio to create rippling spheres
                float shock = pow(
                    0.5 + 0.5 * cos( 6.2831853 * ( dist_to_center * 0.6 - sceneTime * 0.5 ) - audioPhase ), 6.0 );
                shock *= ( 0.15 + audioKick ) * 0.8 * sp; // (hard edges at five a second until 28.12.2026)

                local_col += core_color * shock;

                // Illumination from the central remnant
                float lum = ( 1.0 / ( dist_to_center * 0.2 + 1.0 ) ) * ( 1.0 + audioSwell * 2.0 );
                local_col *= lum;

                // Glowing gas is emission, not a curtain: low alpha, so the
                // shell has depth and the far side shows through.
                local_col *= 2.2;
                float alpha = density * 0.16;
                col += local_col * alpha * ( 1.0 - density_accum );
                density_accum += alpha;

                if ( density_accum > 0.95 )
                    break;
            }
        }

        // Step size can be larger outside the shell
        float step_size = max( 0.13, abs( dist_to_center - 8.0 ) * 0.09 );
        d += step_size;
        if ( d > 40.0 )
            break;
    }

    // The central remnant object (tiny but intensely bright)
    vec3  center_dir = normalize( vec3( 0.0, 0.0, drift + 15.0 ) - ro );
    float dot_c = dot( rd, center_dir );
    if ( dot_c > 0.999 )
    {
        float core_int = pow( max( 0.0, dot_c ), 10000.0 ) * 10.0;
        col += core_color * core_int * ( 1.0 + audioKick ) * ( 1.0 - density_accum );
    }

    // Background starfield
    vec3 bg_col = vec3( 0.0 );
    for ( int i = 0; i < 2; ++i )
    {
        float sc = 50.0 + 50.0 * float( i );
        vec3  st = rd * sc;
        vec3  cell = floor( st );
        vec3  f = fract( st ) - 0.5;
        if ( hash11( dot( cell, vec3( 12.3, 45.6, 78.9 ) ) ) > 0.98 )
        {
            bg_col += vec3( 1.0 ) * exp( -length( f ) * length( f ) * 400.0 ) * ( 0.2 + hash11( cell.x ) * 0.8 );
        }
    }
    col += bg_col * ( 1.0 - density_accum ) * ( 0.5 + audioSwell * 0.5 );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
