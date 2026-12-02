#version 330 core
/*****************************************************************************\
 *                              SolarFlareSurfing.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOLAR FLARE SURFING: Extreme close-up flight over the turbulent surface of a star.
 *
 *  Massive solar flares and plasma prominences loop overhead, reacting violently to the beat.
 *
 *    audioAdvance -> flight speed over the stellar surface
 *    audioKick    -> explosive solar flares erupting upwards
 *    audioSwell   -> brightness and height of the plasma waves
 *    audioChromaHue-> palette offset for the star's color
 *
 *  Per-activation variety:
 *    waveP float intensity of the surface plasma waves (0.5..2.0)
 *    flareP float frequency of solar flares (0.5..2.0)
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float waveP;  ///< Wave knob.
uniform float flareP; ///< Flare knob: frequency of solar flares (0.5..2.0).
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

/**  Map function for the stellar surface and flares Soft-max, used to carve a smooth clearance bubble around the
 * camera out of the distance field: the flight can never clip through geometry -- a would-be collision becomes a
 * soft bulge sliding past the lens.
 *
 * @param a  One distance. (in)
 * @param b  The other distance. (in)
 * @param k  Blend width. (in)
 *
 * @return
 *   The smooth maximum.
 **/
float smax( float a, float b, float k )
{
    float h = clamp( 0.5 - 0.5 * ( a - b ) / k, 0.0, 1.0 );
    return mix( a, b, h ) + k * h * ( 1.0 - h );
}

/**  The scene's distance field: distance from p to the nearest surface.
 *
 * @param p   The point. (in)
 * @param wp  Scene parameter (see the file). (in)
 * @param fp  Scene parameter (see the file). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, float wp, float fp )
{
    // Base surface (turbulent plasma)
    float d = p.y + 2.0;
    // was * 1.5 * wp * (1 + audioSwell): the product reached ~4.5 and the
    // plasma sea swallowed the camera on every swell -- audio now ADDS a
    // bounded term instead of multiplying the whole amplitude.
    d -= fbm( p * 0.5 - vec3( 0.0, 0.0, time * 2.0 ) ) * ( 1.15 * wp + 0.8 * audioSwell );

    // Solar flares (arcing tubes of plasma)
    vec3 q = p;
    q.z = mod( q.z, 20.0 ) - 10.0;
    q.x = mod( q.x, 20.0 ) - 10.0;

    // Arch shape
    float arch = length( vec2( length( q.xz ) - 5.0, p.y - 2.0 ) ) - 0.5;
    arch -= fbm( p * 2.0 + vec3( time * 5.0 ) ) * 0.5; // noisy flare

    // Only show arches based on hash and flareP
    float id = hash11( floor( p.z / 20.0 ) * 11.3 + floor( p.x / 20.0 ) * 17.7 );
    if ( id < 0.3 * fp )
    {
        d = min( d, arch );
    }

    return d;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p   The surface point. (in)
 * @param wp  Scene parameter passed to the field. (in)
 * @param fp  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float wp, float fp )
{
    vec2 e = vec2( 0.05, 0.0 );
    return normalize( vec3(
        map( p + e.xyy, wp, fp ) - map( p - e.xyy, wp, fp ),
        map( p + e.yxy, wp, fp ) - map( p - e.yxy, wp, fp ),
        map( p + e.yyx, wp, fp ) - map( p - e.yyx, wp, fp ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float wp = ( waveP > 0.01 ? waveP : 1.0 );
    float fp = ( flareP > 0.01 ? flareP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float drift = time * 8.0 + audioAdvance * 25.0;

    vec3 ro = vec3( 0.0, 2.6 + 0.4 * sin( time * 0.5 ), drift );
    vec3 ta = ro + vec3( 0.0, -0.2, 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = 0.1 * sin( time * 0.3 );
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.5 * ww );

    float d = 0.0;
    vec3  p;
    float m = 0.0;

    // Primary raymarch for surface
    for ( int i = 0; i < 70; ++i )
    {
        p = ro + rd * d;
        float ds = map( p, wp, fp );
        ds = smax( ds, 0.55 - length( p - ro ), 0.20 ); // camera clearance bubble (arch fly-throughs become soft
                                                        // passes)
        if ( ds < 0.01 * ( 1.0 + d * 0.05 ) )
        {
            m = 1.0;
            break;
        }
        d += ds * 0.7;
        if ( d > 100.0 )
            break;
    }

    vec3 color_base = imgPalette( 0.1 + audioCentroid * 0.2 ); // deep red/orange
    vec3 color_hot = imgPalette( 0.8 + audioKick * 0.1 );      // bright yellow/white

    vec3 col = vec3( 0.0 );

    if ( m > 0.5 )
    {
        vec3 n = calcNormal( p, wp, fp );

        // Heat map based on height and normal
        float heat = smoothstep( -2.0, 3.0, p.y ) + ( 1.0 - max( dot( n, vec3( 0.0, 1.0, 0.0 ) ), 0.0 ) );
        heat += fbm( p * 1.0 ) * 0.5;

        col = mix( color_base, color_hot, clamp( heat, 0.0, 1.0 ) );

        // Brighten peaks and flares
        col *= 1.0 + max( p.y, 0.0 ) * 0.5;

        // Audio kick explosion on the surface
        // the draw fades into the next one over the interval instead of switching in a frame (the jump screening of
        // 02.12.2026)
        float sel = time * 4.00;
        float flash = mix( step( 0.9, hash11( floor( p.x * 2.0 ) + floor( p.z * 2.0 ) + floor( sel ) ) ),
                           step( 0.9, hash11( floor( p.x * 2.0 ) + floor( p.z * 2.0 ) + floor( sel ) + 1.0 ) ),
                           smoothstep( 0.0, 1.0, fract( sel ) ) );
        col += color_hot * flash * audioKick * 3.0;
    }

    // Volumetric corona (glow above surface)
    float corona = 0.0;
    vec3  cp = ro;
    float step_size = 100.0 / 30.0;
    for ( int i = 0; i < 30; ++i )
    {
        if ( cp.y > -2.0 )
        {
            float dens = exp( -max( cp.y + 2.0, 0.0 ) * 0.3 ) * ( 0.5 + audioSwell * 0.5 );
            // Turbulent corona
            dens *= 0.5 + 0.5 * fbm( cp * 0.2 - vec3( time * 2.0 ) );
            corona += dens * step_size * 0.05;
        }
        cp += rd * step_size;
    }
    col += mix( color_base, color_hot, 0.5 ) * corona;

    // Fade to dark space/deep corona far away
    col = mix( col, color_base * 0.1, exp( -d * 0.02 ) );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
