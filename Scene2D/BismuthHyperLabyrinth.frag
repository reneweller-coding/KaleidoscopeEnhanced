#version 330 core
/*****************************************************************************\
 *                              BismuthHyperLabyrinth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BISMUTH HYPER LABYRINTH: Raymarched infinite 3D/4D hopper crystal maze of elemental bismuth with stepped
 *  90-degree concentric square terraces, thin-film optical interference oxidation iridescence, metallic specular
 *  reflections, holographic audio equalizer pulses, and photo texturing.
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
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float zoomP;  ///< Zoom knob, 0..1.
uniform float stepP;  ///< Step knob, 0.5..2.
uniform float speedP; ///< Speed knob, 0..1.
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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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

/**  Thin-film interference optical spectrum
 *
 * @param thickness  Film thickness (phase). (in)
 *
 * @return
 *   The interference colour (RGB).
 **/
vec3 thinFilmColor( float thickness )
{
    // Iridescent banding from arc positions in the photo (house standard)
    // instead of the full HSV wheel.
    return imgPalette( thickness * 1.5 ) * 1.35;
}

/**  Bismuth hopper crystal distance function Soft-max, used to carve a smooth clearance bubble around the camera out
 * of the distance field: the flight can never clip through geometry -- a would-be collision becomes a soft bulge
 * sliding past the lens.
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

/**  Distance estimator of the bismuth labyrinth (repeated, folded hopper crystals).
 *
 * @param p          The point. (in)
 * @param outUVW     Receives the folded coordinate (for colouring). (out)
 * @param stepScale  Scale of the repetition. (in)
 *
 * @return
 *   The distance to the nearest surface.
 **/
