#version 330 core
/*****************************************************************************\
 *                              PlanetaryNebulaShells.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PLANETARY NEBULA SHELLS: a dying star has thrown off shell after shell of gas, and we fly inward through them.
 *
 *  The shells sit at radii doubling outward, each one a thin sphere of fbm-mottled gas that glows with its own
 *  spectrum band -- the innermost the bass, the outermost the treble -- lit by the white dwarf at the centre.
 *  Because the shell radii double, the configuration is self-similar under "one shell inward", so the flight is a
 *  log-periodic zoom: endless and seamless at the wrap.  The camera flies steadily on the scene clock; the music is
 *  the shells' light.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> shell brightness (light)
 *    sceneAdvance      -> the inward flight (periodic, seamless)
 *    audioKick         -> the white dwarf flashes (light)
 *    audioSwell        -> gas density (slow)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: speedP, thickP (shell thickness), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float speedP; ///< Speed knob, 0..1.
uniform float thickP; ///< Thick knob: shell thickness, 0..1.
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
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise3( vec3 x )
{
    ivec3 i = ivec3( floor( x ) ); // whole numbers: a corner is the same number seen from every cell round it
    vec3  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( hash13( vec3( i ) ), hash13( vec3( i + ivec3( 1, 0, 0 ) ) ), f.x ),
                     mix( hash13( vec3( i + ivec3( 0, 1, 0 ) ) ), hash13( vec3( i + ivec3( 1, 1, 0 ) ) ), f.x ), f.y ),
                mix( mix( hash13( vec3( i + ivec3( 0, 0, 1 ) ) ), hash13( vec3( i + ivec3( 1, 0, 1 ) ) ), f.x ),
                     mix( hash13( vec3( i + ivec3( 0, 1, 1 ) ) ), hash13( vec3( i + ivec3( 1, 1, 1 ) ) ), f.x ), f.y ),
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
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise3( p );
        p = p * 2.03 + 5.0;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float       hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float       thick = 0.06 + 0.08 * clamp( thickP, 0.0, 1.0 );
    const float L = 0.6931472; // ln 2: one shell inward
    float       zoom = sceneAdvance * 0.18 * ( speedP > 0.05 ? speedP : 1.0 ) + sceneTime * 0.03;
    float       m = floor( zoom / L );
    float       zf = zoom - m * L;

    // The flight, seen from the camera: it stays at distance D from the star and the shells grow past it,
    // R_k = 3.3 * 2^k * e^zf.  The configuration repeats every ln 2 -- at the wrap every shell takes the next one's
    // place, so a shell's absolute number is m - k -- and the picture is identical.  The outermost shell fades out
    // over the period, a new innermost one fades in, and a layer fades as it comes close to the camera, before a
    // shell grows through it.
    //
    // Until 02.12.2026 the camera's distance shrank with the shells, so nothing moved but what did not scale with
    // them -- the star's glow (40 / D), the depth fade (exp( -0.08 t )), the outermost and innermost shell and the
    // mottling (by m + k) -- and all of them jumped at the wrap (the jump screening of that day).
    const float D = 6.0;
    vec3        ro = vec3( 0.0, 0.0, -D );
    vec3        rd = normalize( vec3( p.x, p.y, 1.2 ) );
    vec3        col = vec3( 0.0 );
    float       trans = 1.0;
    // Central star.
    vec3  to_star = normalize( -ro );
    float core = exp( -acos( clamp( dot( rd, to_star ), -1.0, 1.0 ) ) * 9.5 );
    vec3  star_col = vec3( 0.85, 0.9, 1.0 );

    for ( int k = 3; k >= -3; --k )
    {
        float R = 3.3 * exp( float( k ) * L + zf );
        float n = m - float( k ); // the shell's absolute number: the same before and after a wrap
        // the outermost shell fades out over a period, a new innermost one fades in: the set the wrap hands on
        float life = k == 3 ? 1.0 - zf / L : ( k == -3 ? zf / L : 1.0 );
        // Ray-sphere: |ro + t rd| = R.
        float b = dot( ro, rd );
        float cc = dot( ro, ro ) - R * R;
        float disc = b * b - cc;
        if ( disc < 0.0 )
            continue;
        float sq = sqrt( disc );
        float t_a = -b - sq, t_b = -b + sq;
        // Band for this shell: its absolute number, wrapped over 32 bands, so the wrap keeps the band with the shell.
        int   band = int( mod( n + 16.0, 32.0 ) );
        float e = clamp( audioSpectrum[band] * 1.6, 0.0, 1.0 );
        vec3  shell_col = imgPalette( hue * 0.159 + float( band ) / 32.0 * 0.8 ) * ( 0.25 + 1.4 * e );
        // Two crossings (front and back of the shell), each a thin glowing
        // layer mottled by fbm on the sphere.
        for ( int s = 0; s < 2; ++s )
        {
            float t = ( s == 0 ) ? t_a : t_b;
            if ( t < 0.0 )
                continue;
            vec3  h = ( ro + rd * t ) / R; // point on the unit sphere
            float mottle = fbm( h * 4.0 + mod( n, 64.0 ) * 1.3 + vec3( 0.0, sceneTime * 0.02, 0.0 ) );
            float gas = smoothstep( 0.35, 0.7, mottle ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
            // Grazing rays pass through more gas (limb brightening).
            float graze = 1.0 / max( abs( dot( normalize( ro + rd * t ), rd ) ), 0.2 );
            float a = clamp( gas * thick * graze * 2.5, 0.0, 0.85 ) * life * smoothstep( 0.0, 0.6, t );
            float depth_fade = exp( -0.34 * t / D );
            col += shell_col * a * trans * depth_fade * 1.6;
            trans *= 1.0 - a * 0.6;
        }
    }
    // The white dwarf, seen through whatever gas is in front.
    col += star_col * core * ( 2.0 + 3.0 * audioKick ) * trans;
    col += star_col * exp( -length( p ) * 3.0 ) * 0.08 * trans;
    // Faint far stars.
    vec2  su = p * 60.0;
    vec2  cell = floor( su );
    vec2  f = fract( su ) - 0.5;
    float hs = hash13( vec3( cell, 1.0 ) );
    vec2  off = vec2( hash13( vec3( cell, 2.0 ) ), hash13( vec3( cell, 3.0 ) ) ) - 0.5;
    col += vec3( smoothstep( 0.14, 0.02, length( f - off * 0.6 ) ) * step( 0.978, hs ) ) * 0.5 * trans;
    col *= 0.8 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
