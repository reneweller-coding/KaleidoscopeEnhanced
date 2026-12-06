#version 330 core
/*****************************************************************************\
 *                              StarTrailsPolaris.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STAR TRAILS POLARIS: a long-exposure night photograph come alive -- above a dark landscape, hundreds of stars
 *  drawn into concentric arcs around the pole star, white, blue and amber, each trail the same length of the night,
 *  the whole sky turning about Polaris at a steady pace.
 *
 *  On the ground a rock arch stands in silhouette against the faint glow of a distant town, and a small tent glows
 *  orange under it.  The rings of trails brighten with the bands of the music.  The camera is still.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> the brightness of the trails, ring by ring (light)
 *    audioSwell        -> the glow of the tent and the horizon (slow)
 *    audioLevel        -> brightness
 *    sceneTime / sceneAdvance -> the sky turning (constant speed)
 *
 *  Per-activation variety: trailP (how long the trails), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSpectrum[32]; ///< Spectrum bands, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float trailP; ///< Trail knob: how long the trails, 0..1.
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
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    float band[8];
    for ( int i = 0; i < 8; ++i )
        band[i] = clamp(
            ( audioSpectrum[i * 4] + audioSpectrum[i * 4 + 1] + audioSpectrum[i * 4 + 2] + audioSpectrum[i * 4 + 3] )
                * ( 0.35 + 0.1 * float( i ) ),
            0.0, 1.0 );
    float px = 1.0 / resolution.y;

    // Night sky: deep blue, the glow of a town low on the horizon.
    float hz = -0.28;
    vec3  col = mix( vec3( 0.03, 0.04, 0.1 ), vec3( 0.01, 0.015, 0.04 ), smoothstep( hz, 0.5, p.y ) );
    col += vec3( 0.35, 0.22, 0.12 ) * exp( -( p.y - hz ) * 7.0 ) * exp( -abs( p.x + 0.4 ) * 1.5 )
           * ( 0.5 + 0.4 * swell );

    // The trails: concentric arcs around the pole.
    vec2        pole = vec2( 0.18, 0.3 );
    vec2        d = p - pole;
    float       r = length( d );
    float       th = atan( d.y, d.x );
    float       L = 0.6 + 0.9 * clamp( trailP, 0.0, 1.0 ); // arc length (radians)
    float       omega = 0.012;                             // how fast the sky turns
    const float RS = 0.0065;                               // ring spacing
    float       ri = floor( r / RS );
    vec3        trails = vec3( 0.0 );
    for ( int k = -1; k <= 1; ++k )
    {
        float ring = ri + float( k );
        if ( ring < 1.0 )
            continue;
        float n = 1.0 + floor( ring * 0.055 ); // stars per ring grow with radius
        for ( int s = 0; s < 8; ++s )
        {
            if ( float( s ) >= n )
                break;
            vec2  id = vec2( ring, float( s ) );
            float rs = ( ring + 0.2 + 0.6 * hash21( id ) ) * RS;
            float head = hash21( id + 3.0 ) * 6.2831853 + omega * T;
            float da = mod( head - th, 6.2831853 ); // how far behind the head
            float mag = hash21( id + 5.0 );
            if ( mag < 0.4 )
                continue; // many faint stars do not register
            float w = 0.0009 + 0.0012 * mag * mag + px * 0.6;
            float line = exp( -pow( ( r - rs ) / w, 2.0 ) );
            float along = step( da, L ) * smoothstep( L, L - 0.05, da ) * smoothstep( 0.0, 0.01, da + 0.005 );
            // Star colours: blue-white, white, amber.
            float c = hash21( id + 7.0 );
            vec3  sc = ( c < 0.3 ) ? vec3( 0.7, 0.8, 1.0 ) : ( c < 0.75 ) ? vec3( 1.0, 0.97, 0.92 )
                                                                          : vec3( 1.0, 0.75, 0.45 );
            float b = band[int( mod( ring, 8.0 ) )];
            trails += sc * line * along * ( 0.2 + 0.8 * mag * mag * mag ) * ( 0.5 + 0.9 * b );
        }
    }
    col += trails * smoothstep( hz, hz + 0.05, p.y );
    // Polaris itself, a bright point at the centre.
    col += vec3( 1.0, 0.97, 0.9 ) * exp( -r * r / 0.00002 );

    // The landscape: rolling ground and a rock arch, in silhouette.
    float ground = hz + 0.03 * fbm( vec2( p.x * 3.0, 1.0 ) ) + 0.02 * sin( p.x * 1.4 );
    vec2  aq = p - vec2( -0.35, hz );
    float arch_out = length( aq * vec2( 0.85, 1.0 + 0.3 * smoothstep( 0.0, 0.3, aq.x ) ) ) - 0.27;
    float arch_in = length( ( aq - vec2( 0.02, -0.03 ) ) * vec2( 1.0, 0.8 ) ) - 0.17;
    float arch = max( arch_out + 0.025 * ( fbm( aq * 12.0 ) - 0.5 ),
                      -arch_in + 0.02 * ( fbm( aq * 10.0 + 3.0 ) - 0.5 ) );
    arch = max( arch, -aq.y );
    float sil = max( smoothstep( px, -px, p.y - ground ), smoothstep( px * 1.5, -px * 1.5, arch ) );
    vec3  land = vec3( 0.012, 0.012, 0.02 );
    // Faint rim light from the sky on the arch.
    land += vec3( 0.05, 0.05, 0.08 ) * smoothstep( -0.01, 0.0, arch ) * step( arch, 0.0 );
    col = mix( col, land, sil );
    // The tent under the arch, glowing from within.
    {
        vec2  tq = p - vec2( -0.33, hz + 0.005 );
        float tent = max( abs( tq.x ) * 1.4 + tq.y - 0.045, -tq.y );
        float in_t = smoothstep( px, -px, tent );
        vec3  tc = vec3( 1.0, 0.55, 0.2 ) * ( 0.7 + 0.5 * swell ) * ( 0.8 + 0.4 * smoothstep( 0.045, 0.0, tq.y ) );
        tc = mix( tc, tc * imgPalette( 0.08 + hueP * 0.159 ) * 1.3, 0.1 );
        col = mix( col, tc, in_t );
        col += vec3( 1.0, 0.5, 0.2 ) * exp( -length( tq * vec2( 1.0, 1.6 ) ) * 22.0 ) * 0.25 * ( 0.6 + 0.5 * swell );
    }

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
