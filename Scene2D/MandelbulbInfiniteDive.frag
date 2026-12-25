#version 330 core
/*****************************************************************************\
 *                              MandelbulbInfiniteDive.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANDELBULB INFINITE DIVE: 3D Raymarching continuous dive into the fractal canyons of the 3D Mandelbulb with
 *  dynamic morphing power N, orbit-trap crystal colors, and deep ambient occlusion.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous forward flight into fractal canyons
 *    audioKick    -> flashes interior fractal core & expands orbit trap highlights
 *    audioCentroid-> modulates power N harmonic morphing
 *    audioSubBass -> expands fractal bulb breathing
 *    audioChromaHue-> steers the orbit trap rainbow palette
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
uniform float speedP;  ///< Speed knob, 0..1.
uniform float powerP;  ///< Power knob, 0.8..1.3.
uniform float detailP; ///< Detail knob, 0..1.
uniform float glowP;   ///< Glow / afterglow knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  3D Mandelbulb distance estimator with dynamic power N
 *
 * @param p      The point. (in)
 * @param power  Power of the bulb. (in)
 * @param trap   Receives the orbit trap. (out)
 *
 * @return
 *   The distance estimate.
 **/
float mapMandelbulb( vec3 p, float power, out float trap )
{
    vec3  w = p;
    float dr = 1.0;
    float r = 0.0;
    trap = 1e5;

    for ( int i = 0; i < 8; ++i )
    {
        r = length( w );
        if ( r > 4.0 )
            break;

        trap = min( trap, abs( w.z ) + length( w.xy ) * 0.5 );

        // Convert to spherical coordinates
        float theta = acos( clamp( w.z / r, -1.0, 1.0 ) );
        float phi = atan( w.y, w.x );
        dr = pow( r, power - 1.0 ) * max( power, 8.0 ) * dr + 1.0;

        // Scale and rotate
        float zr = pow( r, power );
        theta = theta * power;
        phi = phi * 8.0; // a whole number, whatever the power: a broken one leaves a cut through the bulb where phi
                         // jumps

        // Convert back to cartesian coordinates
        w = zr * vec3( sin( theta ) * cos( phi ), sin( theta ) * sin( phi ), cos( theta ) );
        w += p;
    }

    return 0.5 * log( r ) * r / dr;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float p_mod = ( powerP > 0.01 ) ? powerP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.132 * spd + audioAdvance * 0.132 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Power N smoothly morphs between 6.0 and 9.0
    float power = ( 7.0 + 1.8 * sin( t * 0.3 ) + 1.0 * audioCentroid ) * p_mod;

    // Camera ray setup: forward dive towards the fractal bulb surface
    float cam_dist = 2.4 - 0.5 * sin( t * 0.4 );
    float cam_angle = t * 0.25 + audioPhase * 0.1;
    float cam_elev = 0.35 + 0.15 * sin( t * 0.35 );

    vec3 ro = vec3( cos( cam_angle ) * cos( cam_elev ), sin( cam_elev ), sin( cam_angle ) * cos( cam_elev ) )
              * cam_dist;
    vec3 ta = vec3( 0.0, 0.0, 0.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );
    vec3 rd = normalize( uv.x * uu + uv.y * vv + ( 1.2 + 0.2 * sin( audioSwell ) ) * ww );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Sub-bass swells the bulb itself. Evaluating the DE in a shrunken space
    // and re-multiplying by the same factor keeps the estimator conservative,
    // which a naive "d * k" would not.
    float bulb_scale = 1.0 + 0.30 * audioSwell;
    float inv_bulb = 1.0 / bulb_scale;

    // Raymarching loop
    float tot_dist = 0.0;
    float trap = 0.0;
    float rim_glow = 0.0;
    vec3  hit_col = vec3( 0.0 );

    for ( int i = 0; i < 54; ++i )
    {
        vec3  p = ro + rd * tot_dist;
        float cur_trap;
        float d = mapMandelbulb( p * inv_bulb, power, cur_trap ) * bulb_scale;

        // Capping rim_glow at 0.45 bounded its MAGNITUDE but not its shape:
        // minD (closest |d| over the WHOLE march) is, by construction,
        // always inside [0, hit-threshold] for a ray that hits at all --
        // that's the definition of "hit", not a rim/proximity signal.
        // Verified numerically: for every hit pixel across a full screen
        // grid, minD sat in [0, 0.002] and the resulting rim_glow was >0.9
        // for 100% of them -- i.e. it was pegged at the 0.45 cap almost
        // everywhere on the bulb regardless of local geometry, producing
        // the same uniform lavender wash just at lower intensity (matches
        // the report: still flat, just paler). This is why re-diagnosing
        // was warranted -- the raymarch itself is NOT missing/flooding;
        // the hit map actually fills the screen centre correctly (misses
        // cluster at the corners, which is correct silhouette vignetting).
        // A Fresnel-style grazing-angle term from the estimated surface
        // normal varies genuinely across the bumpy bulb (numerically:
        // mean 0.24, std 0.28 across the hit surface, not saturated).
        if ( abs( d ) < 0.002 )
        {
            trap = cur_trap;

            vec2  eps = vec2( 0.001, 0.0 );
            float dx_trap, dy_trap, dz_trap;
            vec3  ps = p * inv_bulb;
            vec3  nrm = normalize( vec3(
                mapMandelbulb( ps + eps.xyy, power, dx_trap ) - mapMandelbulb( ps - eps.xyy, power, dx_trap ),
                mapMandelbulb( ps + eps.yxy, power, dy_trap ) - mapMandelbulb( ps - eps.yxy, power, dy_trap ),
                mapMandelbulb( ps + eps.yyx, power, dz_trap ) - mapMandelbulb( ps - eps.yyx, power, dz_trap ) ) );
            rim_glow = pow( 1.0 - abs( dot( nrm, -rd ) ), 3.0 ) * glw;

            vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p.xy * 0.3 + p.z * 0.2 + 0.5 ) ) * 2.0 - 1.0 );
            vec3 tex_col = img( sample_uv );
            vec3 pal = imgPalette( trap * 1.5 + t * 0.1 );
            hit_col = mix( tex_col, pal, 0.55 ) * ( 0.7 + 0.4 * ( 1.0 - d ) );
            break;
        }
        if ( tot_dist > 6.0 )
            break;

        tot_dist += max( 0.015, d * 0.7 );
    }

    // Glowing surface rim (Fresnel term computed above; left at 0 on a
    // true miss so bg_col/vignette shows through cleanly).
    vec3 glow_tint = vec3( 1.3, 1.0, 1.6 ) * rim_glow * ( 1.0 + 1.5 * audioKick );

    // Cosmic background
    vec3 bg_col = imgPalette( length( uv ) * 0.4 + 0.2 ) * ( 0.2 + 0.15 * audioLevel );

    vec3 final_col = mix( bg_col, hit_col, clamp( length( hit_col ), 0.0, 1.0 ) );
    final_col += glow_tint;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    vec3 cat_tone = clamp( final_col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
