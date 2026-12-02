#version 330 core
/*****************************************************************************\
 *                              ParametricPavilion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARAMETRIC PAVILION: a white, flowing interior in the manner of Zaha Hadid -- walls, floor and ceiling one
 *  continuous surface that swells, twists and folds as it runs ahead, with long slit skylights curving along it,
 *  and in its creases lines of light that follow the curvature and run along the surfaces in the rhythm.
 *
 *  All white, glossy, soft shadows gathering in the folds.  The camera glides slowly through.
 *
 *  The space is a deformed tube with a flat floor, ray-marched as a signed
 *  distance field.
 *
 *  Audio Reactivity:
 *    audioBass   -> the brightness of the light lines (light)
 *    audioKick   -> pulses running along them (light)
 *    audioSwell  -> the daylight through the skylights (slow)
 *    audioLevel  -> brightness
 *    sceneTime / sceneAdvance -> the glide (constant speed), the running light
 *
 *  Per-activation variety: twistP (how strongly the space twists), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float twistP; ///< Twist knob, 0..1.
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

float gTw; ///< Twist of the pavilion this frame.

/**  The cross-section's centre drifts and the section twists along z.
 *
 * @param z  Depth. (in)
 *
 * @return
 *   The axis's x/y offset.
 **/
vec2 axis( float z )
{
    return vec2( 0.9 * sin( z * 0.11 ), 0.4 * sin( z * 0.08 + 1.0 ) );
}

/**  Section coordinates: angle around the axis (twisted) and the radius.
 *
 * @param th  Angle around the axis (twisted). (in)
 * @param z   Depth. (in)
 *
 * @return
 *   The radius.
 **/
float radiusAt( float th, float z )
{
    return 3.0 + 0.7 * sin( th * 2.0 + z * 0.23 * gTw ) + 0.35 * sin( th * 3.0 - z * 0.17 + 2.0 )
           + 0.25 * sin( z * 0.31 );
}

