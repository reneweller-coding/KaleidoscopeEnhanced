#version 330 core
/*****************************************************************************\
 *                              AnglerfishAbyss.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ANGLERFISH ABYSS: the Anglerfish model hangs in black water, sized from its bounding sphere and turning slowly
 *  on time; the sky shell is the abyss.
 *
 *  No audio in the geometry (rule V7d): the lamp does the reacting in the fragment stage.
 *
 *  @author René Weller
 */
in vec4 attrA; ///< Vertex attribute A (meaning per geometry kind, see the stage's header; e.g. position or u/v and an
               ///< index).
in vec4 attrB; ///< Vertex attribute B (meaning per geometry kind; e.g. normal or per-element seeds).

uniform mat4  projM;           ///< Projection matrix.
uniform float eyeOff;          ///< Stereo eye offset (0 in mono).
uniform float time;            ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform int   meshVertexCount; ///< Vertices of the scene's mesh.
uniform vec3  meshExtent;      ///< Half size of the scene's mesh bounding box.
uniform vec3  meshCenter;      ///< Centre of the scene's mesh bounding box.

uniform float sizeP; ///< Size knob, 0..1.

out vec2      vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3      vNormal; ///< Surface normal (from the vertex stage).
out vec3      vPos;    ///< Position (from the vertex stage).
out float     vBg;     ///< Background flag (from the vertex stage).
flat out vec3 vLamp;   ///< Where the fish's own lamp hangs (world units).

/// The bulb of the lure in the model's own frame (Tools/workshop/wild.py, LURE).
const vec3 Lure = vec3( 0.0, 0.19388, -0.45450 );

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool is_bg = gl_VertexID >= meshVertexCount;

    // A slow drift and turn, as a fish hanging in still water.  The lamp hangs on the fish and goes with it.
    float rad = max( length( meshExtent ), 1e-4 );
    float size = 20.0 * ( sizeP > 0.05 ? sizeP : 1.0 ) / rad;
    float ry = time * 0.12, rx = 0.15 * sin( time * 0.09 );
    mat3  RY = mat3( cos( ry ), 0.0, -sin( ry ), 0.0, 1.0, 0.0, sin( ry ), 0.0, cos( ry ) );
    mat3  RX = mat3( 1.0, 0.0, 0.0, 0.0, cos( rx ), sin( rx ), 0.0, -sin( rx ), cos( rx ) );
    vec3  drift = vec3( 0.0, 1.5 * sin( time * 0.11 ), 40.0 );
    vLamp = RY * RX * ( ( Lure - meshCenter ) * size ) + drift;

    if ( is_bg )
    {
        vec3 w = attrA.xyz;
        vNormal = normalize( attrB.xyz );
        vPos = w;
        vUV = vec2( 0.0 );
        vBg = 1.0;
        vec3 vp = vec3( w.x - eyeOff, w.y, w.z );
        gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
        gl_Position.z = gl_Position.w * 0.999999;
        return;
    }

    vec3 p = attrA.xyz - meshCenter;
    vec3 n = attrB.xyz;
    p = RY * RX * ( p * size ) + drift;
    n = RY * RX * n;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = normalize( n );
    vPos = p;
    vBg = 0.0;
    vec3 vp = vec3( p.x - eyeOff, p.y, p.z );
    gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    gl_Position.x += eyeOff * 0.045 * gl_Position.w;
}
