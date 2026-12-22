#version 330 core
/*****************************************************************************\
 *                              CryosleepChamber.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CRYOSLEEP CHAMBER: Flight down an endless, monumental hallway lined with thousands of cryosleep pods aboard a
 *  generation ship.
 *
 *  The pods pulse with vital signs and life-support lights synchronized to the beat.
 *
 *    audioAdvance -> camera flight speed down the hallway
 *    audioKick    -> flashes of alarm/activation lights
 *    audioSwell   -> ambient corridor lighting and fog
 *    audioChromaHue-> palette offset for the pod lights
 *
 *  Per-activation variety:
 *    podP float complexity and layout of the pods (0.5..1.5)
 *    glowP float intensity of the life-support lights (0.5..1.5)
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
// Both count from THIS activation instead of from the program start.
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float podP;  ///< Pod knob: complexity and layout of the pods (0.5..1.5).
uniform float glowP; ///< Glow / afterglow knob, 0..1.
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

float hitMat = 0.0;  ///< Material of the last surface the ray hit (set by the distance field).
float hitGlow = 0.0; ///< Glow of the last surface the ray hit (set by the distance field).

/**  The scene's distance field: distance from p to the nearest surface.
 *
 * @param p   The point. (in)
 * @param pp  Scene parameter (see the file). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, float pp )
{
    float d = 1e10;
    float mat = 0.0;
    float glow = 0.0;

    // Hallway boundaries
    float floor_dist = p.y + 3.0;
    float ceil_dist = 3.0 - p.y;
    float wall_dist = 4.0 - abs( p.x );

    float hall = min( min( floor_dist, ceil_dist ), wall_dist );
    if ( hall < d )
    {
        d = hall;
        mat = 1.0;
    }

    // Repetition for the pods
    vec3 q = p;
    q.z = mod( q.z, 2.0 ) - 1.0;

    // Pods along the walls
    vec3 left_wall = p;
    left_wall.x += 3.5;
    left_wall.z = mod( left_wall.z, 2.0 ) - 1.0;

    vec3 right_wall = p;
    right_wall.x -= 3.5;
    right_wall.z = mod( right_wall.z, 2.0 ) - 1.0;

    // Create racks of pods vertically
    float y_id = floor( ( p.y + 2.5 ) / 1.5 );
    vec3  lwq = left_wall;
    lwq.y = mod( lwq.y + 2.5, 1.5 ) - 0.75;

    vec3 rwq = right_wall;
    rwq.y = mod( rwq.y + 2.5, 1.5 ) - 0.75;

    // Box for the pod
    if ( p.y > -2.5 && p.y < 2.5 )
    {
        float l_pod = sdBox( lwq, vec3( 0.5, 0.6, 0.8 ) );
        float r_pod = sdBox( rwq, vec3( 0.5, 0.6, 0.8 ) );

        float pods = min( l_pod, r_pod );

        // Window on the pod
        float window_l = sdBox( lwq - vec3( 0.5, 0.0, 0.0 ), vec3( 0.1, 0.4, 0.6 ) );
        float window_r = sdBox( rwq - vec3( -0.5, 0.0, 0.0 ), vec3( 0.1, 0.4, 0.6 ) );

        if ( window_l < l_pod || window_r < r_pod )
        {
            glow = 1.0; // Life support glass
        }

        if ( pods < d )
        {
            d = pods;
            mat = 2.0;
        }

        // Status lights
        float light_l = sdBox( lwq - vec3( 0.5, 0.5, 0.0 ), vec3( 0.1, 0.05, 0.1 ) );
        float light_r = sdBox( rwq - vec3( -0.5, 0.5, 0.0 ), vec3( 0.1, 0.05, 0.1 ) );
        float lights = min( light_l, light_r );

        if ( lights < d )
        {
            d = lights;
            mat = 3.0;
            glow = 2.0;
        } // Status light
    }

    // Support pillars
    float pz = mod( p.z, 10.0 ) - 5.0;
    float pill_l = length( max( abs( vec2( p.x + 3.9, pz ) ) - vec2( 0.2, 0.5 ), 0.0 ) );
    float pill_r = length( max( abs( vec2( p.x - 3.9, pz ) ) - vec2( 0.2, 0.5 ), 0.0 ) );
    float pillars = min( pill_l, pill_r );
    if ( pillars < d )
    {
        d = pillars;
        mat = 1.0;
        glow = 0.0;
    }

    hitMat = mat;
    hitGlow = glow;
    return d;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p   The surface point. (in)
 * @param pp  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float pp )
{
    vec2 e = vec2( 0.02, 0.0 );
    return normalize( vec3(
        map( p + e.xyy, pp ) - map( p - e.xyy, pp ),
        map( p + e.yxy, pp ) - map( p - e.yxy, pp ),
        map( p + e.yyx, pp ) - map( p - e.yyx, pp ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float pp = ( podP > 0.01 ? podP : 1.0 );
    float gp = ( glowP > 0.01 ? glowP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // The distance flown is the coordinate the noise field is sampled at --
    // it MUST start at 0 with every entrance.  With `time` it stood at 7200
    // here after an hour, and `sin(n * 12.9898)` has no resolution left for
    // neighbouring cells at such arguments: the noise turns constant and the
    // picture flat or black.  The music's push stays; it, too, just counts
    // from the entrance.
    float drift = sceneTime * 2.0 + sceneAdvance * 5.0;

    vec3 ro = vec3( 0.0, 0.0, drift );

    // No camera shake: the kick shook the camera at random here until 17.10.2026 -- the standing rule is that
    // camera, zoom and rotation never follow the audio.

    vec3 ta = ro + vec3( 0.0, 0.0, 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    vec2 ruv = uv;
    vec3 rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    float d = 0.0;
    vec3  p;
    float m = 0.0;
    float g = 0.0;
    int   steps = 0;

    for ( int i = 0; i < 90; ++i )
    {
        p = ro + rd * d;
        float ds = map( p, pp );
        m = hitMat;
        g = hitGlow;
        steps = i;
        if ( ds < 0.01 * ( 1.0 + d * 0.05 ) )
            break;
        d += ds * 0.8;
        if ( d > 60.0 )
        {
            m = 0.0;
            break;
        }
    }

    vec3 col = vec3( 0.0 );

    vec3 pod_color = max( imgPalette( 0.3 ), vec3( 0.14, 0.26, 0.34 ) );   // cool blue/cyan for cryo
    vec3 alert_color = max( imgPalette( 0.9 ), vec3( 0.55, 0.20, 0.10 ) ); // warm red/orange for alert

    if ( m > 0.5 )
    {
        vec3 n = calcNormal( p, pp );

        // Simple lighting from corridor center
        float dif = max( dot( n, normalize( vec3( 0.0, 0.0, p.z - ro.z + 5.0 ) - p ) ), 0.0 );

        vec3 albedo = vec3( 0.3 ); // clinical white/grey

        if ( m == 1.0 )
        {
            // Walls/floor
            albedo *= 0.5 + 0.5 * hash21( floor( p.xz * 2.0 ) ); // tiles
            col = albedo * ( 0.05 + dif * 0.5 * ( 1.0 + audioSwell ) );

            // Floor guide lights
            if ( p.y < -2.9 && abs( p.x ) < 1.0 && mod( p.z, 2.0 ) < 1.0 )
            {
                col += pod_color * ( 1.0 + audioSwell ) * gp;
            }
        }
        else if ( m == 2.0 )
        {
            // Pod bodies
            col = albedo * ( 0.1 + dif * 0.5 );

            // Pod window glow
            if ( g == 1.0 )
            {
                // (over a band, not at a step: the wave runs along z, and a pod's face turned toward the flight --
                // one z all over -- switched whole in a frame, and with every move of the level; found in the source on
                // 03.12.2026, after the old 2D CyborgHiveShip's walls)
                float vitals = smoothstep( 0.1, 0.9, sin( p.z * 10.0 - time * 5.0 ) + audioLevel );
                col += pod_color * vitals * gp * ( 0.5 + audioSwell );

                // Reflection on glass
                float spec = pow( max( dot( reflect( -normalize( vec3( 0.0, 0.0, p.z ) - p ), n ), -rd ), 0.0 ), 16.0 );
                col += vec3( 1.0 ) * spec * 0.5;
            }
            // Status lights
            else if ( g == 2.0 )
            {
                float z_id = floor( p.z / 2.0 );
                float y_id = floor( ( p.y + 2.5 ) / 1.5 );
                float is_awake = step( 0.95, hash21( vec2( z_id, y_id + time * 0.1 ) ) ); // some pods randomly
                                                                                          // wake/alarm

                vec3 l_col = mix( pod_color, alert_color, is_awake + audioKick );
                // (a soft alarm pulse at 1.5 a second, not a square wave at 5 -- a strobe -- found in the source on
                // 03.12.2026)
                float blink = is_awake > 0.0 ? 0.5 + 0.5 * sin( 6.2831853 * time * 1.5 ) : 1.0;

                col += l_col * blink * ( 2.0 + audioKick * 3.0 ) * gp;
            }
        }

        col *= clamp( 1.0 - float( steps ) * 0.015, 0.1, 1.0 );
    }

    // Cryo-fog (volumetric)
    float fog = exp( -d * 0.05 );
    vec3  fog_col = mix( vec3( 0.02, 0.05, 0.1 ), pod_color, 0.2 ) * ( 0.5 + audioSwell * 1.5 );
    col = mix( fog_col, col, fog );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