/**  Distance to the pavilion's shell (a twisted tube), scaled down for safe steps.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float sdf( vec3 p )
{
    vec2  q = p.xy - axis( p.z );
    float th = atan( q.y, q.x ) + gTw * 0.12 * p.z;
    float tube = radiusAt( th, p.z ) - length( q );
    // Signed distance scaled down: the radius varies, so steps must be careful.
    tube *= 0.7;
    float floor_d = p.y + 1.6;
    return min( tube, floor_d );
}

/**  Surface normal by central differences.
 *
 * @param p  The surface point. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 normalAt( vec3 p )
{
    vec2 e = vec2( 0.01, 0.0 );
    return normalize( vec3( sdf( p + e.xyy ) - sdf( p - e.xyy ),
                            sdf( p + e.yxy ) - sdf( p - e.yxy ),
                            sdf( p + e.yyx ) - sdf( p - e.yyx ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    gTw = 0.5 + 1.0 * clamp( twistP, 0.0, 1.0 );

    // Gliding along the space's axis, eyes a little above the floor.
    float zc = T * 0.45;
    vec3  ro = vec3( axis( zc ).x * 0.7, 0.1, zc );
    vec3  look = vec3( axis( zc + 6.0 ).x * 0.7, 0.3, zc + 6.0 );
    vec3  fw = normalize( look - ro );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) );
    vec3  up = cross( fw, rt );
    vec3  rd = normalize( p.x * rt + p.y * up + 1.0 * fw );

    float t = 0.05;
    float d = 0.0;
    for ( int i = 0; i < 110; ++i )
    {
        d = sdf( ro + rd * t );
        if ( abs( d ) < 0.002 * t || t > 60.0 )
            break;
        t += d;
    }
    vec3 P = ro + rd * t;
    vec3 n = normalAt( P );

    // Surface coordinates for the skylights and light lines.
    vec2  q = P.xy - axis( P.z );
    float th = atan( q.y, q.x ) + gTw * 0.12 * P.z;
    float tube_d = ( radiusAt( th, P.z ) - length( q ) ) * 0.7;
    bool  is_floor = ( P.y + 1.6 ) < tube_d;

    // Soft occlusion from the distance field.
    float ao = 0.0;
    for ( int k = 1; k <= 4; ++k )
    {
        float h = 0.15 * float( k );
        ao += ( h - sdf( P + n * h ) ) / h;
    }
    ao = clamp( 1.0 - 0.3 * ao, 0.2, 1.0 );

    // Daylight from above; the skylight slits curve along the ceiling.
    float sky = max( dot( n, normalize( vec3( 0.2, -1.0, 0.1 ) ) ) * -1.0, 0.0 );
    vec3  white = vec3( 0.93, 0.93, 0.95 ) * 1.4;
    vec3  col = white
                * ( 0.62 + 0.35 * max( dot( n, vec3( 0.0, 1.0, 0.0 ) ), 0.0 ) + 0.18 * max( -n.y, 0.0 ) + 0.1 * n.x )
                * ao;
    col *= 0.85 + 0.25 * swell;
    if ( !is_floor )
    {
        // Skylight slits: bright bands winding across the ceiling.
        float slit = sin( th * 2.0 + P.z * 0.35 );
        float sl = smoothstep( 0.93, 0.97, slit ) * smoothstep( -0.2, 0.6, q.y );
        col = mix( col, vec3( 1.0, 1.0, 1.02 ) * ( 1.6 + 0.8 * swell ), sl );
        // Light lines in the creases: iso-lines of the fold field, running.
        float field = th * 3.0 + P.z * 0.5 * gTw;
        float fl = abs( fract( field / 6.2831853 * 3.0 ) - 0.5 );
        float fwl = min( fwidth( field / 6.2831853 * 3.0 ), 0.08 ) * 1.2 + 0.004; // capped: the angle wraps
        float line = smoothstep( fwl + 0.01, 0.0, fl - 0.005 ) * ( 1.0 - sl );
        float run = pow( 0.5 + 0.5 * sin( P.z * 1.2 - T * 1.5 + th ), 6.0 );
        vec3  lc = mix( vec3( 0.7, 0.85, 1.0 ), imgPalette( 0.55 + hueP * 0.159 ) * 1.3, 0.35 );
        col += lc * line * ( 0.25 + 1.2 * bass + run * ( 0.4 + 1.5 * kick ) ) * exp( -t * 0.03 );
    }
    else
    {
        // The glossy floor mirrors the bright skylights faintly.
        vec3  rr = reflect( rd, n );
        float t2 = 0.05;
        for ( int i = 0; i < 40; ++i )
        {
            float d2 = sdf( P + n * 0.02 + rr * t2 );
            if ( d2 < 0.01 || t2 > 30.0 )
                break;
            t2 += d2;
        }
        vec3  R = P + rr * t2;
        vec2  rq = R.xy - axis( R.z );
        float rth = atan( rq.y, rq.x ) + gTw * 0.12 * R.z;
        float rsl = smoothstep( 0.93, 0.97, sin( rth * 2.0 + R.z * 0.35 ) ) * smoothstep( -0.2, 0.6, rq.y );
        col += vec3( 1.0 ) * rsl * 0.35 * exp( -t2 * 0.05 );
        col += white * 0.08 * max( rr.y, 0.0 );
    }
    // Depth: the far end glows white.
    col = mix( col, vec3( 0.96, 0.97, 1.0 ) * 1.5, 1.0 - exp( -t * 0.02 ) );

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    // Highlights x0.8 before the clamp (17.10.2026): 7 % of the frame was bright, colourless and flat -- values
    // above 1 clipped to one plateau, which the soft knee and the auto exposure turned into a flat grey.  The
    // auto exposure lifts the frame back; the highlights keep their gradation.
    const float HiK = 0.8;
    fragColor = vec4( clamp( cat_tone * HiK, 0.0, 1.0 ), 1.0 );
}
