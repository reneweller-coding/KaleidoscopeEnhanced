#version 330 core
/*****************************************************************************\
 *                              CrystalMonoliths.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to CrystalMonoliths.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// CrystalMonoliths.vert — 3,000 obsidian and prismatic glass monoliths orbiting
// in 3D spiral formations, projecting photo textures with chromatic dispersion.
//   attrA.xy = corner u/v (0..1), attrA.w = quad index
//   attrB    = per-quad seeds
// True stereo: eyeOff shifts view; convergence re-centres after proj.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;     ///< Bass band level, 0..1.
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;     ///< High band level, 0..1.

uniform float     orbitP;         ///< Orbit knob, 0.5..1.8.
uniform float     scatterP;       ///< Scatter knob, 0.4..1.8.
uniform float     glowP;          ///< Glow / afterglow knob, 0..1.
uniform float     hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D tex0;           ///< The current photo.
uniform sampler2D tex1;           ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation;  ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float     audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float     audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

out vec4 vCol;      ///< Colour (from the vertex stage).
out vec2 vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3 vNormal;   ///< Surface normal (from the vertex stage).
out vec3 vWorldPos; ///< World position (from the vertex stage).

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float qi = attrA.w;
    vec2  corner = attrA.xy - 0.5; // -0.5..0.5
    vec4  seeds = attrB;

    float orb = ( orbitP > 0.0 ) ? orbitP : 1.0;
    float sct = ( scatterP > 0.0 ) ? scatterP : 1.0;
    float glw = ( glowP > 0.0 ) ? glowP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    // Orbiting concentric rings of monoliths
    float ring_idx = floor( qi / 300.0 ); // 10 rings of 300 monoliths
    float slot_idx = mod( qi, 300.0 );

    float ring_radius = ( 3.5 + ring_idx * 2.2 ) * orb + audioSwell * 2.0;
    float ring_speed = ( 1.2 / ( 1.0 + ring_idx * 0.4 ) ) * ( ( mod( ring_idx, 2.0 ) > 0.5 ) ? 1.0 : -1.0 );

    float orbit_angle = ( slot_idx / 300.0 ) * 6.2831853 + time * ring_speed * 0.4 + audioAdvance * 0.1;

    // Monolith center position
    vec3 monolith_center = vec3(
        cos( orbit_angle ) * ring_radius,
        sin( orbit_angle * 2.0 + ring_idx ) * 1.5 + ( seeds.y - 0.5 ) * 3.0 * sct,
        sin( orbit_angle ) * ring_radius );

    // Dynamic kick expansion & tumble
    monolith_center += normalize( monolith_center ) * audioBassSlow * 2.0;

    // Monolith orientation: tall vertical slabs facing slightly inward & tumbling
    float yaw = orbit_angle + 1.5708 + seeds.z * 0.8;
    float pitch = sin( time * 2.0 + seeds.x * 6.28 ) * 0.3 * ( 1.0 + 0.5 * audioSwell );
    float roll = cos( time * 1.5 + seeds.y * 6.28 ) * 0.2;

    mat3 rot_y = mat3( cos( yaw ), 0.0, sin( yaw ), 0.0, 1.0, 0.0, -sin( yaw ), 0.0, cos( yaw ) );
    mat3 rot_x = mat3( 1.0, 0.0, 0.0, 0.0, cos( pitch ), -sin( pitch ), 0.0, sin( pitch ), cos( pitch ) );
    mat3 rot_z = mat3( cos( roll ), -sin( roll ), 0.0, sin( roll ), cos( roll ), 0.0, 0.0, 0.0, 1.0 );
    mat3 rot_mat = rot_y * rot_x * rot_z;

    // Monolith dimensions: tall rectangular prism card
    vec3 card_size = vec3( 0.65, 2.2, 0.08 );
    vec3 local_pos = rot_mat * ( vec3( corner.x, corner.y, 0.0 ) * card_size );

    vec3 world_p = monolith_center + local_pos;

    // Camera
    float cam_dist = 24.0 - audioSwell * 4.0;
    float cam_angle = time * 0.15 + audioAdvance * 0.05;
    vec3  cam_pos = vec3( sin( cam_angle ) * cam_dist, 10.0 + 4.0 * sin( time * 0.18 ), cos( cam_angle ) * cam_dist );
    vec3  look_target = vec3( 0.0, 0.0, 0.0 );

    vec3 ww = normalize( look_target - cam_pos );
    vec3 uu = normalize( cross( ww, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 vv = cross( uu, ww );

    vec3 rel_p = world_p - cam_pos;
    vec3 view_p = vec3( dot( rel_p, uu ), dot( rel_p, vv ), dot( rel_p, ww ) );

    view_p.x -= eyeOff;
    gl_Position = projM * vec4( view_p.x, view_p.y, -view_p.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    vUV = attrA.xy;
    vNormal = rot_mat * vec3( 0.0, 0.0, 1.0 );
    vWorldPos = world_p;

    // Prismatic color gradient
    vec3 col = imgPalette( 0.35 * ring_idx / 10.0 ) * 1.4;
    col = mix( col, vec3( 1.0, 0.9, 0.3 ), seeds.w );

    if ( hue > 0.001 )
        col = hueRot( col, hue );

    vCol = vec4( col, 1.0 );
}
