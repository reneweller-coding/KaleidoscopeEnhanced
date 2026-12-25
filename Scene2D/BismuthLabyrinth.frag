#version 330 core
/*****************************************************************************\
 *                              BismuthLabyrinth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BISMUTH LABYRINTH: Raymarched infinite 3D hopper crystal labyrinth of metallic elemental bismuth.
 *
 *  Stepped 90-degree geometric terraces, thin-film optical interference rainbow oxidation layers, specular metallic
 *  reflections, and audio-reactive architectural fractals filling the screen.
 *
 *    audioSwell   -> pulses fractal hopper terrace depth & step density, and opens out the flight corridor
 *                    carved through the crystal (the chamber widens as the music swells; on the sub-bass, until
 *                    02.12.2026, its walls pumped with every note)
 *    audioKick    -> lifts the chromatic iridescent oxidation reflection where the crystal is lit
 *    audioCentroid-> shifts thin-film rainbow oxide thickness
 *
 *  Per-activation variety:
 *    iterP         float fractal iteration / step scale    (0.6..1.8)
 *    stepP         float terrace hopper step depth         (0.5..1.6)
 *    iridescenceP  float rainbow oxidation glow intensity  (0.5..2.2)
 *    hueP          float global hue rotation               (0..6.28)
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;  ///< Sub-bass band level, 0..1.
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioMid;      ///< Mid band level, 0..1.
uniform float audioHigh;     ///< High band level, 0..1.
uniform float audioFlux;     ///< Spectral flux (how fast the spectrum changes), 0..1.

uniform float iterP;        ///< Iter knob: fractal iteration / step scale, 0.6..1.8.
uniform float stepP;        ///< Step knob: terrace hopper step depth, 0.5..1.6.
uniform float iridescenceP; ///< Iridescence knob: rainbow oxidation glow intensity, 0.5..2.2.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Thin-film iridescent rainbow color function (Airy/Newton optical rings)
 *
 * @param thickness  Film thickness (phase). (in)
 *
 * @return
 *   The interference colour (RGB).
 **/
vec3 thinFilmColor( float thickness )
{
    vec3 col;
    col.r = sin( thickness * 6.28318 + 0.0 ) * 0.5 + 0.5;
    col.g = sin( thickness * 6.28318 + 2.094 ) * 0.5 + 0.5;
    col.b = sin( thickness * 6.28318 + 4.188 ) * 0.5 + 0.5;
    // Boost vibrancy
    return pow( max( col, 0.0 ), vec3( 1.3 ) ) * 1.5;
}

// ---- Bismuth Hopper Crystal Distance Function: fold space into orthogonal stepped square concentric terraces ----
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
    vec3 d = abs( p ) - b;
    return min( max( d.x, max( d.y, d.z ) ), 0.0 ) + length( max( d, 0.0 ) );
}

// Flight corridor, set once per frame in main().  The labyrinth is carved away
// around this axis so the camera can never end up embedded inside solid
// crystal -- and so every ray that leaves the corridor meets a terrace wall.
vec2  gAxis = vec2( 0.0 ); ///< The corridor's axis (x, y): the camera's track.
float gCorrR = 0.78;       ///< Radius of the corridor this frame (breathes with the sub-bass).

