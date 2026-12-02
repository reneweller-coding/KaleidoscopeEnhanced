#version 330 core
/*****************************************************************************\
 *                              SupermassiveBlackHoleOrbit.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SUPERMASSIVE BLACK HOLE: A terrifying orbit around the event horizon of a supermassive black hole.
 *
 *  Intense gravitational lensing distorts the background starfield, while the searing accretion disk pulses with
 *  the beat.
 *
 *    sceneAdvance -> the camera's orbit: the music carries most of it (integrated; without music it creeps)
 *    audioPhase   -> the disk's flow (integrated)
 *    audioKick    -> intense energy flares in the accretion disk
 *    audioSwell   -> the accretion disk spreads wider and thicker, the photon ring brightens (slow)
 *    audioKick    -> the photon ring flares (light only)
 *    audioChromaHue-> palette offset for the accretion disk
 *
 *  Per-activation variety:
 *    massP float mass/size of the black hole (0.5..1.5)
 *    diskP float density of the accretion disk (0.5..1.5)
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

uniform float audioPhase;   ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
// Both count from THIS activation instead of from the program start:
// `time` and `audioAdvance` grow without bound and so serve only as a
// phase, never as a position or a noise coordinate.
uniform float sceneTime;    ///< Seconds since this scene was activated.
uniform float sceneAdvance; ///< The music's advance since this scene was activated (integrated, never jumps).

uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float massP; ///< Mass knob: mass/size of the black hole (0.5..1.5).
uniform float diskP; ///< Disk knob: density of the accretion disk (0.5..1.5).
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

/**  Very simple background starfield
 *
 * @param rd  Ray direction (unit length). (in)
 *
 * @return
 *   The star colour (RGB).
 **/
vec3 background( vec3 rd )
{
    vec3 col = vec3( 0.0 );
    for ( int i = 0; i < 2; ++i )
    {
        float sc = 50.0 + 50.0 * float( i );
        vec3  st = rd * sc;
        vec3  cell = floor( st );
        vec3  f = fract( st ) - 0.5;
        if ( hash11( dot( cell, vec3( 12.3, 45.6, 78.9 ) ) ) > 0.98 )
        {
            col += vec3( 1.0, 0.9, 0.8 ) * exp( -length( f ) * length( f ) * 400.0 );
        }
    }
    // Add milky way band
    float band = pow( max( 1.0 - abs( rd.y * 3.0 ), 0.0 ), 2.0 );
    col += vec3( 0.05, 0.1, 0.2 ) * band * fbm( rd * 10.0 );
    return col;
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

// Its flight runs on the scene clocks (sceneTime, sceneAdvance): on `time` and `audioAdvance`, counted since the
// program started, a run with the clocks a day ahead found it collapsed (17.10.2026).
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float mp = ( massP > 0.01 ? massP : 1.0 );
    float dp = ( diskP > 0.01 ? diskP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // The orbit: the music carries most of it (B2, 20.11.2026: the scene measured among the 5 % least reactive).
    float t = sceneTime * 0.06 + sceneAdvance * 1.2;
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float disk_out = 4.0 + 1.8 * swell; // the disk's outer edge in Schwarzschild radii
    float disk_th = 0.15 + 0.1 * swell; // its half thickness against the radius

    // Camera orbit
    vec3 ro = vec3( 10.0 * cos( t ), 2.0 * sin( t * 0.5 ), 10.0 * sin( t ) );
    vec3 ta = vec3( 0.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    // Camera roll
    float roll = 0.1 * sin( t * 0.2 );
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    // Black hole parameters
    float rs = 1.5 * mp; // Schwarzschild radius

    // Gravitational lensing (raymarching with curved rays)
    vec3  p = ro;
    vec3  v = rd;
    float dt = 0.2;

    vec3 col = vec3( 0.0 );
    vec3 disk_color = imgPalette( 0.8 + audioCentroid * 0.2 );

    float in_horizon = 0.0;

    // Tilt the accretion disk
    mat2 disk_tilt = rot( 0.2 );

    for ( int i = 0; i < 80; ++i )
    {
        float r = length( p );

        // Check if inside event horizon
        if ( r < rs )
        {
            in_horizon = 1.0;
            break;
        }

        // Gravity bends the ray direction towards the origin
        // Very simplified deflection
        vec3 force = -normalize( p ) * ( rs * 0.05 ) / ( r * r );
        v = normalize( v + force * dt );
        p += v * dt;

        // Render accretion disk
        vec3 dp3 = p;
        dp3.yz = disk_tilt * dp3.yz; // Apply tilt

        float dr = length( dp3.xz );
        float dy = abs( dp3.y );

        // Disk exists between rs*1.5 and rs*5.0
        if ( dr > rs * 1.5 && dr < rs * disk_out && dy < disk_th * dr )
        {
            // Flow around the black hole
            float angle = atan( dp3.z, dp3.x );
            // time*5*(rs/dr) grows without bound AND goes on as a noise coordinate --
            // at clock 3600 fbm resolves nothing there any more and the disc loses
            // all structure.
            float flow_speed = ( sceneTime * 2.5 + audioPhase * 9.0 ) * ( rs / dr );
            float disk_dens = mix( fbm( vec3( dr * 2.0, angle * 5.0 - flow_speed, sceneTime ) ),
                                   fbm( vec3( dr * 2.0, ( angle - 6.2831853 ) * 5.0 - flow_speed, sceneTime ) ),
                                   seamW( angle ) );

            // Doppler shift (fake) based on velocity relative to camera
            vec3  vel = normalize( vec3( -dp3.z, 0.0, dp3.x ) );
            float doppler = dot( vel, v ); // > 0 means moving away (redshift), < 0 means towards (blueshift)
            vec3  shifted_color = mix( disk_color * vec3( 0.5, 0.8, 1.5 ), disk_color * vec3( 1.5, 0.8, 0.5 ),
                                       doppler * 0.5 + 0.5 );

            // Kick flashes in the disk
            float flash = step( 0.9,
                                mix( hash11( floor( dr * 5.0 ) + floor( angle * 10.0 - flow_speed ) ),
                                     hash11( floor( dr * 5.0 ) + floor( ( angle - 6.2831853 ) * 10.0 - flow_speed ) ),
                                     seamW( angle ) ) );
            shifted_color *= 1.0 + flash * audioKick * 3.0;

            float alpha = smoothstep( 0.4, 0.8, disk_dens ) * dp * 0.1 * ( rs * 3.0 / dr );
            col += shifted_color * alpha * ( 1.0 + audioSwell * 2.0 );
        }

        // Photon ring (intense glow near rs*1.5)
        float photon_dist = abs( r - rs * 1.5 );
        if ( photon_dist < 0.5 )
        {
            col += disk_color * exp( -photon_dist * 5.0 ) * 0.02
                   * ( 1.0 + audioSwell + 1.5 * clamp( audioKick, 0.0, 1.0 ) );
        }
    }

    // If ray escaped, sample background
    if ( in_horizon < 0.5 )
    {
        col += background( v ) * ( 0.2 + audioSwell * 0.2 );
    }

    // Color grading / final vignette
    col *= 1.2;

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    // Soft-knee exposure
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
