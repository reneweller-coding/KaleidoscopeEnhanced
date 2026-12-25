#version 330 core
/*****************************************************************************\
 *                              GyroidTriplyPeriodicLabyrinth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GYROID TRIPLY PERIODIC LABYRINTH: Raymarched infinite non-Euclidean minimal surface (TPMS) dividing 3D space
 *  into two interpenetrating congruent labyrinths.
 *
 *  Seamless camera flight through twisting titanium and crystal passages with caustic reflections, photo mapping,
 *  and audio-reactive wall breathing.
 *
 *    audioAdvance -> navigates camera through the infinite gyroid tunnels
 *    audioBass    -> modulates gyroid isosurface threshold & wall opening
 *    audioKick    -> flashes chromatic neon caustics along the corridor silhouettes,
 *                    and widens the flight cone
 *    audioSwell   -> brightness of the proximity glow gathered along the ray, i.e.
 *                    how far the corridors light up ahead of the camera
 *    audioLevel   -> headlamp reach, and the level of the deep-labyrinth backdrop
 *
 *  Per-activation variety:
 *    scaleP  float gyroid spatial lattice frequency   (0.5..2.2)
 *    wallP   float gyroid corridor wall thickness     (0.5..2.0)
 *    speedP  float camera traversal velocity          (0.5..2.0)
 *    hueP    float structural chromatic hue offset   (0..6.28)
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

uniform float scaleP; ///< Scale knob.
uniform float wallP;  ///< Wall knob: gyroid corridor wall thickness, 0.5..2.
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2D( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}

/**  Triply Periodic Minimal Surface (Gyroid) Distance Function.
 *
 * @param p          The point. (in)
 * @param scale      Scale of the gyroid. (in)
 * @param thickness  Thickness of the sheet. (in)
 *
 * @return
 *   The distance bound.
 *
 * NOTE the divisor: dividing only by `scale` treats |grad g| as 1, but the gyroid field's gradient runs to about 1.7 in
 * the corridors and past 3 near the saddles.  With the old bound the marcher stepped roughly twice the true clearance,
 * tunnelled straight through the thin walls, ran out of range and took the miss branch -- which painted
 * vec3(0.02,0.03,0.06), i.e. nothing. That is where this scene's dead, flat, quarter-full frame came from.
 **/
float gyroidSDF( vec3 p, float scale, float thickness )
{
    vec3  q = p * scale;
    float g = dot( sin( q ), cos( q.zxy ) );
    return ( abs( g ) - thickness ) / ( scale * 1.75 );
}

/**  Analytic gradient of the gyroid field in q space (used to keep the flight path in the middle of a corridor -- far
 * cheaper than a full calcNormal).
 *
 * @param q  The point in gyroid space. (in)
 *
 * @return
 *   The gradient.
 **/
vec3 gyroidGrad( vec3 q )
{
    return vec3( cos( q.x ) * cos( q.z ) - sin( q.y ) * sin( q.x ),
                 cos( q.y ) * cos( q.x ) - sin( q.z ) * sin( q.y ),
                 cos( q.z ) * cos( q.y ) - sin( q.x ) * sin( q.z ) );
}

/**  Surface normal of the distance field by central differences.
 *
 * @param p          The surface point. (in)
 * @param scale      Scale of the gyroid. (in)
 * @param thickness  Thickness of the sheet. (in)
 *
 * @return
 *   The unit normal.
 **/
