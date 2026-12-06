#version 330 core
/*****************************************************************************\
 *                              GrandPrismaticAerial.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GRAND PRISMATIC AERIAL: a great hot spring seen from high above -- a pool of impossible deep blue in the middle,
 *  ringed by turquoise, then bands of green, yellow, orange and rust where the heat-loving microbes grow, their
 *  mats running out from the rim in fine radial fingers across the pale sinter terraces.
 *
 *  A thin boardwalk crosses the white crust. Steam rises off the hot water and drifts across in slow veils.  The
 *  camera hangs still; the steam and the shimmer move.
 *
 *  Audio Reactivity:
 *    audioSwell  -> the steam (slow)
 *    audioHigh   -> the glitter of the sun on the pool (light)
 *    audioBass   -> the glow of the deep blue (light)
 *    audioLevel  -> brightness
 *    sceneTime / sceneAdvance -> steam drifting, the water's shimmer
 *
 *  Per-activation variety: ringsP (how wide the colour bands), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float ringsP; ///< Rings knob: how wide the colour bands, 0..1.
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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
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
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}

/**  Weight that closes atan's cut: 0 over most of the circle, 1 at a = pi.
 *
 * @param a  The angle, -pi..pi. (in)
 *
 * @return
 *   The weight, 0..1.
 *
 * A noise of an angle from atan() does not repeat after a turn and tears along the cut; mixed toward the same noise of
 * a - 2*pi near a = pi it meets, at the cut, exactly the value on the other side (17.10.2026).
 **/
