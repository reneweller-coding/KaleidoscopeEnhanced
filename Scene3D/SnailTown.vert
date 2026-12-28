#version 330 core
/*****************************************************************************\
 *                              SnailTown.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of SnailTown.frag: the snail creeping along its beam, the camera going with it (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;            ///< Projection matrix.
uniform float eyeOff;           ///< Stereo eye offset (0 in mono).
uniform float sceneTime;        ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;  ///< Vertices of the first model.
uniform int   meshInstances;    ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount; ///< First vertex of the sky shell (the second model's run ends here).

uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2       vUV;     ///< Material texture coordinate.
out vec3       vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3       vPos;    ///< Position relative to the camera, along the world's axes.
out vec3       vLocal;  ///< Position in the model's own frame.
out float      vPart;   ///< 0 the sky, 1 the first model, 2 the second.
flat out float vKind;   ///< Which piece of the kit: 0 the snail, 1 the beam.

/**  Projects a world position through a camera that looks from an eye towards a target.
 *
 * @param w     The position (world). (in)
 * @param eye   The camera's place. (in)
 * @param look  The direction it looks in (unit). (in)
 * @param up    Which way is up for it. (in)
 *
 * @return
 *   The clip-space position.  Its depth is that of a projection without a far plane: hulls and halls run on for
 *   more than the engine's 220 units, and what lies behind stays behind.
 *
 * The world is left-handed: x to the right, y up, z away from the camera.
 **/
vec4 project( vec3 w, vec3 eye, vec3 look, vec3 up )
{
    vec3 right = normalize( cross( up, look ) );
    vec3 top = cross( look, right );
    vec3 d = w - eye;
    vec3 vp = vec3( dot( right, d ), dot( top, d ), dot( look, d ) );
    vp.x -= eyeOff;
    vec4 clip = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    clip.x += eyeOff * 0.045 * clip.w;
    clip.z = clip.w - 1.0;
    return clip;
}

/**  Takes a piece out of a kit (Tools/shipyard/kits.py): which cell of the raster this vertex lies in, and where in
 * it.
 *
 * @param p     Position in the file. (in)
 * @param n     Cells along each edge of the raster. (in)
 * @param cell  The number of the piece, x fastest. (out)
 *
 * @return
 *   The place in its cell, -0.5 .. 0.5.
 **/
vec3 piece( vec3 p, float n, out float cell )
{
    vec3 g = ( vec3( -p.x, p.yz ) + 0.5 ) * n, id = clamp( floor( g ), 0.0, n - 1.0 ); // the files are mirrored in x
    cell = id.x + n * ( id.y + n * id.z );
    vec3 q = g - id - 0.5;
    return vec3( -q.x, q.yz );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n = attrB.xyz, q = attrA.xyz, w = q, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float cell, she = 0.95 * t; // how far she has come
    q = piece( attrA.xyz, 2.0, cell ) * 224.0;
    cell = floor( cell + 0.5 );
    w = q;
    vKind = cell;
    if ( cell > 1.5 || cell < 0.5 && gl_InstanceID > 0 )
        w = vec3( 0.0, -1e5, 0.0 );
    else if ( cell > 0.5 )
        w.z += 180.0 * ( floor( she / 180.0 ) + float( gl_InstanceID ) - 3.0 );
    else
    {
        // Feelers: what stands before the shell and over her head.
        float tip = max( w.y + 13.0, 0.0 ) / 33.0 * smoothstep( 62.0, 76.0, w.z );
        w.xz += tip * tip * vec2( 4.0 * sin( 0.31 * t + 0.02 * w.x ), 3.0 * sin( 0.23 * t + 0.05 * w.x ) );
        // Her foot: waves that run forward, and a slow one through the body over it.
        float low = smoothstep( -14.0, -27.0, w.y );
        w.x *= 1.0 + 0.035 * low * sin( 0.13 * w.z - 0.9 * t );
        w.y += 0.35 * low * ( 1.0 + sin( 0.30 * w.z - 1.5 * t ) ) * step( -29.6, w.y );
        w.z += she;
    }
    if ( viewP > 1.5 )
    {
        eye = vec3( -96.0, 112.0, she - 176.0 + 0.10 * t );
        look = normalize( vec3( 0.46, -0.56, 1.0 ) );
    }
    else if ( viewP > 0.5 )
    {
        eye = vec3( 148.0, 42.0, she - 78.0 + 0.10 * t );
        look = normalize( vec3( -1.0, -0.14, 0.42 ) );
    }
    else
    {
        eye = vec3( -104.0, 4.0, she + 176.0 - 0.10 * t );
        look = normalize( vec3( 0.60, -0.02, -1.0 ) );
        up = vec3( 0.04, 1.0, 0.0 );
    }
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances
        n = q = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = q;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
