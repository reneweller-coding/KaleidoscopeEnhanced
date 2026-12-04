#version 330 core
/*****************************************************************************\
 *                              CyberRibbonHighway.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to CyberRibbonHighway.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// CyberRibbonHighway.vert — 20 intertwined neon hyper-loop highway ribbons
// spiraling through 3D space with high-speed pulse packets and lane markings.
//   attrA.x = t along ribbon, attrA.y = side (-1/+1), attrA.w = ribbon index
//   attrB   = per-ribbon seeds
// True stereo: eyeOff shifts view; convergence re-centres after proj.

in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioHigh;      ///< High band level, 0..1.

uniform float     speedP;        ///< Speed knob, 0..1.
uniform float     twistP;        ///< Twist knob, 0..1.
uniform float     widthP;        ///< Width knob, 0..1.
uniform float     hueP;          ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;  ///< Mood valence: 0 dark .. 1 bright.

out vec4  vCol;    ///< Colour (from the vertex stage).
out float vSide;   ///< Which side of a strip (from the vertex stage).
out float vLength; ///< Length (from the vertex stage).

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
    float t = attrA.x;    // 0..1 along ribbon
    float side = attrA.y; // -1..+1
    float ri = attrA.w;   // 0..19

    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float tws = ( twistP > 0.0 ) ? twistP : 1.0;
    float wid = ( widthP > 0.0 ) ? widthP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    const float L = 180.0;
    float       cam_z = time * 8.0 * spd + audioAdvance * 18.0;
    float       z_rel = t * L;
    float       z_abs = z_rel + cam_z;

    // Highway 3D spline curvature
    vec2 center_weave = vec2(
        sin( z_abs * 0.018 + 1.2 ) * 12.0 + sin( z_abs * 0.008 ) * 8.0,
        cos( z_abs * 0.015 ) * 8.0 + cos( z_abs * 0.006 + 1.0 ) * 6.0 );

    // Multi-lane orbital angle around highway core
    // (The twist knob winds the stretch before the eye, not the whole distance flown: the presets breathe twistP with
    // the swell, and times z_abs -- thousands of units into a flight -- every change of it turned the whole bundle.
    // The picture moved eight times as much wherever the swell moved and stood nearly still wherever it rested, the
    // change between the two within three frames: the bench with the event piece, 04.12.2026.  The distance flown
    // turns the bundle at the knob's middle, 1.25.)
    float lane_angle = ( ri / 20.0 ) * 6.2831853 + cam_z * ( 0.025 * 1.25 ) + z_rel * ( 0.025 * tws )
                       + sin( z_abs * 0.005 + time * 0.5 ) * 1.5;

    // Ribbon radius from highway center
    float radius = 5.5 + 1.5 * sin( ri * 1.3 + z_abs * 0.02 ) + audioSwell * 2.0;
    // (kick radius pulse removed, V7d)

    vec3 center_pos = vec3( center_weave.x, center_weave.y, z_rel );
    vec3 radial_dir = vec3( cos( lane_angle ), sin( lane_angle ), 0.0 );
    vec3 tangent_dir = vec3( -sin( lane_angle ), cos( lane_angle ), 0.0 );
    // (03.12.2026: the frame follows the slow swell, V7d)

    // Ribbon width & banking
    float ribbon_width = ( 0.45 * wid ) * ( 1.0 + 0.3 * audioSwell );
    vec3  world_p = center_pos + radial_dir * radius + tangent_dir * ( side * ribbon_width );

    // Camera space
    vec3 cam_target = vec3(
        sin( ( cam_z + 25.0 ) * 0.018 + 1.2 ) * 12.0,
        cos( ( cam_z + 25.0 ) * 0.015 ) * 8.0,
        25.0 );
    vec3 cam_pos = vec3(
        sin( cam_z * 0.018 + 1.2 ) * 12.0,
        cos( cam_z * 0.015 ) * 8.0,
        0.0 );

    vec3 rel_p = world_p - cam_pos;
    rel_p.x -= eyeOff;

    gl_Position = projM * vec4( rel_p.x, rel_p.y, -rel_p.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    vSide = side;
    vLength = t;

    // Highway neon pulse packets traveling down the lanes
    // (a soft packet at a third of the pace and less than half the light since 04.12.2026: three packets a second with
    // a front of a thirtieth of a second lit every place of a ribbon to three times its light for a few frames -- 174
    // frames of a blinking tile in 77 s on the bench with the event piece)
    float pulse = fract( z_abs * 0.05 - time * 1.0 * spd - ri * 0.1 ) - 0.5;
    // (a Gaussian round the packet's middle: at the wrap of fract() it is at nothing on both sides)
    float pulse_glow = exp( -pulse * pulse * 24.0 ) * 0.8;

    // Color gradient across ribbons: Cyberpunk teal, neon magenta, electric yellow
    vec3 ribbon_col = imgPalette( ( ri * 0.6 + time ) * 0.159 ) * 1.5;
    ribbon_col = mix( ribbon_col, vec3( 1.0, 0.9, 0.1 ), pulse_glow * 0.5 );

    if ( hue > 0.001 )
        ribbon_col = hueRot( ribbon_col, hue );

    // The ribbons come in over their first twenty-two units before the eye (alpha): there they swept across the frame's
    // corners within a frame or two (46 frames of a blinking tile on the catalogue bench with the event piece,
    // 04.12.2026).
    vCol = vec4( ribbon_col * ( 1.0 + pulse_glow + audioHigh * 0.4 ), smoothstep( 4.0, 22.0, z_rel ) ); // (the highs at
                                                                                                        // 40 %)
}
