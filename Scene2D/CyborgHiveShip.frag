#version 330 core
/*****************************************************************************\
 *                              CyborgHiveShip.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CYBORG HIVE SHIP: A terrifying, claustrophobic flight through the interior of a massive, geometrically perfect
 *  cyborg hive ship.
 *
 *  Cold steel, dense greebles, and scanning lasers that react to the beat.
 *
 *    audioAdvance -> camera flight speed through the hive
 *    audioKick    -> flashes from machinery and lasers
 *    audioSwell   -> ambient interior glow and active nodes
 *    audioChromaHue-> palette offset for the hive's energy
 *
 *  Per-activation variety:
 *    techP float complexity of the greebles and structures (0.5..1.5)
 *    glowP float intensity of the hive nodes (0.5..2.0)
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

uniform float techP; ///< Tech knob: complexity of the greebles and structures (0.5..1.5).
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

float hitMat = 0.0;  ///< Material of the last surface the ray hit (set by the distance field).
float hitGlow = 0.0; ///< Glow of the last surface the ray hit (set by the distance field).

/**  The scene's distance field: distance from p to the nearest surface.
 *
 * @param p   The point. (in)
 * @param tp  Scene parameter (see the file). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, float tp )
{
    float d = 1e10;
    float mat = 0.0;
    float glow = 0.0;

    // Main tunnel is a square shaft
    vec3 q = p;
    q.xy = abs( q.xy );
    float shaft = 4.0 - max( q.x, q.y );
    if ( shaft < d )
    {
        d = shaft;
        mat = 1.0;
    }

    // Grid repetition for greebles
    vec3 cell = floor( p * 2.0 );
    vec3 lq = fract( p * 2.0 ) - 0.5;

    // Check if cell is on the walls
    if ( max( abs( cell.x ), abs( cell.y ) ) >= 7.0 )
    {
        float h = hash31( cell );
        if ( h < 0.8 * tp )
        {
            float b = sdBox(
                lq, vec3( 0.4 * hash31( cell + 1.0 ), 0.4 * hash31( cell + 2.0 ), 0.4 + 0.2 * hash31( cell + 3.0 ) ) );
            if ( b / 2.0 < d )
            {
                d = b / 2.0;
                mat = 2.0; // Machinery

                if ( h < 0.1 )
                {
                    glow = 1.0; // Hive node
                }
            }
        }
    }

    // Giant structural pillars crossing the shaft
    vec3 pq = p;
    pq.z = mod( pq.z, 20.0 ) - 10.0;
    float p_id = floor( p.z / 20.0 );

    if ( hash11( p_id ) > 0.5 )
    {
        // Vertical pillar
        float pillar = sdBox( pq, vec3( 1.0, 5.0, 1.0 ) );
        if ( pillar < d )
        {
            d = pillar;
            mat = 3.0;
            // (a lit panel of the pillar since 04.12.2026: a hash of the point itself lit a tenth of the pillar's
            // pixels, another tenth every frame -- a sparkling pillar on the bench with the event piece)
            glow = step( 0.9, hash21( floor( pq.yz * 2.0 + 0.5 ) ) );
        }
    }
    else
    {
        // Horizontal pillar
        float pillar = sdBox( pq, vec3( 5.0, 1.0, 1.0 ) );
        if ( pillar < d )
        {
            d = pillar;
            mat = 3.0;
            glow = step( 0.9, hash21( floor( pq.xz * 2.0 + 0.5 ) ) ); // (see above)
        }
    }

    // A passage through every pillar along the camera's line (x = y = 0): the camera flew straight through them,
    // and for a third of a second every few seconds every ray started inside a pillar -- noise and black frames
    // (the jump screening of 02.12.2026).
    d = max( d, 1.2 - length( p.xy ) );

    hitMat = mat;
    hitGlow = glow;

    return d;
}

/**  How much a point lies on a glowing hive node of the walls (the greeble boxes the field draws with glow 1).
 *
 * @param p   The point. (in)
 * @param tp  Scene parameter (see the file). (in)
 *
 * @return
 *   1 on a node's surface, 0 off it.
 **/
