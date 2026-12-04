#version 330 core
/*****************************************************************************\
 *                              NebulaShipyard.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEBULA SHIPYARD: A massive orbital drydock surrounded by scaffolding and robotic arms, constructing new ships
 *  amidst a colorful nebula.
 *
 *  Welding flares and engine tests flash to the beat.
 *
 *    audioAdvance -> camera flythrough speed
 *    audioKick    -> welding flares and construction sparks
 *    audioSwell   -> nebula brightness and floodlights
 *    audioChromaHue-> nebula and light palette
 *
 *  Per-activation variety:
 *    yardP float shipyard size/complexity (0.7..1.5)
 *    sparkP float intensity of welding sparks (0.6..1.8)
 *    nebP float nebula density (0.5..1.5)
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
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float yardP;  ///< Yard knob: shipyard size/complexity (0.7..1.5).
uniform float sparkP; ///< Spark knob: intensity of welding sparks (0.6..1.8).
uniform float nebP;   ///< Neb knob: nebula density (0.5..1.5).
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

/**  Signed distance to a box of half size b.
 *
 * @param p  The point. (in)
 * @param b  Half size of the box. (in)
 *
 * @return
 *   The signed distance.
 **/
float sdBox( vec3 p, vec3 b )
{
    vec3 q = abs( p ) - b;
    return length( max( q, 0.0 ) ) + min( max( q.x, max( q.y, q.z ) ), 0.0 );
}

float hitMat = 0.0;           ///< Material of the last surface the ray hit (set by the distance field).
vec3  sparkPos = vec3( 0.0 ); ///< Where the welding sparks are (the last weld point the field met).

