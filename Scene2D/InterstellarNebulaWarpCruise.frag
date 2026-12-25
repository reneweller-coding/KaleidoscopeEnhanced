#version 330 core
/*****************************************************************************\
 *                              InterstellarNebulaWarpCruise.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  INTERSTELLAR NEBULA WARP CRUISE: Volumetric 3D FBM raymarching flight through dense stellar nursery emission
 *  nebulae (Pillars of Creation) with self-luminous protostellar cores, cosmic absorption dust lanes, and spectral
 *  gas clouds.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous forward cruising through the nebula clouds
 *    audioKick    -> flashes interior protostar fusion cores & gas ionization bursts
 *    audioCentroid-> sharpens volumetric dust lane turbulence resolution
 *    audioSubBass -> expands nebula density volume breathing
 *    audioChromaHue-> steers the ionized oxygen/hydrogen/sulfur spectral palette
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
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;   ///< Speed knob, 0..1.
uniform float densityP; ///< Density knob, 0..1.
uniform float starsP;   ///< Stars knob, 0.7..1.5.
uniform float glowP;    ///< Glow / afterglow knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853 + hueP;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  3D Procedural FBM noise for volumetric nebula clouds
 *
 * @param p  The point. (in)
 * @param t  Drift phase. (in)
 *
 * @return
 *   The noise value, about 0..1.
 **/
float fbm3D( vec3 p, float t )
{
    float f = 0.0;
    float amp = 0.5;
    vec3  q = p + vec3( 0.0, 0.0, t * 0.2 );

    for ( int i = 0; i < 4; ++i )
    {
        f += amp * ( sin( q.x ) * cos( q.y ) + sin( q.y ) * cos( q.z ) + sin( q.z ) * cos( q.x ) );
        q = q * 2.05 + vec3( 1.2, 3.4, 5.6 );
        // Persistence, NOT lacunarity, carries the brightness: q already holds
        // the drift offset t*0.2, so an audio-varying lacunarity would rescale
        // that accumulated phase every frame. Holding more amplitude in the
        // upper octaves sharpens the dust-lane filigree the same way.
        amp *= 0.5 + 0.12 * audioCentroid;
    }
    return f;
}

/**  Pseudo-random number 0..1 from a 3D point (sine-free, so it holds its precision).
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.1031 );
    p += dot( p, p.zyx + 31.32 );
    return fract( ( p.x + p.y ) * p.z );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float dens = ( densityP > 0.01 ) ? densityP : 1.0;
    float str_mod = ( starsP > 0.01 ) ? starsP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    // The scene's own clocks: `time` and `audioAdvance` count since the program started, and the cruise ran some
    // thousands of units deep after a long show (17.10.2026).
    float t = sceneTime * 0.192 * spd + sceneAdvance * 0.192 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Camera cruise position through cosmic gas cloud
    vec3 ro = vec3( sin( t * 0.3 ) * 0.6, cos( t * 0.25 ) * 0.4, t * 2.0 );
    vec3 rd = normalize( vec3( uv, 1.2 + 0.2 * sin( audioSwell * 2.0 ) ) );

    vec3  col_acc = vec3( 0.0 );
    float trans_acc = 1.0;
    // A start offset per pixel (interleaved gradient noise): a fixed 0.12 step without it drew the gas in
    // concentric slices.
    float tot_dist = 0.12 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );

    // Volumetric raymarching loop
    for ( int i = 0; i < 44; ++i )
    {
        vec3 p = ro + rd * tot_dist;

        float gas_noise = fbm3D( p * 0.8, t );
        // Sub-bass swells the cloud volume; the same factor also feeds the
        // Beer-Lambert absorption below, so thicker gas self-shadows instead of
        // simply glowing brighter.
        float gas_density = smoothstep( -0.2, 0.8, gas_noise ) * ( 0.04 * dens + 0.03 * audioLevel )
                            * ( 1.0 + 0.3 * audioSubBass );

        if ( gas_density > 0.001 )
        {
            // Protostellar cores inside the gas: a soft round glow around a jittered point in a half-unit cell.
            // Were sin(dot(p, k))^32 -- parallel planes, which the view cut into concentric arcs (17.10.2026).
            vec3  sc = floor( p * 2.0 );
            float star_spark = 0.0;
            if ( hash13( sc ) > 0.93 )
            {
                vec3 sp3 = ( sc + 0.25 + 0.5 * vec3( hash13( sc + 1.7 ), hash13( sc + 4.1 ), hash13( sc + 9.3 ) ) )
                           * 0.5;
                star_spark = exp( -dot( p - sp3, p - sp3 ) / 0.02 ) * str_mod;
            }

            // Emission color gradient based on gas temperature
            vec3 pal_gas = imgPalette( gas_noise * 0.4 + p.z * 0.05 );
            vec3 gas_emission = mix( vec3( 0.2, 1.1, 1.6 ), vec3( 1.8, 0.4, 0.9 ),
                                     clamp( gas_noise * 0.5 + 0.5, 0.0, 1.0 ) );
            gas_emission = mix( gas_emission, pal_gas, 0.45 );

            vec3 gas_color = gas_emission + vec3( 1.8, 1.7, 1.2 ) * star_spark * ( 1.0 + 1.5 * audioKick ) * glw;

            // Light integration with Beer-Lambert absorption
            // The kick lifts the gas by up to 60 % (was 200 %: the whole frame flashed on every kick).
            col_acc += gas_color * gas_density * trans_acc * ( 1.0 + 0.6 * audioKick );
            trans_acc *= ( 1.0 - gas_density * 2.0 );

            if ( trans_acc < 0.02 )
                break;
        }

        tot_dist += 0.12;
    }

    // Background cosmic space texture
    // Mirrored repeat: fract() cut the photo into tiles with hard edges.
    vec2 sky_uv = abs( fract( ( uv * 0.3 + vec2( t * 0.02, 0.0 ) ) * 0.5 ) * 2.0 - 1.0 );
    vec3 bg_tex = img( sky_uv );
    vec3 final_col = bg_tex * 0.25 * trans_acc + col_acc;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( final_col, 0.0, 1.0 ), 1.0 );
}
