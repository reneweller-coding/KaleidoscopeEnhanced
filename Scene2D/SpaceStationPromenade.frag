#version 330 core
/*****************************************************************************\
 *                              SpaceStationPromenade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPACE STATION PROMENADE: The camera wanders through the grand, high-tech promenade of a massive rotating space
 *  station.
 *
 *  Huge windows offer glimpses of the starfield outside. Neon lights and holograms pulse to the beat.
 *
 *    audioAdvance -> walking/flight speed along the promenade
 *    audioKick    -> flashes from advertising holograms and accent lights
 *    audioSwell   -> ambient daylight/interior lighting
 *    audioChromaHue-> palette offset for the interior lights
 *
 *  Per-activation variety:
 *    archP float complexity of the station architecture (0.5..1.5)
 *    glowP float intensity of the neon lights (0.5..2.0)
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

uniform float archP; ///< Arch knob: complexity of the station architecture (0.5..1.5).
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

/**  Distance to a cylinder oriented along Z
 *
 * @param p  The point. (in)
 * @param r  Radius. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdCylinder( vec3 p, float r )
{
    return length( p.xy ) - r;
}

float hitMat = 0.0;  ///< Material of the last surface the ray hit (set by the distance field).
float hitGlow = 0.0; ///< Glow of the last surface the ray hit (set by the distance field).

/**  The scene's distance field: distance from p to the nearest surface.
 *
 * @param p   The point. (in)
 * @param ap  Scene parameter (see the file). (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, float ap )
{
    float d = 1e10;
    float mat = 0.0;
    float glow = 0.0;

    // The main promenade tube (rotating cylinder)
    float r = 5.0;
    float tube = r - length( p.xy );

    // We want the interior.
    if ( tube < d )
    {
        d = tube;
        mat = 1.0;
    }

    // Repetition along Z for ribs and windows
    float pz = mod( p.z, 4.0 ) - 2.0;
    float z_id = floor( p.z / 4.0 );

    // Circular ribs.  The whole map is an INTERIOR field -- `tube` above is
    // `r - length(p.xy)`, the gap from a point inside the cylinder out to its
    // wall.  This term was written the other way round (`length - (r-0.2)`),
    // an EXTERIOR distance, so at the camera's radius of 2 it evaluated to
    // -2.8: negative, i.e. "already inside a rib", everywhere the rib's own
    // z-band applied.  The march then satisfied `ds < 0.01` at step 0 and
    // shaded the entire frame with the dark rib albedo from the camera's own
    // position -- a flat sheet instead of a corridor, for a quarter of every
    // 4-unit z period.  Radial term flipped to match `tube`.
    float rib = max( ( r - 0.2 ) - length( p.xy ), abs( pz ) - 0.5 );

    if ( rib < d )
    {
        d = rib;
        mat = 2.0;
    }

    // Angular repetition for interior structures
    float a = atan( p.y, p.x );
    float sector = floor( a / ( 3.14159 / 4.0 ) );
    float sa = a - sector * ( 3.14159 / 4.0 ) - ( 3.14159 / 8.0 );

    vec2 polar_p = length( p.xy ) * vec2( cos( sa ), sin( sa ) );
    vec3 local_p = vec3( polar_p.x, polar_p.y, pz );

    // Pillars/structures on the walls
    float pillar = sdBox( local_p - vec3( r, 0.0, 0.0 ), vec3( 0.5, 0.5, 1.0 ) );

    // Cut out windows from the main tube (when not on a rib and in certain sectors)
    float window_cut = sdBox( local_p - vec3( r, 0.0, 0.0 ), vec3( 0.5, 1.5, 1.0 ) );
    if ( mod( sector, 2.0 ) == 0.0 )
    {
        // Cut window
        tube = max( tube, -window_cut );
        d = min( tube, rib );
        if ( d == tube )
            mat = 1.0;
    }

    if ( pillar < d )
    {
        d = pillar;
        mat = 3.0;
        glow = 1.0;
    }

    // Floating neon signs/holograms in the center
    float sign_box = sdBox( vec3( p.x, p.y + 2.0, pz ), vec3( 0.1, 1.0, 0.8 ) );
    if ( hash11( z_id ) > 0.5 && sign_box < d )
    {
        d = sign_box;
        mat = 4.0;
        glow = 2.0;
    }

    hitMat = mat;
    hitGlow = glow;

    // To allow looking outside, the d must not clip too tightly on the tube if there's a window
    // But raymarching will just go through the negative space.

    return d;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p   The surface point. (in)
 * @param ap  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float ap )
{
    vec2 e = vec2( 0.02, 0.0 );
    return normalize( vec3(
        map( p + e.xyy, ap ) - map( p - e.xyy, ap ),
        map( p + e.yxy, ap ) - map( p - e.yxy, ap ),
        map( p + e.yyx, ap ) - map( p - e.yyx, ap ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float ap = ( archP > 0.01 ? archP : 1.0 );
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

    // Camera rotating inside the station
    float cam_roll = time * 0.1;
    vec3  ro = vec3( 2.0 * cos( cam_roll ), 2.0 * sin( cam_roll ), drift );
    vec3  ta = ro + vec3( -0.5 * cos( cam_roll ), -0.5 * sin( cam_roll ), 1.0 );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    float roll = 0.2 * sin( time * 0.3 ) + audioPhase * 0.1;
    vec2  ruv = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) ) * uv;
    vec3  rd = normalize( ruv.x * uu + ruv.y * vv + 1.2 * ww );

    float d = 0.0;
    vec3  p;
    float m = 0.0;
    float g = 0.0;
    int   steps = 0;

    for ( int i = 0; i < 80; ++i )
    {
        p = ro + rd * d;
        float ds = map( p, ap );
        m = hitMat;
        g = hitGlow;
        steps = i;
        if ( ds < 0.01 * ( 1.0 + d * 0.05 ) )
            break;
        d += ds * 0.8;
        if ( d > 80.0 )
        {
            m = 0.0;
            break;
        } // look out window
    }

    vec3 col = vec3( 0.0 );

    vec3 sign_color1 = imgPalette( 0.3 );
    vec3 sign_color2 = imgPalette( 0.8 + audioKick * 0.1 );

    if ( m > 0.5 && d < 80.0 )
    {
        vec3 n = calcNormal( p, ap );

        // Interior light (from center)
        vec3  light_dir = normalize( vec3( 0.0, 0.0, p.z ) - p );
        float dif = max( dot( n, light_dir ), 0.0 );

        vec3 albedo = vec3( 0.2 );
        if ( m == 1.0 )
            albedo = vec3( 0.6, 0.65, 0.7 ); // white panels
        if ( m == 2.0 )
            albedo = vec3( 0.3, 0.3, 0.35 ); // dark ribs

        col = albedo * ( 0.5 + dif * ( 1.5 + audioSwell ) );

        // Glows
        if ( g == 1.0 )
        {
            float strip = step( 0.8, fract( p.z * 2.0 ) );
            // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
            // catalogue bench)
            col += sign_color1 * strip * gp * ( 1.0 + audioKick * 0.8 );
        }
        else if ( m == 4.0 && g == 2.0 )
        {                                                                     // Hologram signs
            float flicker = step( 0.1, hash11( floor( time * 8.0 + p.z ) ) ); // was 20 Hz -- over the noise-strobe
                                                                              // budget
            float scanline = sin( p.y * 100.0 - time * 10.0 ) * 0.5 + 0.5;
            vec3  sc = mix( sign_color1, sign_color2, hash11( floor( p.z ) ) );
            // (03.12.2026: the drums' light at 40 %, as in the scenes that write the factor first -- the recheck of the
            // catalogue bench)
            col = sc * flicker * scanline * gp * ( 2.0 + audioKick * 1.2 );
        }

        col *= clamp( 1.0 - float( steps ) * 0.01, 0.1, 1.0 );
    }
    else
    {
        // Outside window (starfield)
        vec3 bg_col = vec3( 0.0 );
        for ( int i = 0; i < 2; ++i )
        {
            float sc = 50.0 + 50.0 * float( i );
            vec3  st = rd * sc;
            vec3  cell = floor( st );
            vec3  f = fract( st ) - 0.5;
            if ( hash11( dot( cell, vec3( 12.3, 45.6, 78.9 ) ) ) > 0.98 )
            {
                bg_col += mix( sign_color1, vec3( 1.0 ), hash11( cell.x ) ) * exp( -length( f ) * length( f ) * 400.0 );
            }
        }
        col = bg_col * ( 0.8 + audioSwell * 0.6 );
    }

    // Atmospheric haze inside.  The corridor is marched out to d = 80, but the
    // rate was 0.05 -- a half-distance of 14 units, so past d = 30 the picture
    // was more than three quarters replaced by the constant below, and the
    // whole promenade measured as a flat sheet (spatial sd 0.003).  It also
    // made the scene read as a strobe: on an almost constant frame the median
    // frame difference is near zero, so the sign flicker became a 45x outlier.
    // 0.012 puts the half-distance at 58 units, i.e. the depth actually being
    // marched, and keeps the far end hazy without erasing the near end.
    if ( d < 80.0 )
    {
        col = mix( col, vec3( 0.03, 0.04, 0.06 ), 1.0 - exp( -d * 0.012 ) );
    }

    if ( hue > 0.001 )
        col = hueRot( col, 0.2 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
