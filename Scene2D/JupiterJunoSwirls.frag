#version 330 core
/*****************************************************************************\
 *                              JupiterJunoSwirls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  JUPITER JUNO SWIRLS: Jupiter's clouds seen close, as the Juno probe photographed them -- belts and zones sheared
 *  into each other, chains of white ovals, filaments that curl into Kelvin-Helmholtz waves along every belt edge,
 *  and a great storm spot rolling at the centre.
 *
 *  The whole field fills the frame and flows: the bands drift in opposite directions and every edge rolls up in
 *  eddies.  Colour comes from the photo, pushed into cream, ochre and blue-grey; the music is the storms' glow.
 *
 *  Audio Reactivity:
 *    audioSpectrum[32] -> brightness of each belt (one band per belt)
 *    audioSwell        -> contrast of the cloud field (slow)
 *    audioKick         -> lightning flicker in the dark belts (light)
 *    sceneAdvance      -> the flow of the bands (continuous)
 *
 *  Per-activation variety: stormP (size of the central storm), hueP.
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
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float stormP; ///< Storm knob: size of the central storm, 0..1.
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

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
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
        p = p * 2.03 + 3.7;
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
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 2.0 );
    float flow = sceneAdvance * 0.03 + sceneTime * 0.012;

    // Advect the field: iterate a velocity made of opposite zonal jets plus
    // vortices, a few steps back along the flow (a cheap semi-Lagrangian
    // look-up), which rolls every belt edge into curls.
    vec2  q = p * 1.6;
    float storm = mix( 0.18, 0.32, clamp( stormP, 0.0, 1.0 ) );
    // The bands drift in opposite directions (zonal jets).
    q.x += sin( q.y * 6.0 ) * flow * 0.8 + flow;
    // Turbulent curls: several passes of a noise-driven warp whose strength
    // peaks at the belt edges (where the shear is), marbling them.
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        float shear = 0.35 + 0.65 * abs( cos( q.y * 6.0 ) );
        float n = valueNoise2( q * ( 3.0 + fi * 1.3 ) + vec2( fi * 7.1, flow * 0.5 ) );
        q += ( 0.05 - fi * 0.005 ) * shear * vec2( cos( n * 6.2831853 ), sin( n * 6.2831853 ) );
    }
    // The central storm: wound up by a rotation that falls off with radius.
    {
        vec2  c = vec2( 0.15, -0.05 );
        vec2  d = ( q - c ) / vec2( 1.4, 1.0 );
        float r2 = dot( d, d );
        float ang = 5.0 * exp( -r2 / ( storm * storm ) ) + flow * 2.0 * exp( -r2 / ( storm * storm ) );
        float ca = cos( ang ), sa = sin( ang );
        d = vec2( ca * d.x - sa * d.y, sa * d.x + ca * d.y );
        q = c + d * vec2( 1.4, 1.0 );
    }
    // A chain of white ovals along one belt, each a smaller wound vortex.
    for ( int k = 0; k < 4; ++k )
    {
        vec2 oc = vec2( -1.6 + float( k ) * 0.85 + mod( flow * 0.5, 0.85 ), 0.5 );
        vec2 od = q - oc;
        // (they unwind at either end of the chain, where they start over)
        float ang = -3.5 * exp( -dot( od, od ) / 0.012 ) * smoothstep( -1.6, -1.3, oc.x )
                    * ( 1.0 - smoothstep( 1.5, 1.8, oc.x ) );
        float ca = cos( ang ), sa = sin( ang );
        q = oc + vec2( ca * od.x - sa * od.y, sa * od.x + ca * od.y );
    }

    // Belts and zones: a band profile with turbulent detail.
    float lat = q.y * 6.0;
    float belt = 0.5 + 0.5 * sin( lat + 0.8 * fbm( q * vec2( 2.0, 5.0 ) ) );
    float detail = fbm( q * vec2( 6.0, 14.0 ) );
    float fil = fbm( q * vec2( 18.0, 30.0 ) );
    int   band = int( mod( floor( lat / 3.14159 ) + 16.0, 32.0 ) );
    float e = clamp( audioSpectrum[band] * 1.4, 0.0, 1.0 );

    // Juno colours: cream zones, ochre/brown belts, blue-grey in the deep
    // regions -- leaned toward the photo.
    vec3 cream = vec3( 0.93, 0.88, 0.78 );
    vec3 ochre = vec3( 0.75, 0.5, 0.3 );
    vec3 deep = vec3( 0.3, 0.38, 0.5 );
    vec3 photo = imgPalette( hue * 0.159 + belt * 0.3 );
    cream = mix( cream, photo * 1.2, 0.2 );
    ochre = mix( ochre, photo, 0.25 );
    float contrast = 0.8 + 0.5 * swell;
    float k = clamp( 0.5 + ( belt - 0.5 ) * contrast + ( detail - 0.5 ) * 0.9, 0.0, 1.0 );
    vec3  col = k < 0.5 ? mix( deep, ochre, k * 2.0 ) : mix( ochre, cream, ( k - 0.5 ) * 2.0 );
    col *= 0.75 + 0.45 * fil;
    col *= 0.85 + 0.35 * e;

    // The storm's core and the white ovals: brighter, with a darker ring.
    vec2  d0 = ( p * 1.6 - vec2( 0.15, -0.05 ) ) / vec2( 1.4, 1.0 );
    float sr = length( d0 ) / storm;
    col = mix( col, col * 0.7 + vec3( 0.25, 0.12, 0.05 ),
               smoothstep( 1.1, 0.9, sr ) * smoothstep( 0.6, 0.9, sr ) * 0.5 );

    // Lightning in the dark belts: small blue-white flashes.
    vec2  lg = q * 10.0;
    vec2  lc = floor( lg ), lf = fract( lg ) - 0.5;
    float flash = step( 0.93, hash21( lc ) ) * smoothstep( 0.3, 0.0, length( lf ) ) * step( k, 0.4 );
    float ph = 0.5 + 0.5 * sin( sceneTime * 2.0 + hash21( lc + 3.0 ) * 40.0 );
    col += vec3( 0.7, 0.8, 1.0 ) * flash * ph * ( 0.15 + 0.8 * kick );

    // Limb darkening toward the frame edge (the planet curves away).
    col *= 1.0 - 0.25 * dot( uv - 0.5, uv - 0.5 );
    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