/**  The scene's distance field: distance from p to the nearest surface.
 *
 * @param p         The point. (in)
 * @param outLayer  Receives the crystal layer (for colouring). (out)
 * @param stpScale  Height of the hopper steps. (in)
 * @param boxScale  Size of the boxes. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float map( vec3 p, out float outLayer, float stpScale, float boxScale )
{
    // Spatial repetition for infinite labyrinth
    vec3 c = vec3( 4.0, 4.0, 4.0 );
    vec3 q = mod( p + 0.5 * c, c ) - 0.5 * c;

    // Recursive hopper crystal folding
    float scale = 1.0;
    float layer_acc = 0.0;
    float d = 1e9;

    for ( int i = 0; i < 4; ++i )
    {
        // Orthogonal 90-degree fold
        q = abs( q ) - vec3( 0.65, 0.65, 0.65 ) * stpScale;
        if ( q.x < q.y )
            q.xy = q.yx;
        if ( q.x < q.z )
            q.xz = q.zx;
        if ( q.y < q.z )
            q.yz = q.zy;

        // Step translation
        q.z -= 0.25 * stpScale;
        q = q * 1.45 - vec3( 0.3, 0.3, 0.2 );
        scale *= 1.45;

        // EVERY fold leaves a terrace behind.  Only the innermost one used to
        // be drawn, and that attractor is a sparse dust the march practically
        // never met: the frame was nothing but the far-field haze (measured
        // occ 0.00, contrast 0.001).  Keeping the NEAREST shell of all four
        // levels is what a hopper crystal actually looks like -- nested
        // stepped terraces -- and it gives the corridor solid walls.
        // Each term is a real distance in its own frame divided by that
        // frame's accumulated scale, so the minimum is still a valid DE.
        float dl = sdBox( q, vec3( boxScale * ( 1.0 + 0.25 * float( i ) ) ) ) / scale;
        if ( dl < d )
        {
            d = dl;
            layer_acc = float( i );
        }
    }

    // Carve the flight corridor out of the crystal (intersection with the
    // complement of a tube -> still Lipschitz-1).
    d = max( d, gCorrR - length( p.xy - gAxis ) );

    outLayer = layer_acc;
    return d;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p         The surface point. (in)
 * @param stpScale  Scene parameter passed to the field. (in)
 * @param boxScale  Scene parameter passed to the field. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float stpScale, float boxScale )
{
    float       dummy;
    const float eps = 0.002;
    float       d = map( p, dummy, stpScale, boxScale );
    vec3        n = vec3(
        map( p + vec3( eps, 0.0, 0.0 ), dummy, stpScale, boxScale ) - d,
        map( p + vec3( 0.0, eps, 0.0 ), dummy, stpScale, boxScale ) - d,
        map( p + vec3( 0.0, 0.0, eps ), dummy, stpScale, boxScale ) - d );
    return normalize( n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float iters = ( iterP > 0.0 ) ? iterP : 1.0;
    float stp = ( stepP > 0.0 ) ? stepP : 1.0;
    float irid = ( iridescenceP > 0.0 ) ? iridescenceP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    // Flight camera navigating through the hopper crystal labyrinth
    float cam_z = time * 0.5 + audioAdvance * 0.3; // ruhigerer Vorschub
    float cam_x = sin( time * 0.15 ) * 1.2;
    float cam_y = cos( time * 0.12 ) * 1.2;
    vec3  ro = vec3( cam_x, cam_y, cam_z );

    // The corridor follows the camera's own x/y, so the lens always sits in
    // open crystal air.  SUB-BASS opens the chamber out (documented mapping;
    // it was declared but never actually used before).
    gAxis = vec2( cam_x, cam_y );
    gCorrR = 0.72 + 0.24 * clamp( audioSwell, 0.0, 1.0 ); // the swell: on the sub-bass the walls pumped with every note

    // Look-at direction with gentle banking
    float look_z = cam_z + 3.0;
    vec3  ta = vec3( cam_x + sin( time * 0.15 + 0.4 ) * 0.6, cam_y + cos( time * 0.12 + 0.4 ) * 0.6, look_z );

    vec3 ww = normalize( ta - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );
    vec3 rd = normalize( uv.x * uu + uv.y * vv + 1.2 * ww );

    // Raymarch
    float t = 0.0;
    float max_dist = 26.0;
    // Explicit hit FLAG: the old code used `hit_dist > 0.0` as the did-we-hit
    // test, so a surface met at t == 0 (camera flush against a terrace) was
    // silently shaded as a miss.
    bool  hit = false;
    float hit_dist = 0.0;
    float hit_layer = 0.0;
    // The terrace fold only has a reachable attractor while the step scale stays
    // below ~1.0; above that the labyrinth walls retreat out of march range and the
    // frame renders as flat black. Clamp into the range that actually carries geometry
    // so the crystal fills the view for every preset / swell value.
    float stpScale = clamp( stp * ( 1.0 + 0.10 * audioSwell ), 0.60, 0.88 );
    float boxScale = clamp( 0.45 * iters, 0.40, 0.56 );
    float vol_glow = 0.0;

    for ( int i = 0; i < 110; ++i )
    {
        vec3  p = ro + rd * t;
        float lyr;
        float d = map( p, lyr, stpScale, boxScale );
        // faint volumetric shimmer in the corridors -> the gaps between terraces
        // still read as lit crystal air rather than as holes
        vol_glow += exp( -abs( d ) * 9.0 ) * 0.014;
        // Absolute term in the threshold: without it the test collapses to
        // d < 0 at t == 0 and the first sample can never register.
        if ( d < 0.0015 * t + 0.0009 )
        {
            hit = true;
            hit_dist = t;
            hit_layer = lyr;
            break;
        }
        t += max( d * 0.75, 0.010 );
        if ( t > max_dist )
            break;
    }
    vol_glow = min( vol_glow, 0.9 );

    // Far-field oxide haze: the labyrinth's own thin-film palette, spread across every
    // ray direction so misses land on atmosphere instead of black.
    float haze_t = 0.35 + 0.25 * ( rd.y * 0.5 + 0.5 ) + 0.15 * sin( rd.x * 3.0 + audioAdvance * 0.05 )
                   + audioCentroid * 0.2;
    vec3  col = min( thinFilmColor( haze_t ) * ( 0.055 + 0.045 * audioLevel ), vec3( 0.16 ) );

    if ( hit )
    {
        vec3 p = ro + rd * hit_dist;
        vec3 n = calcNormal( p, stpScale, boxScale );
        vec3 view = -rd;

        // Thin-film interference thickness based on surface angle, depth & position
        float dot_nv = max( dot( n, view ), 0.0 );
        // audioAdvance instead of audioCentroid: the centroid jitters every frame
        // and pushed the whole rainbow across the screen -- the "hectic" look.
        float film_thickness = dot_nv * 2.5 + hit_layer * 0.9 + p.z * 0.15 + audioAdvance * 0.06;
        // Capped: thinFilmColor peaks at 1.5 per channel, and with the terraces
        // now actually being hit that peak would land straight on the clip.
        vec3 rainbow_oxide = min( thinFilmColor( film_thickness ), vec3( 1.05 ) );
        rainbow_oxide = mix( vec3( dot( rainbow_oxide, vec3( 0.333 ) ) ), rainbow_oxide, 0.72 );

        // Metallic Bismuth core lighting
        vec3  light_dir = normalize( vec3( 0.5, 0.8, -0.6 ) );
        float diff = max( dot( n, light_dir ), 0.0 );
        vec3  refl = reflect( rd, n );
        float spec = pow( max( dot( refl, light_dir ), 0.0 ), 32.0 );

        // Sample input photo texture on hopper mirrors
        vec2 refl_uv = refl.xy * 0.5 + 0.5;
        vec3 photo_refl = img( clamp( refl_uv, 0.0, 1.0 ) );

        // Ambient occlusion estimate
        float dummy;
        float ao = clamp( map( p + n * 0.15, dummy, stpScale, boxScale ) / 0.15, 0.0, 1.0 );

        // Assemble metallic bismuth surface
        vec3 metallic_base = vec3( 0.85, 0.88, 0.92 ); // Silver/white bismuth metal core
        // Ambient floor on the diffuse term: terraces turned away from the key
        // light used to fall to pure black, punching holes in the corridor.
        vec3 surface_col = mix( metallic_base * ( 0.22 + 0.78 * diff ), rainbow_oxide,
                                clamp( 0.70 * irid, 0.0, 0.88 ) );
        surface_col += min( spec * vec3( 1.0, 0.95, 0.9 ) * ( 1.1 + audioKick * 1.1 ),
                            vec3( 0.55 ) );
        surface_col += photo_refl * 0.32 * ( 0.8 + audioLevel * 0.5 );
        surface_col *= ( 0.36 + 0.64 * ao );

        // Distance atmospheric crystal fog
        float fog = 1.0 - exp( -hit_dist * 0.12 );
        vec3  fog_col = mix( vec3( 0.10, 0.06, 0.18 ), vec3( 0.28, 0.16, 0.40 ), dot_nv );
        col = mix( surface_col, fog_col, fog );
    }

    // Corridor shimmer (bounded) so unhit pixels still carry structure
    col += min( thinFilmColor( haze_t + hit_layer * 0.2 ) * vol_glow * 0.35, vec3( 0.30 ) );

    // Audio-reactive rainbow laser pulse on kick
    {
        // On the light that is there, by the kick's own envelope: the gate over it ( smoothstep( 0.5, 0.75, kick ) )
        // took the envelope's rise of four frames down to one, and the pulse was added to the whole frame, the dark
        // haze included -- a flash of the whole picture in one frame, several a second (the screening's flicker
        // column, 02.12.2026: 74 frames in 43 s).
        // ... and by the envelope itself, not its square: the envelope the shaders get rises and falls by at most
        // 0.23 a frame, so its peak is one frame, and squared that frame stood 0.41 of the pulse above both its
        // neighbours (12 levels of 255: two frames of the 21 s in the recheck) -- as it is, 0.23 of it, whatever
        // the kick's height.
        float kp = clamp( audioKick, 0.0, 1.0 );
        col += thinFilmColor( audioPhase * 2.0 + audioAdvance ) * kp * 0.36
               * smoothstep( 0.03, 0.4, dot( col, vec3( 0.299, 0.587, 0.114 ) ) );
    }
    col = min( col, vec3( 1.0 ) );

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Vignette (softened - the old one crushed the frame corners to black)
    vec2  v_uv = st * ( 1.0 - st.yx );
    float vig = v_uv.x * v_uv.y * 15.0;
    col *= mix( 0.70, 1.0, clamp( pow( vig, 0.25 ), 0.0, 1.0 ) );

    fragColor = vec4( col, 1.0 );
}