/**  The scene's distance field: distance from p to the nearest surface.
 *
 * @param p   The point. (in)
 * @param yp  Scene parameter (see the file). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, float yp )
{
    float d = 1e10;
    float mat = 0.0;

    // Grid of shipyard scaffolding
    vec3 cp = p;
    vec3 id = floor( cp / 8.0 );
    cp = mod( cp, 8.0 ) - 4.0;

    // Core ships being built (only in central slots)
    if ( abs( id.x ) < 1.0 * yp && abs( id.y ) < 1.0 * yp )
    {
        float ship = sdBox( cp, vec3( 2.5, 1.5, 3.5 ) );
        if ( ship < d )
        {
            d = ship;
            mat = 1.0;
        } // Ship hull

        // Scaffolding cage around it
        float cage = sdBox( abs( cp ) - vec3( 2.7, 1.7, 3.7 ), vec3( 0.1, 0.1, 3.8 ) );
        cage = min( cage, sdBox( abs( cp ) - vec3( 2.7, 1.7, 3.7 ), vec3( 2.8, 0.1, 0.1 ) ) );
        cage = min( cage, sdBox( abs( cp ) - vec3( 2.7, 1.7, 3.7 ), vec3( 0.1, 1.8, 0.1 ) ) );

        if ( cage < d )
        {
            d = cage;
            mat = 2.0;
        } // Scaffolding

        // Welding sparks node
        if ( length( cp - vec3( 2.6, 1.6, 0.0 ) ) < 0.5 )
        {
            sparkPos = p; // Record position for sparks
        }
    }
    else
    {
        // Just scaffolding and empty space
        float cage = sdBox( abs( cp ) - vec3( 3.8, 3.8, 3.8 ), vec3( 0.1, 0.1, 4.0 ) );
        cage = min( cage, sdBox( abs( cp ) - vec3( 3.8, 3.8, 3.8 ), vec3( 4.0, 0.1, 0.1 ) ) );
        cage = min( cage, sdBox( abs( cp ) - vec3( 3.8, 3.8, 3.8 ), vec3( 0.1, 4.0, 0.1 ) ) );

        if ( cage < d )
        {
            d = cage;
            mat = 2.0;
        }
    }

    hitMat = mat;
    return d;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p   The surface point. (in)
 * @param yp  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float yp )
{
    vec2 e = vec2( 0.02, 0.0 );
    return normalize( vec3(
        map( p + e.xyy, yp ) - map( p - e.xyy, yp ),
        map( p + e.yxy, yp ) - map( p - e.yxy, yp ),
        map( p + e.yyx, yp ) - map( p - e.yyx, yp ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float yp = ( yardP > 0.01 ? yardP : 1.0 );
    float sp = ( sparkP > 0.01 ? sparkP : 1.0 );
    float np = ( nebP > 0.01 ? nebP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float t = time * 0.1 + audioAdvance * 0.2;
    float drift = time * 4.0 + audioAdvance * 10.0;

    vec3 ro = vec3( 5.0 * sin( t * 0.5 ), 5.0 * cos( t * 0.4 ), drift );
    vec3 ta = ro + vec3( sin( t * 0.3 ), cos( t * 0.2 ), 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = 0.1 * sin( t );
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    float d = 0.0;
    vec3  p;
    float m = 0.0;
    int   steps = 0;

    for ( int i = 0; i < 80; ++i )
    {
        p = ro + rd * d;
        float ds = map( p, yp );
        // Clearance bubble: the path cuts the shipyard's girders; without it the
        // camera flew INTO the structure and the screen filled completely.
        ds = max( ds, 4.0 - d );
        m = hitMat;
        steps = i;
        if ( ds < 0.01 * ( 1.0 + d * 0.05 ) )
            break;
        d += ds * 0.8;
        if ( d > 100.0 )
        {
            m = 0.0;
            break;
        }
    }

    // Nebula background
    // Nebula with a floor and a base brightness -- before, pow(n,2)*palette on
    // a dark photo = a black background, only girders in the void.
    // (the tint drifts with the music's advance: on the centroid the whole nebula changed colour from frame to frame)
    vec3  neb_tint = max( imgPalette( 0.3 + 0.1 * sin( 0.05 * audioAdvance ) ), vec3( 0.14, 0.10, 0.18 ) );
    float neb_noise = fbm( rd * 2.0 + vec3( 0.0, 0.0, drift * 0.01 ) );
    vec3  col = neb_tint * ( 0.22 + pow( neb_noise, 1.5 ) * np * ( 0.8 + audioSwell * 0.5 ) );

    vec3 sun_dir = normalize( vec3( 0.5, 0.8, -0.2 ) );

    vec3 bg = col; // the nebula behind, for what comes too near
    vec3 weld_color = imgPalette( 0.8 );

    if ( m > 0.5 )
    {
        vec3  n = calcNormal( p, yp );
        float dif = max( dot( n, sun_dir ), 0.0 );
        float fill = 0.5 + 0.5 * dot( n, vec3( 0.0, 1.0, 0.0 ) );

        vec3 albedo = vec3( 0.1 );
        if ( m == 1.0 )
            albedo = vec3( 0.4, 0.42, 0.45 ); // ship hull
        else
            albedo = vec3( 0.8, 0.6, 0.1 ); // yellow/orange scaffolding

        col = albedo * ( 0.16 + dif );
        col += neb_tint * albedo * fill * 0.35;
        // Rim light: large hull areas get an outline instead of a grey wall.
        col += albedo * pow( 1.0 - max( dot( n, -rd ), 0.0 ), 3.0 ) * 0.5;

        // Add welding flares
        float weld_dist = length( p - sparkPos );
        // the selection fades into the next one over the interval instead of switching in a frame (the jump screening
        // of 02.12.2026)
        float wsel = t * 10.0;
        float weld_pulse = mix( step( 0.9, hash21( floor( p.xz * 2.0 ) + floor( wsel ) ) ),
                                step( 0.9, hash21( floor( p.xz * 2.0 ) + floor( wsel ) + 1.0 ) ),
                                smoothstep( 0.0, 1.0, fract( wsel ) ) );
        if ( weld_dist < 2.0 )
        {
            // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
            // catalogue bench)
            col += weld_color * exp( -weld_dist * 4.0 ) * weld_pulse * ( 2.0 + audioKick * 0.8 ) * sp; // (2.0 until
                                                                                                       // 04.12.2026)
        }

        col *= clamp( 1.0 - float( steps ) * 0.015, 0.2, 1.0 );
        // What comes nearer than the clearance bubble fades into the nebula: cut at it, the hull showed its inside
        // as a flat grey disc that grew over the frame, and a girder passing the bubble drew a streak of light across
        // a corner (two flat frames and 14 frames of a blinking tile on the bench with the event piece, 04.12.2026).
        col = mix( bg, col, smoothstep( 4.05, 6.5, d ) );
    }

    // Add volumetric flares / sparks in empty space
    if ( d > 5.0 )
    {
        float spark_dist = length( ro + rd * min( d, 20.0 ) - sparkPos );
        if ( spark_dist < 8.0 )
        {
            // (a glow with the kick at 40 % since 04.12.2026: only on the kick, the space around the sparks lit from
            // nothing to 1.5 within a frame)
            float flare = exp( -spark_dist * 0.5 ) * ( 0.3 + 0.12 * audioKick );
            col += weld_color * flare * sp;
        }
    }

    // Nebula fog
    float fog = exp( -d * 0.01 * np );
    col = mix( neb_tint * 0.2, col, fog );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