float mapBismuth( vec3 p, out vec3 outUVW, float stepScale )
{
    vec3  z = p;
    float scale = 1.0;

    // Repetition & domain folding
    z = mod( z + 2.0, 4.0 ) - 2.0;

    for ( int i = 0; i < 4; ++i )
    {
        z = abs( z );
        if ( z.x < z.y )
            z.xy = z.yx;
        if ( z.x < z.z )
            z.xz = z.zx;
        if ( z.y < z.z )
            z.yz = z.zy;

        // Concentric 90-degree stepped terraces
        z.x -= 0.65 * stepScale;
        z.y -= 0.45 * stepScale;

        float s = 1.6 + 0.2 * sin( audioAdvance * 0.1 );
        z *= s;
        scale *= s;
    }

    outUVW = z / scale;
    // Box frame distance
    vec3  d = abs( z ) - vec3( 0.6, 0.6, 0.6 );
    float box = min( max( d.x, max( d.y, d.z ) ), 0.0 ) + length( max( d, 0.0 ) );
    return box / scale;
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p          The surface point. (in)
 * @param stepScale  Scale of the march step the field uses. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float stepScale )
{
    vec2 e = vec2( 0.002, 0.0 );
    vec3 dummy;
    return normalize( vec3(
        mapBismuth( p + e.xyy, dummy, stepScale ) - mapBismuth( p - e.xyy, dummy, stepScale ),
        mapBismuth( p + e.yxy, dummy, stepScale ) - mapBismuth( p - e.yxy, dummy, stepScale ),
        mapBismuth( p + e.yyx, dummy, stepScale ) - mapBismuth( p - e.yyx, dummy, stepScale ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float zm = ( zoomP > 0.0 ) ? zoomP : 1.0;
    float stp = ( stepP > 0.0 ) ? stepP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Smooth forward camera flight through crystal corridors.  The old path
    // oscillated AROUND the origin (+-1.5/1.2), but a numeric probe of
    // mapBismuth() along that path found it inside solid rock ~82% of the
    // time -- the open channel through this IFS actually sits off-centre,
    // around (1.7, 1.7).  Re-centring the wander there (and slowing it down)
    // keeps the camera clear for the shader's whole stepP/audioBass range,
    // bar the rare graze at stepP's extreme high end.
    float t = time * 0.18 * spd + audioAdvance * 0.09;
    vec3  ro = vec3( 1.7 + cos( t * 0.4 ) * 0.3, 1.7 + sin( t * 0.3 ) * 0.24, t * 2.0 );
    vec3  ta = ro + vec3( sin( t * 0.4 + 0.3 ), cos( t * 0.3 + 0.2 ), 2.0 );
    vec3  ww = normalize( ta - ro );
    vec3  uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  vv = cross( uu, ww );
    vec3  rd = normalize( uv.x * uu + uv.y * vv + 1.2 * zm * ww );

    // (The old discrete "walk free" loop jumped the camera 0.35 units at a
    // time whenever the terraces closed over it -- replaced by the smax
    // clearance bubble in the march below, continuous by construction.)
    float total_dist = 0.0;
    float min_dist = 1000.0;
    vec3  hit_uvw = vec3( 0.0 );
    // The 0.15*audioBass breathing moved the WALLS of the labyrinth;
    // a numeric probe showed the open channel closing over the camera on
    // bass swells (the recording's flat-grey frame is the inside of a
    // terrace).  The music now drives light and colour, never the walls.
    float stepScale = stp;

    for ( int i = 0; i < 80; ++i )
    {
        vec3  p = ro + rd * total_dist;
        vec3  uvw;
        float d = mapBismuth( p, uvw, stepScale );
        d = smax( d, 0.50 - length( p - ro ), 0.18 ); // camera clearance bubble
        min_dist = min( min_dist, d );
        hit_uvw = uvw; // (the last step's when the march runs out: it kept the start's 0 until 04.12.2026, a colour of
                       // its own for every ray that grazed a terrace, other from frame to frame)
        if ( d < 0.003 || total_dist > 20.0 )
            break;
        total_dist += d * 0.75;
    }

    vec3 col = vec3( 0.0 );

    if ( total_dist < 20.0 )
    {
        vec3 p = ro + rd * total_dist;
        vec3 n = calcNormal( p, stepScale );
        vec3 light_dir = normalize( vec3( 0.6, 0.8, -0.5 ) );

        // Metallic specular & Fresnel
        float diff = max( dot( n, light_dir ), 0.0 );
        vec3  ref = reflect( rd, n );
        float spec = pow( max( dot( ref, light_dir ), 0.0 ), 32.0 );
        float fresnel = pow( 1.0 - max( dot( -rd, n ), 0.0 ), 3.0 );

        // Thin-film interference oxidation layers
        float film_thickness = dot( hit_uvw, vec3( 1.2, 2.5, 3.8 ) ) + audioPhase * 0.2;
        vec3  film_col = thinFilmColor( film_thickness );

        // Terrace photo projection
        vec2 terrace_uv = hit_uvw.xy * 0.5 + 0.5;
        vec3 photo_col = img( 1.0 - abs( fract( 0.5 * ( terrace_uv ) ) * 2.0 - 1.0 ) );

        // Stepped laser resonance pulses on kick
        float terrace_ring = sin( length( hit_uvw ) * 20.0 - time * 6.0 );
        // 1.1: at 2.5 every kick lifted the whole frame's cyan to two and a half times its level (the screening's
        // flicker column, 02.12.2026)
        // (since 04.12.2026 the rings glow, and the kick lifts them by 40 %: as a light that existed only on the kick
        // it still lifted the whole frame by a fifth within two frames -- 4 to 6 flickering frames in 22 s on the
        // bench with the event piece)
        float laser_glow = exp( -abs( terrace_ring ) * 4.0 ) * ( 0.3 + 0.12 * audioKick );

        // Combine metallic bismuth shading
        vec3 metal_albedo = mix( vec3( 0.85, 0.88, 0.92 ), film_col, 0.75 ) * photo_col;
        col = metal_albedo * ( diff * 0.6 + 0.3 ) + vec3( 1.0 ) * spec * 0.8 + film_col * fresnel * 1.2;
        col += vec3( 0.2, 0.8, 1.0 ) * laser_glow * ( 0.3 + 0.6 * diff ); // on the lit faces: flat over the dark
                                                                          // ones it tripled the frame's light

        // Ambient occlusion from the field along the normal (since 04.12.2026; from the march's step count before: a
        // whole number that differs from one frame to the next where a ray grazes a terrace, and the terraces' edges
        // blinked by it -- 28 frames of a blinking tile in 22 s on the bench with the event piece; 0.6 for about the
        // frame's level under the count, not measured)
        float ao_s = 0.0;
        for ( int k = 1; k <= 4; ++k )
        {
            vec3  du;
            float h = 0.05 * float( k );
            ao_s += ( h - mapBismuth( p + n * h, du, stepScale ) ) * pow( 0.6, float( k - 1 ) );
        }
        col *= 0.6 * clamp( 1.0 - 2.5 * ao_s, 0.15, 1.0 );

        // Volumetric crystal depth fog.  At 0.12 the corridor (total_dist
        // 10..20) sat in 70-90% fog -- THE reason the probe was near-black.
        col = mix( col, vec3( 0.02, 0.01, 0.05 ), 1.0 - exp( -total_dist * 0.045 ) );
        // Dark where the march stops on the camera's clearance bubble (within about 0.55 .. 1 of the eye; since
        // 04.12.2026): the normal and the film there are the rock's inside, other from frame to frame, and the
        // headlight made the bulges sliding past the lens the frame's brightest things -- the corner tiles blinked
        // most (41 and 13 frames of a blinking tile in its two showings, 43 s, on the bench with the event piece; not
        // measured after this change)
        col = mix( vec3( 0.02, 0.01, 0.05 ), col, smoothstep( 0.55, 1.0, total_dist ) );
    }
    else
    {
        // Glow at distance
        col = vec3( 0.02, 0.01, 0.05 ) + vec3( 0.1, 0.3, 0.6 ) * exp( -min_dist * 8.0 );
    }

    col = hueRot( col, 0.25 * sin( hue ) );    // bounded: full rotation broke the bismuth identity
    col = pow( max( col, 0.0 ), vec3( 0.9 ) ); // Vibrance boost

    // Headlight: the corridors carried no near light at all and probed
    // near-black front to back.
    // (written once since 04.12.2026, squared: it stood here twice, and the modulation moves the constants of each copy
    // on its own)
    float head = 1.0 + 1.5 * exp( -total_dist * 0.30 );
    col *= head * head;
    fragColor = vec4( col, 1.0 );
}
