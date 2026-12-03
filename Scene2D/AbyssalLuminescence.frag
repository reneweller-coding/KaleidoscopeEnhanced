#version 330 core
/*****************************************************************************\
 *                              AbyssalLuminescence.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ABYSSAL LUMINESCENCE: Deep ocean bioluminescent ecosystem with undulating siphonophores, translucent glowing
 *  tentacles, underwater volumetric caustic sunbeams, deep thermal marine snow, and organic fluid currents.
 *
 *    audioHigh    -> sparks bioluminescent marine snow & plankton flashes
 *    audioSwell   -> thickens volumetric oceanic mist & caustic ray depth; the photo bell's wobble
 *    audioKick    -> ignites bright chromatic bioluminescent discharge
 *
 *  Per-activation variety:
 *    depthP     float ocean abyss fog density           (0.6..1.8)
 *    tentacleP  float tentacle curl complexity          (0.5..2.0)
 *    glowP      float bioluminescent emission intensity (0.5..2.0)
 *    hueP       float marine color grading offset       (0..6.28)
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
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioFlux;     ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float depthP;         ///< Depth knob, 0..1.
uniform float tentacleP;      ///< Tentacle knob: tentacle curl complexity, 0.5..2.
uniform float glowP;          ///< Glow / afterglow knob, 0..1.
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
    p = fract( p * vec2( 234.34, 435.345 ) );
    p += dot( p, p + 34.23 );
    return fract( p.x * p.y );
}

/**  2D simplex-style smooth noise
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

/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0;
    float a = 0.5;
    mat2  rot = mat2( 0.8, 0.6, -0.6, 0.8 );
    for ( int i = 0; i < 4; ++i )
    {
        v += a * noise( p );
        p = rot * p * 2.05 + vec2( 1.2, 3.4 );
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dpth = ( depthP > 0.0 ) ? depthP : 1.0;
    float tent = ( tentacleP > 0.0 ) ? tentacleP : 1.0;
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.3 + audioAdvance * 0.12;

    // Deep oceanic background color gradient
    vec3 col = mix( vec3( 0.005, 0.02, 0.06 ), vec3( 0.0, 0.08, 0.16 ), uv.y + 0.5 );

    // Volumetric underwater caustic light shafts piercing the deep
    vec2  caustic_uv = uv * 3.5 + vec2( 0.0, t * 0.2 );
    float caustics1 = fbm( caustic_uv * 1.5 + vec2( sin( t * 0.4 ), cos( t * 0.3 ) ) );
    float caustics2 = fbm( caustic_uv * 2.5 - vec2( cos( t * 0.5 ), sin( t * 0.4 ) ) );
    float caustic_beams = pow( caustics1 * caustics2, 1.4 ) * ( 0.8 + audioSwell * 0.6 );
    col += vec3( 0.05, 0.4, 0.7 ) * caustic_beams * smoothstep( -0.6, 0.8, uv.y + 0.4 );

    // Multi-arm bioluminescent siphonophore tentacles
    int  arms = 8;
    vec3 tentacle_col = vec3( 0.0 );

    for ( int i = 0; i < arms; ++i )
    {
        float arm_angle = float( i ) * ( 6.2831853 / float( arms ) );
        float arm_phase = t * 0.8 + float( i ) * 0.785;

        // Organic sinusoidal curving coordinate
        vec2 p = uv;

        // Bell anchor point floating gently in water
        vec2 bell_center = vec2( sin( t * 0.5 + float( i ) ) * 0.25, cos( t * 0.4 + float( i ) * 0.5 ) * 0.15 );
        p -= bell_center;

        // Polar coordinates
        float r = length( p );
        float a = atan( p.y, p.x );

        // Sinusoidal wave ripple along tentacle.  audioPhase (integrated) keeps
        // the ripple musical without the per-frame shape jitter a raw level
        // term produced -- the ribbons used to twitch with every bass frame.
        float wave = sin( r * 12.0 * tent - arm_phase * 1.2 - audioPhase * 0.7 );
        float d_angle = mod( a - arm_angle + 3.14159, 6.2831853 ) - 3.14159;

        // Distance to curved tentacle ribbon
        float tent_dist = abs( d_angle * r - wave * 0.04 * ( 1.0 + r * 1.5 ) );

        // Bioluminescent glowing filament.  Exponential profile: the old
        // Lorentzian tails of eight arms summed to solid white BETWEEN the
        // arms; exp() dies off before the neighbours meet.
        float glow = 1.1 * exp( -tent_dist * 70.0 )
                     + 0.0006 / ( tent_dist * tent_dist + 0.0003 );
        // All eight arms converge at the bell centre; hollow the core out or
        // their sum turns the middle of the frame into a solid white blob.
        glow *= smoothstep( 0.03, 0.18, r );

        // Color variation along tentacle length: cyan to magenta/electric blue
        vec3 arm_c = imgPalette( ( r * 6.0 + arm_phase ) * 0.159 ) * 1.4;
        arm_c = mix( arm_c, imgPalette( 0.5 + 0.1 * float( i ) ) * 1.3, sin( float( i ) + t ) * 0.35 + 0.35 );

        // Bell nodes & pulsating photophores along the filament
        float nodes = pow( sin( r * 24.0 - arm_phase * 3.0 ) * 0.5 + 0.5, 8.0 );
        glow += nodes * ( 0.005 / ( tent_dist + 0.0015 ) )
                * ( 1.0 + audioKick * 0.4 ) * smoothstep( 0.03, 0.18, r );

        tentacle_col += arm_c * glow * exp( -r * ( 1.2 * dpth ) );
    }

    // Soft-compress the summed arms: crossings stay luminous, never clipped.
    tentacle_col = tentacle_col / ( 1.0 + 0.6 * tentacle_col );
    col += tentacle_col * glw * 0.8;

    // Organic photo integration: subtle undulating jellyfish bell overlay
    float bell_r = length( uv - vec2( 0.0, 0.1 + 0.05 * sin( t * 1.5 ) ) );
    if ( bell_r < 0.7 )
    {
        // the wobble's depth on the slow swell (on the bass, until 02.12.2026, the photo wobbled with every hit)
        vec2  dist_uv = st + vec2( sin( uv.y * 10.0 + t ), cos( uv.x * 10.0 + t ) ) * 0.02 * ( 1.0 + audioSwell );
        vec3  bell_img = img( clamp( dist_uv, 0.0, 1.0 ) );
        float bell_mask = smoothstep( 0.7, 0.2, bell_r ) * ( 0.12 + 0.18 * audioLevel );
        col += bell_img * bell_mask * vec3( 0.4, 0.9, 1.0 );
    }

    // Marine snow & sparkling bioluminescent dinoflagellates
    vec2  snow_uv = st * vec2( 40.0, 25.0 ) + vec2( t * 0.5, -t * 1.2 );
    vec2  snow_id = floor( snow_uv );
    float snow_rand = hash21( snow_id );
    if ( snow_rand > 0.92 )
    {
        vec2  snow_pos = fract( snow_uv ) - 0.5;
        float snow_dist = length( snow_pos );
        float snow_glow = smoothstep( 0.18, 0.0, snow_dist );
        float snow_blink = pow( sin( snow_rand * 100.0 + t * 4.0 ) * 0.5 + 0.5, 6.0 );

        vec3 snow_col = ( snow_rand > 0.97 ) ? vec3( 0.2, 1.0, 0.6 ) : vec3( 0.3, 0.8, 1.0 );
        col += snow_col * snow_glow * snow_blink * ( 1.0 + audioHigh * 0.9 ); // (from 2.5: the calm bench over the
                                                                              // SpaceAmbient preset, 03.12.2026)
    }

    // Audio-reactive bioluminescent discharge on heavy kicks
    {
        float gate = smoothstep( 0.2, 0.9, audioKick ); // eases in instead of switching on at the threshold
                                                        // (02.12.2026: the step read as flicker)
        // half as strong (02.12.2026: the glow over the dark water was the jump screening's most flagged frame)
        col += vec3( 0.1, 0.7, 1.0 ) * audioKick * 0.25 * exp( -length( uv ) * 2.0 ) * gate;
    }

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Underwater vignette & deep ocean abyss falloff
    vec2  v_uv = st * ( 1.0 - st.yx );
    float vig = v_uv.x * v_uv.y * 15.0;
    col *= clamp( pow( vig, 0.3 ), 0.0, 1.0 );

    fragColor = vec4( col, 1.0 );
}
