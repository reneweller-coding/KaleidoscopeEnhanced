#version 330 core
/*****************************************************************************\
 *                              ExoplanetRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EXOPLANET RINGS: The camera skims closely over the immense, icy ring system of an exoplanet.
 *
 *  Massive chunks of ice and rock tumble past, catching the light of a distant star.
 *
 *    audioAdvance -> flight speed over the rings
 *    audioKick    -> flashes from micro-collisions in the rings
 *    audioSwell   -> ambient brightness of the star and ring dust
 *    audioChromaHue-> palette offset for the ice and rock colors
 *
 *  Per-activation variety:
 *    densP float density of the ring debris (0.5..1.5)
 *    sizeP float size of the individual ice chunks (0.5..2.0)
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

uniform float densP; ///< Density knob, 0..1.
uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash31( vec3 p )
{
    return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 );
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
    for ( int i = 0; i < 4; ++i )
    {
        f += a * noise( p );
        p *= 2.0;
        a *= 0.5;
    }
    return f;
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float s = sin( a ), c = cos( a );
    return mat2( c, -s, s, c );
}

float hitMat = 0.0; ///< Material of the last surface the ray hit (set by the distance field).

/**  Repetition domain with random offset and rotation
 *
 * @param p   The point. (in)
 * @param dp  Scene parameter (see the file). (in)
 * @param sp  Scene parameter (see the file). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, float dp, float sp )
{
    float d = 1e10;

    // Confine to a thin ring plane
    float plane_bound = abs( p.y ) - 2.0;
    if ( plane_bound > 5.0 )
        return plane_bound;

    // Grid of chunks
    vec3 id = floor( p / 4.0 );
    vec3 q = mod( p, 4.0 ) - 2.0;

    // Only place rocks if near the plane and hash allows
    float h = hash31( id );
    if ( abs( id.y ) < 1.0 && h > 0.4 / dp )
    {
        // Random tumble
        float speed = ( h - 0.5 ) * 1.8; // chunks tumble instead of being flung
        q.xy = rot( time * speed ) * q.xy;
        q.xz = rot( time * speed * 0.7 ) * q.xz;

        // Random rock shape
        float rock_size = ( 0.5 + h * 1.5 ) * sp;
        float rock = length( q ) - rock_size;

        // Displacement for rough ice chunks
        rock += fbm( p * 2.0 ) * 0.5 * rock_size;

        if ( rock < d )
            d = rock;
    }
    else
    {
        d = min( d, length( q ) + 0.5 ); // skip distance
    }

    // Smooth blending with the plane bounding to help raymarcher
    d = max( d, abs( p.y ) - 2.0 );

    hitMat = 1.0;
    return d;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p   The surface point. (in)
 * @param dp  Scene parameter passed to the field. (in)
 * @param sp  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float dp, float sp )
{
    vec2 e = vec2( 0.02, 0.0 );
    return normalize( vec3(
        map( p + e.xyy, dp, sp ) - map( p - e.xyy, dp, sp ),
        map( p + e.yxy, dp, sp ) - map( p - e.yxy, dp, sp ),
        map( p + e.yyx, dp, sp ) - map( p - e.yyx, dp, sp ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float dp = ( densP > 0.01 ? densP : 1.0 );
    float sp = ( sizeP > 0.01 ? sizeP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float drift = time * 2.2 + audioAdvance * 7.0; // ruhigerer Vorbeiflug

    // Camera is skimming above the ring plane
    vec3 ro = vec3( 0.0, 3.5 + sin( time * 0.5 ) * 1.5, drift );
    vec3 ta = ro + vec3( 0.0, -0.2, 1.0 ); // looking slightly down

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = 0.05 * sin( time * 0.3 );
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    float d = 0.0;
    vec3  p;
    float m = 0.0;
    int   steps = 0;

    for ( int i = 0; i < 90; ++i )
    {
        p = ro + rd * d;
        float ds = map( p, dp, sp );
        // Clearance bubble: the path cuts the plane of the chunks -- without it
        // the camera flew INTO the ice chunks.
        ds = max( ds, 1.3 - d );
        m = hitMat;
        steps = i;
        if ( ds < 0.01 * ( 1.0 + d * 0.05 ) )
            break;
        d += ds * 0.8;
        if ( d > 120.0 )
        {
            m = 0.0;
            break;
        }
    }

    vec3 col = vec3( 0.005, 0.008, 0.015 ); // dark space

    vec3 sun_dir = normalize( vec3( 1.0, 0.5, 0.5 ) );
    vec3 ice_color = imgPalette( 0.4 );
    vec3 flash_color = imgPalette( 0.8 + audioKick * 0.1 );

    if ( m > 0.5 && d <= 120.0 )
    {
        vec3  n = calcNormal( p, dp, sp );
        float dif = max( dot( n, sun_dir ), 0.0 );
        float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, -1.0, 0.0 ) );

        vec3 albedo = mix( vec3( 0.8, 0.9, 1.0 ), ice_color, 0.5 ); // Icy blue/white

        // Specular highlight for ice
        float spec = pow( max( dot( reflect( -sun_dir, n ), -rd ), 0.0 ), 16.0 );

        col = albedo * ( 0.1 + dif * ( 1.0 + audioSwell ) ) + spec * vec3( 1.0 ) * ( 0.5 + audioSwell );
        col += albedo * fill * 0.1;

        // Micro-collisions flash
        float id = hash31( floor( p / 4.0 ) );
        if ( id > 0.9 )
        {
            // Only on kicks, without a constant 5 Hz strobe.
            // (a soft beacon, not a step of fract( time ): on and off within a frame, a light that flickered -- found
            // in the source on 03.12.2026)
            float flash = pow( 0.5 + 0.5 * cos( 6.2831853 * ( time * 0.7 + id * 10.0 ) ), 10.0 );
            // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
            col += flash_color * flash * audioKick * 1.0;
        }

        col *= clamp( 1.0 - float( steps ) * 0.01, 0.2, 1.0 );
    }

    // Add thick ring dust (volumetric fog along the plane)
    float plane_dist = abs( ro.y ) / abs( rd.y );
    if ( rd.y < 0.0 || ro.y < 2.0 )
    {
        float max_dist = min( d, 120.0 );

        // Accumulate dust
        float dust = 0.0;
        vec3  rp = ro;
        float step_size = max_dist / 15.0;
        for ( int i = 0; i < 15; ++i )
        {
            if ( abs( rp.y ) < 2.5 )
            {
                dust += ( 1.0 - smoothstep( 0.0, 2.5, abs( rp.y ) ) ) * step_size * 0.05 * dp;
            }
            rp += rd * step_size;
        }
        dust = clamp( dust, 0.0, 1.0 );

        vec3 dust_col = mix( vec3( 0.1, 0.15, 0.2 ), ice_color, 0.5 );
        // Sun scattering in dust
        float scat = max( dot( rd, sun_dir ), 0.0 );
        dust_col += vec3( 0.8, 0.7, 0.6 ) * pow( scat, 4.0 ) * ( 0.5 + audioSwell );

        col = mix( col, dust_col, dust );
    }

    // Deep space fade
    col = mix( vec3( 0.0 ), col, exp( -d * 0.01 ) );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
