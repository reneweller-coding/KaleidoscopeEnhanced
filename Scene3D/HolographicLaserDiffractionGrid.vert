#version 330 core
/*****************************************************************************\
 *                              HolographicLaserDiffractionGrid.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to HolographicLaserDiffractionGrid.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */
// HolographicLaserDiffractionGrid.vert — 3,000 spatial light modulator (SLM)
// holographic cards reconstructing 3D Fourier optical diffraction patterns.
//   attrA.xy = corner u/v (0..1), attrA.w = quad index
//   attrB    = per-quad seeds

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
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float gratingP;       ///< Grating knob, 0.5..2.
uniform float depthP;         ///< Depth knob, 0..1.
uniform float speedP;         ///< Speed knob, 0..1.
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float     audioValence;  ///< Mood valence: 0 dark .. 1 bright.
out vec4          vCol;          ///< Colour (from the vertex stage).
out vec2          vUV;           ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3          vNormal;       ///< Surface normal (from the vertex stage).
out vec3          vWorldPos;     ///< World position (from the vertex stage).
out float         vMotion;       ///< How far the card moves in a frame of 1/30 s, in card widths.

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
    float qi = attrA.w;
    vec2  corner = attrA.xy - 0.5; // -0.5..0.5
    vec4  seeds = attrB;

    float grt = ( gratingP > 0.0 ) ? gratingP : 1.0;
    float dpt = ( depthP > 0.0 ) ? depthP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float t = time * 0.4 * spd + audioAdvance * 0.15;

    // 3D cylindrical holographic array
    float ring_idx = floor( qi / 300.0 ); // 10 rings
    float slot_idx = mod( qi, 300.0 );

    // (0.1 radians a second since 04.12.2026, 0.2 until then: a ring's 300 cards overlap, their edges are a comb with
    // a period of 2 pi / 300, and at 0.2 it ran a third of that period a frame of 1/30 s -- shimmer 1.02-1.04 on
    // the catalogue bench with the event piece, the whole lower half of the picture)
    float angle = ( slot_idx / 300.0 ) * 6.2831853 + time * 0.1 * ( ( mod( ring_idx, 2.0 ) > 0.5 ) ? 1.0 : -1.0 );
    float radius = ( 4.0 + ring_idx * 1.5 ) * grt + audioSwell * 1.8;
    float y = ( ring_idx - 5.0 ) * 1.6 * dpt + sin( angle * 4.0 + t ) * 0.6;

    vec3 center_pos = vec3( cos( angle ) * radius, y, sin( angle ) * radius );

    // Kick laser burst expansion
    center_pos += normalize( center_pos ) * audioSwell * 0.9;

    // Card orientation: tangent to ring
    float yaw = angle + 1.5708;
    mat3  rot_y = mat3( cos( yaw ), 0.0, sin( yaw ), 0.0, 1.0, 0.0, -sin( yaw ), 0.0, cos( yaw ) );

    // Camera space
    vec3 cam_pos = vec3( 0.0, 3.0, -18.0 );

    // (shrunk and faded toward the lens since 04.12.2026: the outer rings run through the camera's place -- radius
    // 17.5 against the lens 18 off the axis, farther with gratingP -- and a card a unit from the lens filled a corner,
    // swept across it in four frames and went; 5-6 frames of a blinking tile on the catalogue bench with the event
    // piece.  Rule: near things fade, nothing reaches the eye.)
    float near_k = smoothstep( 1.5, 4.0, length( center_pos - cam_pos ) );
    vec3  card_size = vec3( 0.65, 0.65, 0.0 ) * near_k;
    vec3  local_pos = rot_y * vec3( corner.x * card_size.x, corner.y * card_size.y, 0.0 );
    vec3  world_p = center_pos + local_pos;

    vec3 rel_p = world_p - cam_pos;
    rel_p.x -= eyeOff;

    gl_Position = projM * vec4( rel_p.x, rel_p.y, -rel_p.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;

    vUV = attrA.xy;
    // The card's speed: along its ring (0.1 radians a second) and up and down with the wave.  It slides in its own
    // plane, so its photo and grating slide by the same distance (since 04.12.2026: the near rings moved a card a tenth
    // of its width a frame -- their photo detail and the grating's dots were a new pattern in every frame, the whole
    // lower half of the picture at shimmer 1.02-1.04 on the catalogue bench).
    float v_ring = 0.1 * length( center_pos.xz );
    float v_wave = 0.6 * abs( cos( angle * 4.0 + t ) ) * ( 0.4 + 0.4 * spd );
    vMotion = sqrt( v_ring * v_ring + v_wave * v_wave ) / 30.0 / max( card_size.x, 0.05 );
    vNormal = rot_y * vec3( 0.0, 0.0, 1.0 );
    vWorldPos = world_p;

    // Holographic laser diffraction palette (laser red, neon emerald, optical violet)
    vec3 col = imgPalette( ( angle * 2.0 + ring_idx * 0.5 + audioPhase ) * 0.159 );

    if ( audioChromaHue != 0.0 )
        if ( hue > 0.001 )
            col = hueRot( col, hue );

    // (on the slowed highs since 04.12.2026: 0.5 * audioHigh lit every card by up to 59 % with the hats -- a fast value
    // on the whole frame)
    vCol = vec4( col * ( 0.85 + 0.5 * audioHighSlow ), near_k );
}
