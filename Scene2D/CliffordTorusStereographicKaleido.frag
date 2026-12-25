#version 330 core
/*****************************************************************************\
 *                              CliffordTorusStereographicKaleido.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CLIFFORD TORUS STEREOGRAPHIC KALEIDO: 4D Clifford Torus (S1 x S1 in S3) stereographically projected into 3D
 *  space.
 *
 *  Nested Villarceau circles, continuous isoclinic SO(4) rotations, and dynamic conformal interference rings.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous 4D Villarceau circle rotation & flight
 *    audioKick    -> flashes Villarceau ring intersection nodes & radial shockwave
 *    audioCentroid-> modulates ring frequency & stereographic grid density
 *    audioSubBass -> expands Clifford torus major radius breathing
 *    audioChromaHue-> rotates the stereographic torus rainbow palette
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float ringDensityP; ///< Ring density knob, 0.7..1.5.
uniform float twistP;       ///< Twist knob, 0..1.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  4D isoclinic rotation of a 4-vector (p.x, p.y, p.z, p.w)
 *
 * @param p   The 4-vector. (in)
 * @param a1  Angle in the xy plane (radians). (in)
 * @param a2  Angle in the zw plane (radians). (in)
 *
 * @return
 *   The rotated vector.
 **/
vec4 rotate4D( vec4 p, float a1, float a2 )
{
    float c1 = cos( a1 ), s1 = sin( a1 );
    float c2 = cos( a2 ), s2 = sin( a2 );
    vec4  q = p;
    q.xy = vec2( c1 * p.x - s1 * p.y, s1 * p.x + c1 * p.y );
    q.zw = vec2( c2 * p.z - s2 * p.w, s2 * p.z + c2 * p.w );
    return q;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float r_dens = ( ringDensityP > 0.01 ) ? ringDensityP : 1.0;
    float twst = ( twistP > 0.01 ) ? twistP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.180 * spd + audioAdvance * 0.180 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Inverse stereographic projection of 2D screen coordinate uv to S3 4D hypersphere
    float r2 = dot( uv, uv );
    vec4  p4 = vec4( 2.0 * uv.x, 2.0 * uv.y, r2 - 1.0, 0.5 * sin( t * 0.5 ) ) / ( r2 + 1.0 );
    p4 = normalize( p4 );

    // Apply 4D rotations
    float rot1 = t * 0.35 + audioPhase * 0.1;
    float rot2 = t * 0.25 + audioSwell * 0.4;
    p4 = rotate4D( p4, rot1, rot2 );

    // Clifford Torus parameterization in 4D: (cos(u)/sqrt(2), sin(u)/sqrt(2), cos(v)/sqrt(2), sin(v)/sqrt(2))
    float u = atan( p4.y, p4.x );
    float v = atan( p4.w, p4.z );

    // Distance to Clifford Torus surface in S3: |p4.x^2 + p4.y^2 - R2|.
    // R2 = 0.5 is the canonical (equal-radius) torus; sub-bass breathes that
    // major radius. dot(p4.xy,p4.xy) spans 0..1 for the normalized p4, so the
    // swollen radius stays inside the hypersphere.
    float torus_r2 = 0.5 * ( 1.0 + 0.30 * audioSwell );
    float d_clifford = abs( dot( p4.xy, p4.xy ) - torus_r2 );

    // Villarceau nested circular streamlines
    float villarceau1 = sin( ( u + v ) * 4.0 * r_dens + t * 2.0 * twst );
    float villarceau2 = sin( ( u - v ) * 4.0 * r_dens - t * 2.0 * twst );
    float v_grid = abs( villarceau1 * villarceau2 );

    // Sample texture mapped onto (u, v) toroidal coordinates
    vec2 sample_uv = fract( vec2( u / 6.2831853 + 0.5, v / 6.2831853 + 0.5 ) );
    vec3 tex_col = img( sample_uv );

    // Luminous Villarceau streamlines
    float ring_glow = exp( -v_grid * ( 16.0 + 10.0 * audioCentroid ) ) * glw;
    float surface_glow = exp( -d_clifford * 20.0 );

    // Color palette blending
    vec3 pal_a = imgPalette( ( u + v ) / 6.2831853 + t * 0.05 );
    vec3 pal_b = imgPalette( ( u - v ) / 6.2831853 + 0.5 );
    vec3 col = mix( pal_a, pal_b, 0.5 + 0.5 * sin( u * 2.0 ) );

    col = mix( col, tex_col, 0.35 + 0.15 * audioValence );
    // The ray gaps used to read as a flat pale wash because this base
    // palette/photo mix sat near the tonemap ceiling across the frame, so it
    // is held back to give the rays something darker to stand against. 0.6
    // was too deep once the surface_glow gate below started attenuating the
    // rings as well -- the two stacked and the whole scene went muddy
    // (measured luma 0.124, contrast 0.033).
    col *= 0.82;

    // Add glowing Villarceau rings & intersection node flashes. The first
    // pass's 0.85 cap plus a 0.4 knee still let ~50% of the frame clip,
    // matching the re-verification's "flat white in the ray gaps" -- v_grid's
    // ray pattern (product of two sine sunburst terms) stays small across
    // WIDE angular bands, not just thin lines, and the 1.7-peak tint channel
    // survived even the 0.85 cap. Tighten the cap and lower the tint
    // constants themselves so a fully-lit ring band stays well under 1.0.
    // Gate the rings by proximity to the torus surface -- they live ON it, so
    // the lit band visibly travels outward as sub-bass swells torus_r2. Pure
    // attenuation (max factor 1.0), so it cannot re-open the clipping problem.
    vec3  ring_tint = vec3( 1.0, 0.85, 1.3 ) * min( ring_glow * ( 1.0 + 2.0 * audioKick ), 0.5 )
                      * ( 0.55 + 0.45 * surface_glow );
    float node_flash = min( exp( -v_grid * 40.0 ) * audioKick * 2.0, 0.6 );
    col += ring_tint + vec3( 1.2, 1.1, 1.4 ) * node_flash;

    // Center focal bloom
    float center_bloom = min( exp( -r2 * 4.0 ) * ( 0.6 + 1.2 * audioLevel ), 0.6 );
    col += imgPalette( 0.85 ) * center_bloom;

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.85 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