float nodeGlow( vec3 p, float tp )
{
    vec3 cell = floor( p * 2.0 );
    vec3 lq = fract( p * 2.0 ) - 0.5;
    if ( max( abs( cell.x ), abs( cell.y ) ) < 7.0 )
        return 0.0;
    float h = hash31( cell );
    if ( h >= 0.8 * tp || h >= 0.1 )
        return 0.0;
    float b = sdBox( lq,
                     vec3( 0.4 * hash31( cell + 1.0 ), 0.4 * hash31( cell + 2.0 ), 0.4 + 0.2 * hash31( cell + 3.0 ) ) );
    return 1.0 - smoothstep( 0.03, 0.08, b );
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p   The surface point. (in)
 * @param tp  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float tp )
{
    vec2 e = vec2( 0.02, 0.0 );
    return normalize( vec3(
        map( p + e.xyy, tp ) - map( p - e.xyy, tp ),
        map( p + e.yxy, tp ) - map( p - e.yxy, tp ),
        map( p + e.yyx, tp ) - map( p - e.yyx, tp ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float tp = ( techP > 0.01 ? techP : 1.0 );
    float gp = ( glowP > 0.01 ? glowP : 1.0 );
    float hue = ( hueP > 0.01 ? hueP : 0.0 );

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    float drift = time * 4.0 + audioAdvance * 15.0;

    // Camera rotating inside the shaft 90 degrees occasionally
    float phase = floor( time * 0.20 );
    float cam_roll = smoothstep( 0.0, 1.0, fract( time * 0.2 ) ) * 1.570796 + phase * 1.570796;

    vec3 ro = vec3( 0.0, 0.0, drift );

    // No camera shake: the kick shook the camera at random here until 17.10.2026 -- the standing rule is that
    // camera, zoom and rotation never follow the audio.

    vec3 ta = ro + vec3( 0.0, 0.0, 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = cam_roll + audioPhase * 0.1;
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    float d = 0.0;
    vec3  p;
    float m = 0.0;
    float g = 0.0;
    int   steps = 0;

    for ( int i = 0; i < 90; ++i )
    {
        p = ro + rd * d;
        float ds = map( p, tp );
        m = hitMat;
        g = hitGlow;
        steps = i;
        if ( ds < 0.01 * ( 1.0 + d * 0.05 ) )
            break;
        d += ds * 0.75;
        if ( d > 80.0 )
        {
            m = 0.0;
            break;
        }
    }

    vec3 col = vec3( 0.0 );

    vec3 hive_color = imgPalette( 0.3 );                    // usually sickly green/yellow
    vec3 laser_color = imgPalette( 0.8 + audioKick * 0.2 ); // Red lasers

    if ( m > 0.5 )
    {
        vec3 n = calcNormal( p, tp );

        // Spot light from camera
        float dif = max( dot( n, normalize( ro - p ) ), 0.0 );

        vec3 albedo = vec3( 0.1, 0.12, 0.15 ); // dark metal
        if ( m == 3.0 )
            albedo = vec3( 0.05 ); // darker pillars

        col = albedo * ( 0.34 + dif * 1.45 );

        // Specular
        float spec = pow( max( dot( reflect( -normalize( ro - p ), n ), -rd ), 0.0 ), 32.0 );
        col += vec3( 0.5 ) * spec;

        // A node of the wall drawn as the frame's thirtieth of a second, at four instants across it (since 04.12.2026):
        // the walls lie along the flight, the camera passes a node's end at a third of a cell a frame, and the lit ends
        // and the gaps between them blinked (15 frames of a blinking tile in 22 s on the bench with the event piece;
        // the travel is drift's rate with the advance's ~0.05 a second)
        if ( m == 2.0 )
        {
            float gs = 0.0;
            for ( int k = 0; k < 4; ++k )
                gs += 0.25 * nodeGlow( p + vec3( 0.0, 0.0, 4.75 * ( float( k ) / 3.0 - 0.5 ) / 30.0 ), tp );
            g = gs;
        }
        if ( g > 0.0 )
        {
            // A soft wave that runs across a face too, at a third of the pace: along z alone a wall seen face-on (one z
            // all over) lit whole within two frames on the sine's steep edge -- every pass of a wall, a frame of light
            // over half the picture (the recheck of the catalogue bench, 03.12.2026; it was a step before that).
            float blink = 0.5 + 0.5 * sin( p.z * 5.0 + ( p.x + p.y ) * 4.0 - time * 3.0 + 2.0 * audioSwell );
            // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
            col += hive_color * blink * g * gp * ( 1.0 + audioKick * 0.4 ); // (0.8 until 04.12.2026, V7d)
        }

        // Scanning lasers traversing the walls
        // (a soft band that fades near the eye: the hard band swept past the eye every two seconds and lit the whole
        // frame for one -- 7 flicker frames in 21 s on the recheck of the catalogue bench, 03.12.2026)
        // (at 2 units a second and 0.12 wide since the evening of 04.12.2026, 5 and 0.08 until then: the band ran twice
        // its width a frame through the shaft and strobed)
        float scan_z = fract( p.z * 0.1 - time * 0.2 ) * 10.0;
        // ... and only on faces across the laser's plane (one of constant z): a face turned toward the flight lies in
        // that plane, and the band crossed the whole of it within a frame (the passage's back wall, a frame of pink
        // over a third of the picture every few seconds)
        float laser = exp( -pow( ( scan_z - 5.0 ) / 0.12, 2.0 ) ) * smoothstep( 1.5, 6.0, length( p - ro ) )
                      * pow( 1.0 - abs( n.z ), 2.0 );
        col += laser_color * 3.3 * laser * gp * ( 1.0 + 0.4 * audioKick ); // (5.0 for the narrower band)

        // (darkened where the eye grazes a face, not by the march's step count, since 04.12.2026: the count is a whole
        // number that differs from one frame to the next where a ray grazes a wall, and the frame's edges blinked by
        // its steps -- 20 to 26 frames of a blinking tile in 22 s on the bench with the event piece)
        col *= 0.45 + 0.55 * abs( dot( n, rd ) );

        // Dark within 3.5 units of the eye (since 04.12.2026): only a pillar comes that near -- the flight passes
        // through its hole 1.2 from its faces -- and its faces and the head-on gleam of the camera's light on them
        // swept over a corner of the frame within a few frames, lit (21 frames of a blinking tile in 22 s on the bench
        // with the event piece, the most in the corners the pillar passed; not measured after this change)
        col *= smoothstep( 1.2, 3.5, d );
    }

    // Atmospheric darkness -- weight grows with distance (exp(-d*k) alone
    // is 1.0 at the camera and would darken the NEAREST geometry most).
    col = mix( col, vec3( 0.01, 0.02, 0.01 ), 1.0 - exp( -d * 0.04 ) );

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
