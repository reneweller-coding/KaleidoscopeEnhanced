#version 330 core
/*****************************************************************************\
 *                              BioluminescentOceanSwell.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BIOLUMINESCENT OCEAN SWELL: open-ocean Gerstner swell viewed from a gliding camera above the water, horizon high
 *  in the frame; narrow crest bands glow bioluminescent cyan, the moon adds a specular path, the photo tints sky
 *  reflection and glow.
 *
 *    audioBass/Swell -> wave amplitude    audioKick -> splash + crest flash
 *    audioAdvance    -> forward glide over open water
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

in vec3  vPos;    ///< Position (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in float vCrest;  ///< Crest (from the vertex stage).
in float vHeight; ///< Height (from the vertex stage).
in vec2  vFlow;   ///< Position in the moving water (from the vertex stage).
in float vDepth;  ///< Distance into the scene, world z (from the vertex stage).

uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float bioP;         ///< Bio knob, 0.5..2.2.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioValence; ///< Mood valence: 0 dark .. 1 bright.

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


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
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
    p = fract( p * vec2( 123.34, 345.45 ) );
    p += dot( p, p + 34.345 );
    return fract( p.x * p.y );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float bio = ( bioP > 0.0 ) ? bioP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec3 n = normalize( vNormal );
    vec3 view_dir = normalize( vec3( 0.0, 2.0, 5.0 ) - vPos );
    vec3 light_dir = normalize( vec3( 0.4, 0.8, -0.6 ) );

    // Deep ocean water shading
    vec3 deep_water = vec3( 0.01, 0.03, 0.08 );
    vec3 shallow_water = vec3( 0.02, 0.12, 0.22 );
    vec3 water_base = mix( deep_water, shallow_water, clamp( vHeight + 0.5, 0.0, 1.0 ) );

    // Fresnel reflection of photo sky
    float fresnel = pow( 1.0 - max( dot( view_dir, n ), 0.0 ), 4.0 );
    vec3  ref = reflect( -view_dir, n );
    vec2  sky_uv = ref.xz * 0.2 + 0.5;
    vec3  photo_sky = img( 1.0 - abs( fract( 0.5 * ( sky_uv ) ) * 2.0 - 1.0 ) );

    // Specular highlight from moonlight
    vec3  half_vec = normalize( light_dir + view_dir );
    float spec = pow( max( dot( n, half_vec ), 0.0 ), 64.0 );

    // Bioluminescent dinoflagellate blue-cyan glow on wave crests -- hot audio brightens WITHOUT washing to white.
    // From 0.3 (17.10.2026): the band 0.7 .. 2.2 was all but never reached, and the sea showed no glow at all.
    float bio_intensity = smoothstep( 0.3, 1.3, vCrest );
    vec3  bio_glow_col = palTint(
        mix( vec3( 0.0, 0.8, 1.0 ), vec3( 0.1, 1.0, 0.6 ), sin( vPos.x * 2.0 + time * 3.0 ) * 0.5 + 0.5 ), 0.15, 0.25 );
    bio_glow_col = hueRot( bio_glow_col, 0.5 * sin( hue ) ); // the knob tints the glow, no longer the whole sea
    // Glints: single plankton flaring in the water, drifting with the waves, brighter where the water is stirred.
    vec2  gg = vFlow * 2.6;
    vec2  gi = floor( gg );
    vec2  go = vec2( hash21( gi ), hash21( gi + 7.1 ) ) - 0.5;
    float glint = smoothstep( 0.16, 0.0, length( fract( gg ) - 0.5 - go * 0.6 ) ) * step( 0.55, hash21( gi + 3.3 ) )
                  * ( 0.55 + 0.45 * sin( time * 1.7 + hash21( gi + 9.2 ) * 40.0 ) )
                  * ( 1.0 - smoothstep( 8.0, 18.0, vDepth ) ); // far away they would only shimmer as noise
    vec3  bio_emission = bio_glow_col * ( bio_intensity + glint * ( 1.0 + 1.0 * clamp( vCrest, 0.0, 1.0 ) ) )
                         * ( 0.9 + 0.8 * audioKick ) * bio * glw;

    // Subsurface scattering glow
    float sss = smoothstep( -0.2, 0.8, vHeight ) * ( 1.0 - n.y );
    vec3  sss_col = vec3( 0.05, 0.35, 0.45 ) * sss;

    vec3 col = water_base + photo_sky * fresnel * 0.8 + vec3( 1.0 ) * spec * 0.9 + bio_emission + sss_col;

    // Haze toward the horizon, dark at the very edge so the sea meets the night sky without a seam.
    vec3 haze = mix( vec3( 0.015, 0.03, 0.055 ), vec3( 0.0 ), smoothstep( 30.0, 40.0, vDepth ) );
    col = mix( col, haze, smoothstep( 8.0, 34.0, vDepth ) );
    col /= 1.0 + 0.32 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( col, 1.0 );
}