float seamW( float a )
{
    return smoothstep( 2.5, 3.14159265, a );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 2.0, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    float band_w = 0.8 + 0.5 * clamp( ringsP, 0.0, 1.0 );

    // The spring's centre, a little off the middle; its outline wobbles.
    vec2  c = p - vec2( -0.08, 0.02 );
    float ang = atan( c.y, c.x );
    float r = length( c * vec2( 1.0, 1.12 ) );
    float wob = 0.035
                    * ( mix( fbm( vec2( ang * 1.5, 1.0 ) ), fbm( vec2( ( ang - 6.2831853 ) * 1.5, 1.0 ) ),
                             seamW( ang ) )
                        - 0.5 )
                + 0.02 * sin( ang * 3.0 + 1.0 );
    float rr = r + wob; // the distorted radius
    // Radial fingers of microbial mat running out from the rim.
    float fingers = mix( fbm( vec2( ang * 18.0, r * 3.0 ) ), fbm( vec2( ( ang - 6.2831853 ) * 18.0, r * 3.0 ) ),
                         seamW( ang ) )
                        * 0.7
                    + 0.3
                          * mix( valueNoise2( vec2( ang * 60.0, r * 10.0 ) ),
                                 valueNoise2( vec2( ( ang - 6.2831853 ) * 60.0, r * 10.0 ) ), seamW( ang ) );
    float reach = rr - 0.06 * fingers * smoothstep( 0.2, 0.34, rr );

    // The bands, from the deep blue centre outward.
    float s = reach / band_w;
    vec3  deep = vec3( 0.0, 0.12, 0.42 ) * ( 0.9 + 0.4 * bass );
    vec3  turq = vec3( 0.1, 0.62, 0.72 );
    vec3  green = vec3( 0.45, 0.62, 0.2 );
    vec3  yell = vec3( 0.92, 0.75, 0.2 );
    vec3  orng = vec3( 0.9, 0.42, 0.1 );
    vec3  rust = vec3( 0.55, 0.22, 0.1 );
    vec3  sinter = vec3( 0.95, 0.92, 0.84 );
    vec3  col = deep;
    col = mix( col, turq, smoothstep( 0.08, 0.15, s ) );
    col = mix( col, green, smoothstep( 0.17, 0.19, s ) );
    col = mix( col, yell, smoothstep( 0.19, 0.215, s ) );
    col = mix( col, orng, smoothstep( 0.23, 0.26, s ) );
    col = mix( col, rust, smoothstep( 0.29, 0.33, s ) );
    // The microbe mats dissolve into the white crust in streaks.
    float mat = smoothstep( 0.42, 0.3, s + 0.08 * ( fingers - 0.5 ) );
    col = mix( sinter * ( 0.93 + 0.07 * valueNoise2( p * 200.0 ) ) * ( 0.95 + 0.08 * fbm( p * 6.0 ) ), col, mat );
    // Orange runoff channels trailing away over the crust.
    float run = smoothstep( 0.62, 0.72,
                            mix( fbm( vec2( ang * 5.0 + 3.0, r * 1.5 ) ),
                                 fbm( vec2( ( ang - 6.2831853 ) * 5.0 + 3.0, r * 1.5 ) ), seamW( ang ) )
                                + 0.1
                                      * ( mix( valueNoise2( vec2( ang * 80.0, r * 6.0 ) ),
                                               valueNoise2( vec2( ( ang - 6.2831853 ) * 80.0, r * 6.0 ) ), seamW( ang ) )
                                          - 0.5 ) )
                * smoothstep( 0.3, 0.5, s ) * smoothstep( 1.2, 0.5, s );
    col = mix( col, mix( orng, rust, 0.5 ), run * 0.6 );
    // Terraces: faint ridges on the crust.
    col *= 1.0 - 0.05 * ( 1.0 - mat ) * smoothstep( 0.55, 0.75, valueNoise2( p * 90.0 ) );
    col = mix( col, col * imgPalette( 0.1 + hueP * 0.159 ) * 1.5, 0.08 );

    // The pool's water: depth gradient and the sun's glitter on ripples.
    float water = 1.0 - smoothstep( 0.14, 0.2, s );
    float depth_c = smoothstep( 0.15, 0.0, s );
    col = mix( col, col * vec3( 0.7, 0.85, 1.1 ), depth_c * 0.5 );
    {
        vec2  g = p * 110.0 + vec2( T * 0.2, T * 0.13 ), gi = floor( g ), gf = fract( g );
        vec2  gc = 0.25 + 0.5 * vec2( hash21( gi ), hash21( gi + 3.0 ) );
        float tw = pow( 0.5 + 0.5 * sin( T * 2.3 + hash21( gi + 7.0 ) * 40.0 ), 4.0 );
        col += vec3( 1.0, 0.98, 0.9 ) * smoothstep( 0.12, 0.0, length( gf - gc ) ) * step( 0.9, hash21( gi + 5.0 ) )
               * tw * water * ( 0.2 + 1.0 * hi );
    }

    // A boardwalk crossing the crust, with its shadow.
    {
        float bx = p.y - ( -0.34 + 0.18 * p.x + 0.04 * sin( p.x * 3.0 ) );
        float bw = smoothstep( 0.006, 0.004, abs( bx ) ) * step( 0.28, s );
        col = mix( col, col * 0.6, smoothstep( 0.012, 0.006, abs( bx + 0.006 ) ) * step( 0.28, s ) );
        col = mix( col, vec3( 0.45, 0.35, 0.25 ), bw );
    }

    // Steam: veils rising off the hot water and drifting downwind.
    vec2  sq = p * 2.2 + vec2( -T * 0.05, T * 0.012 );
    float steam = fbm( sq + 0.8 * vec2( fbm( sq * 0.8 + T * 0.01 ), fbm( sq * 0.8 + 3.0 ) ) );
    float src = exp( -max( rr - 0.12, 0.0 ) * 3.0 ) * smoothstep( -0.6, 0.3, c.x + 0.3 );
    float veil = smoothstep( 0.5, 0.85, steam ) * ( 0.08 + 0.92 * src ) * ( 0.4 + 0.6 * swell );
    col = mix( col, vec3( 0.95, 0.96, 0.98 ), clamp( veil, 0.0, 0.85 ) );

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
