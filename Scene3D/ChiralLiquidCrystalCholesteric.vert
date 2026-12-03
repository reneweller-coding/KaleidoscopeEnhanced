#version 330 core
/*****************************************************************************\
 *                              ChiralLiquidCrystalCholesteric.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to ChiralLiquidCrystalCholesteric.frag -- see that file's header for this scene's
 *  description.
 *
 *  @author René Weller
 */
layout( location = 0 ) in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g.
                                      ///< position or u/v and an index).
layout( location = 1 ) in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element
                                      ///< seeds).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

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

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float twistP; ///< Twist knob, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

out vec3  vWorldPos;   ///< World position (from the vertex stage).
out vec2  vTexCoord;   ///< Texture coordinate (from the vertex stage).
out float vHelixPhase; ///< Helix phase (from the vertex stage).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float ptc = ( pitchP > 0.0 ) ? pitchP : 1.0;
    float tws = ( twistP > 0.0 ) ? twistP : 1.0;
    float wdp = ( widthP > 0.0 ) ? widthP : 1.0;

    // GEOM_RIBBON packs the ribbon index into attrA.w; attrB.x is a random
    // hash01 in [0,1), so int(attrB.x) was always 0 and all 20 ribbons
    // collapsed onto ribbon 0 (see Scene3DShader::buildGeometry).
    int   ribbon_idx = int( attrA.w );
    float s = attrA.x;    // [0, 1] along ribbon
    float side = attrA.y; // -1 or +1
    vHelixPhase = float( ribbon_idx ) / 20.0;
    vTexCoord = vec2( s * 6.0, side * 0.5 + 0.5 );

    float t = time * 0.4 + audioAdvance * 0.2;

    // 20 helical cholesteric molecular director ribbons
    float x_base = ( float( ribbon_idx ) - 10.0 ) * 0.35;
    float z = ( s - 0.5 ) * 7.5;

    // Helical molecular twist along Z axis: director n(z) = (cos(qz), sin(qz), 0)
    float qz = z * 4.0 * ptc * tws + t * 2.0;
    float helix_x = cos( qz ) * 0.3;
    float helix_y = sin( qz ) * 0.3;

    vec3 p0 = vec3( x_base + helix_x, helix_y, z );

    // Tangent & Binormal
    vec3 tangent = normalize( vec3( -sin( qz ) * 1.2, cos( qz ) * 1.2, 5.0 ) );
    vec3 binormal = normalize( cross( tangent, vec3( 0.0, 1.0, 0.0 ) ) );
    // (03.12.2026: the frame follows the slow swell, V7d)

    float ribbon_width = ( 0.045 + 0.02 * sin( s * 20.0 + t * 3.0 ) ) * wdp * ( 1.0 + audioSwell * 0.7 );
    vec3  world_pos = p0 + binormal * ( side * ribbon_width );
    vWorldPos = world_pos;

    // Camera: the helices run along z — seen end-on they were just a row of
    // circles.  Orbit AROUND the bundle so the cholesteric twist shows from
    // the side, with a gentle pitch.
    vec3  vp = world_pos;
    float yaw = 1.25 + time * 0.12 + audioAdvance * 0.06;
    float cy = cos( yaw ), sy = sin( yaw );
    vp.xz = mat2( cy, -sy, sy, cy ) * vp.xz;
    float pit = -1.05 + 0.08 * sin( time * 0.17 ); // near-top-down: the helix field is a flat sheet, edge-on it was a
                                                   // row of circles
    float cp = cos( pit ), sp = sin( pit );
    vp.yz = mat2( cp, -sp, sp, cp ) * vp.yz;
    vp.z += 8.5;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