vec3 calcNormal( vec3 p, float scale, float thickness )
{
    float eps = 0.005;
    vec2  h = vec2( eps, 0.0 );
    return normalize( vec3(
        gyroidSDF( p + h.xyy, scale, thickness ) - gyroidSDF( p - h.xyy, scale, thickness ),
        gyroidSDF( p + h.yxy, scale, thickness ) - gyroidSDF( p - h.yxy, scale, thickness ),
        gyroidSDF( p + h.yyx, scale, thickness ) - gyroidSDF( p - h.yyx, scale, thickness ) ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float scl = ( scaleP > 0.0 ) ? scaleP : 1.0;
    float wll = ( wallP > 0.0 ) ? wallP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
    vec2 st = gl_FragCoord.xy / resolution;

    float t = time * 0.3 * spd + audioAdvance * 0.15;

    // Dynamic wall thickness
    float thickness = ( 0.15 + 0.05 * sin( t * 1.5 ) + 0.05 * audioSwell ) * wll;
    float scale = 0.85 * scl; // bigger cells = walkable corridors, not wall soup

    // The flight keeps to one of the gyroid's straight channels.  On the line x = 0, y = pi / 2 (in the gyroid's own
    // units) the field is 1 for every z -- sin x cos z + sin y cos x + sin z cos y = 0 + 1 + 0 --: a channel that
    // runs straight through the labyrinth while its walls wind round it.  At its narrowest its radius is
    // sqrt( 3 - 2 thickness ) - 1; the eye sways within a quarter of that, and the clearance bubble of the march
    // below takes six tenths of it at most, so no wall is ever cut.  (Until 03.12.2026 the path wound through the
    // labyrinth regardless of its walls -- sin and cos of the clock, 1.15 wide -- and went through one every few
    // seconds: the wall filled the frame, the bubble opened a hole in it, the view behind stood there.  Four jumps
    // of up to eight times the neighbourhood on the bench with the event piece, the frame's light down to 60 % and
    // back within five frames.)
    float clear = ( sqrt( max( 3.0 - 0.5 * wll, 1.0 ) ) - 1.0 ) / scale; // (the thickest the walls get: 0.25 wll)
    // The eye's place in the labyrinth's own units does not depend on the scale: the presets breathe scaleP with
    // the swell, and with the flight in world units (z = 2.5 t) gyroidSDF() multiplied a place hundreds of units
    // along by every change of it -- the whole view another one within a frame wherever the swell moved, the bench
    // with the event piece 03.12.2026 (a third of its frames, minutes into the scene).  Now the scale only changes
    // how large the corridor looks around the eye.
    vec3 ro = vec3( 0.25 * clear * sin( t * 0.5 ), 1.5707963 / scale + 0.25 * clear * cos( t * 0.35 ),
                    t * 2.125 / scale );

    // (The earlier Newton push jumped to the other side of the slab when it
    // passed through a wall -- the reported camera jump.  Replaced by the
    // clearance bubble in the march below: continuous by construction.)

    vec3 look_target = ro + vec3( sin( t * 0.6 ) * 0.4, cos( t * 0.4 ) * 0.4, 1.0 );

    vec3 ww = normalize( look_target - ro );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    // Wider cone: at the old 1.2 focal length the corridor mouth occupied a
    // small disc in the middle of the picture with dark nothing around it.
    vec3 rd = normalize( uv.x * uu + uv.y * vv + 0.85 * ww );

    // Raymarching.  The step factor matches the corrected distance bound
    // above; a proximity glow is integrated ALONG the ray as it goes, so the
    // directions that never meet a wall still carry the labyrinth's own
    // structure instead of coming back as dead background.
    float d_o = 0.12;
    float hit_dist = -1.0;
    float glow = 0.0;
    vec3  p = vec3( 0.0 ); // guarded by hit_dist, but the compiler cannot see that
    for ( int i = 0; i < 90; ++i )
    {
        p = ro + rd * d_o;
        float d_s = gyroidSDF( p, scale, thickness );
        d_s = max( d_s, min( 0.45, 0.6 * clear ) - d_o ); // the clearance bubble round the eye
        if ( d_s < 0.003 )
        {
            hit_dist = d_o;
            break;
        }
        if ( d_o > 16.0 )
            break;
        float stp = max( d_s * 0.35, 0.006 );
        glow += exp( -max( d_s, 0.0 ) * 7.0 ) * stp * exp( -d_o * 0.10 );
        d_o += stp;
    }
    glow = min( glow * 1.15, 1.0 );

    // The deep labyrinth behind everything: never black, always the scene's
    // own palette, always bounded.
    vec3 deep = mix( vec3( 0.035, 0.050, 0.090 ), imgPalette( 0.62 ) * 0.32, 0.55 );
    vec3 col = deep * ( 0.85 + 0.30 * audioLevel );

    if ( hit_dist > 0.0 )
    {
        vec3 n = calcNormal( p, scale, thickness );
        // Headlamp: the light travels WITH the camera, so corridor walls fall
        // off naturally into the dark ahead - that reads as a labyrinth.
        vec3  light_dir = normalize( ro - p );
        float atten = exp( -hit_dist * 0.22 ) * ( 1.4 + 0.6 * audioLevel );
        float diff = max( dot( n, light_dir ), 0.0 ) * atten + 0.10;
        float spec = pow( max( dot( reflect( -light_dir, n ), -rd ), 0.0 ), 24.0 ) * atten;

        // UV projection for photo texture onto gyroid surface
        vec2 photo_uv = 1.0
                        - abs(
                            fract( 0.5
                                   * ( vec2( atan( n.z, n.x ) * 0.31830989, p.z * 0.15 + dot( p.xy, n.yx ) * 0.1 ) ) )
                                * 2.0
                            - 1.0 );
        vec3 photo = img( photo_uv );

        // Iridescent structural color
        vec3 irid_col = imgPalette( ( dot( p, vec3( 0.3 ) ) + audioPhase ) * 0.159 );

        col = mix( photo * 0.8, irid_col, 0.45 );
        col = col * ( 0.3 + 0.7 * diff ) + spec * vec3( 1.0, 0.95, 0.85 );

        // Neon edge caustic glow on kick.  This used to test |g| against
        // thickness * 1.45 -- but a hit happens exactly WHERE |g| equals
        // thickness, so the smoothstep was pinned at zero and the caustics
        // never once appeared.  The real edge of a corridor is its silhouette:
        // the rim where the wall turns away from the ray.
        float edge = pow( 1.0 - abs( dot( n, -rd ) ), 3.0 );
        col += min( edge * imgPalette( 0.45 ) * ( 0.55 + audioKick * 0.9 ), vec3( 0.85 ) );

        // Volumetric distance fog, fading into the same deep labyrinth the
        // miss branch paints, so wall and no-wall meet without a seam.
        col = mix( col, deep, 1.0 - exp( -hit_dist * 0.11 ) );
    }

    // Proximity glow gathered along the ray: corridor mouths and the gaps
    // between walls light up softly, so no part of the picture is empty even
    // when the ray never lands on anything.
    col += imgPalette( 0.28 ) * glow * 0.85 * ( 0.75 + 0.45 * audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    // Catalogue review: soft-knee exposure — hot audio compresses
    // instead of clipping the whole frame to white.
    vec3 cat_tone = ( col ) * 0.72;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
