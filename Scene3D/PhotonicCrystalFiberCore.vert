#version 330 core
/*****************************************************************************\
 *                              PhotonicCrystalFiberCore.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage companion to PhotonicCrystalFiberCore.frag -- see that file's header for this scene's description.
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
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float pcfP;   ///< Pcf knob, 0.5..2.
uniform float coreP;  ///< Fold core class knob of the 3D chain, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

out vec3  vWorldPos; ///< World position (from the vertex stage).
out vec3  vNormal;   ///< Surface normal (from the vertex stage).
out vec2  vTexCoord; ///< Texture coordinate (from the vertex stage).
out float vCoreDist; ///< Core dist (from the vertex stage).
out float vKind;     ///< 0 = capillary, 1 = the glass slab behind the lattice

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    float pcf = ( pcfP > 0.0 ) ? pcfP : 1.0;
    float cor = ( coreP > 0.0 ) ? coreP : 1.0;
    float spd = ( speedP > 0.0 ) ? speedP : 1.0;

    // The engine draws NON-instanced (glDrawArrays), so gl_InstanceID is
    // always 0 -- every unit would collapse onto one spot.  Scene3DShader
    // packs the per-unit index into attrA.w instead (see buildGeometry).
    int  cube_index = int( attrA.w );
    vec3 cube_corner = attrA.xyz;
    vNormal = attrB.xyz;
    vTexCoord = attrA.xy * 0.5 + 0.5;

    float t = time * 0.4 * spd + audioAdvance * 0.2;

    // Cube 0 is spent on the bulk glass BEHIND the lattice.  A photonic
    // crystal fibre is a solid rod with holes in it, but the scene only ever
    // drew the holes -- so the glass between them was black, and a lattice of
    // 5 px specks over a black field is what the "too dark, not filling"
    // measurement was actually looking at.  Big enough to still cover the
    // frame's corners when the slow roll turns it.
    if ( cube_index == 0 )
    {
        vKind = 1.0;
        vCoreDist = 0.0;
        vec3 slab = cube_corner * vec3( 30.0, 30.0, 0.2 ) + vec3( 0.0, 0.0, 6.0 );
        vWorldPos = slab;
        vec3  vps = slab;
        float fro0 = time * 0.06;
        vps.xy = mat2( cos( fro0 ), -sin( fro0 ), sin( fro0 ), cos( fro0 ) ) * vps.xy;
        vps.z += 7.0;
        vps.x -= eyeOff;
        gl_Position = projM * vec4( vps.x, vps.y, -vps.z, 1.0 );
        gl_Position.x += eyeOff * 0.045 * gl_Position.w;
        return;
    }
    vKind = 0.0;

    // 70x70 hexagonal honeycomb lattice array.  The pitch was 0.08, which put
    // the whole cladding inside a 5.6-unit disc seven units from the camera --
    // under half the frame's width.  pcf still sets the lattice density, but
    // at 30% leverage: at full leverage its 0.5..2.0 preset range swung the
    // lattice between a fifth of the frame and four times its width.
    int   li = cube_index - 1;
    int   row = li / 70;
    int   col = li % 70;
    float sp = 0.185 * ( 0.7 + 0.3 * pcf );
    float x = ( float( col ) - 34.5 + mod( float( row ), 2.0 ) * 0.5 ) * sp;
    float y = ( float( row ) - 34.5 ) * sp * 0.866;

    // Hollow core radius (central air hole), in step with the new pitch
    float r = length( vec2( x, y ) );
    vCoreDist = r;
    float is_hollow = smoothstep( 0.70 * cor, 1.05 * cor, r );

    // Z-axis longitudinal wave
    float z = ( float( li % 20 ) / 20.0 - 0.5 ) * 4.0;
    float pulse = sin( z * 8.0 - t * 6.0 ) * ( 0.10 + 0.09 * audioBassSlow );

    // Capillary walls as a fixed FRACTION of the pitch, so the cladding keeps
    // its density whatever the lattice is scaled to.
    float cube_scale = sp * 0.60 * is_hollow * ( 1.0 + audioBassSlow * 0.5 );
    vec3  world_pos = vec3( x, y + pulse, z ) + cube_corner * cube_scale;
    vWorldPos = world_pos;

    // Camera transform: projM expects NEGATIVE view-space z (clip-w = -z_view),
    // so push the scene away along +z and negate.  eyeOff is the stereo shift.
    // Gentle roll around the fiber axis (flight is carried by the light
    // pulses racing down the core, see the frag)
    vec3  vp = world_pos;
    float fro = time * 0.06;
    vp.xy = mat2( cos( fro ), -sin( fro ), sin( fro ), cos( fro ) ) * vp.xy;
    vp.z += 7.0;
    vp.x -= eyeOff;
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
