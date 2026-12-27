#version 330 core
/*****************************************************************************\
 *                              ClaimMarker.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of ClaimMarker.frag: the marker over the dark ground, the ship that has come to read it.
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.

uniform float viewP;  ///< Which of the scene's camera places (see the file description of the .frag).
uniform float sizeP;  ///< Size of the craft, 1 = as staged.
uniform float ringZP; ///< Where the crew ring sits along the ship (-0.5 stern .. 0.5 bow).
uniform float ringWP; ///< Half the length of what turns with it (0: no ring turns).
uniform float axisP;  ///< Height of the ring's axis over the middle of the ship's box, ship lengths.

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vWorld;  ///< Position in the scene, tens of metres.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.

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

/**  Turns a vector about an axis.
 *
 * @param v  The vector. (in)
 * @param k  The axis (unit). (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The turned vector.
 **/
vec3 turnAbout( vec3 v, vec3 k, float a )
{
    float c = cos( a ), s = sin( a );
    return v * c + cross( k, v ) * s + k * dot( k, v ) * ( 1.0 - c );
}

/**  Takes a vertex of a model into its craft's own frame: one unit long, nose +Z, top +Y, its middle at the origin.
 *
 * @param o  Rotation of the file into that frame. (in)
 * @param c  Centre of the box there. (in)
 * @param e  Half its size. (in)
 * @param n  The normal, turned with it; its length stays the shade. (out)
 *
 * @return
 *   The place.
 **/
vec3 craft( mat3 o, vec3 c, vec3 e, out vec3 n )
{
    n = o * attrB.xyz;
    return ( o * attrA.xyz - c ) * ( 0.5 / max( max( e.x, e.y ), e.z ) );
}

/**  Turns a ship's crew ring, and only it.
 *
 * @param q     The vertex in the ship's frame (one unit long, nose +Z). (in,out)
 * @param n     Its normal. (in,out)
 * @param ring  Where the ring sits along the ship, half its length, the height of its axis. (in)
 * @param a     Its angle in radians. (in)
 **/
void crewRing( inout vec3 q, inout vec3 n, vec3 ring, float a )
{
    if ( ring.y <= 0.0 || abs( q.z - ring.x ) > ring.y )
        return;
    float c = cos( a ), s = sin( a );
    q.xy = vec2( c * q.x - s * ( q.y - ring.z ), s * q.x + c * ( q.y - ring.z ) + ring.z );
    n.xy = vec2( c * n.x - s * n.y, s * n.x + c * n.y );
}

/**  The frame of a craft that heads somewhere.
 *
 * @param d   Where its nose points (unit). (in)
 * @param up  Which way its top points, roughly. (in)
 *
 * @return
 *   Its right, its top and its nose as the columns of a matrix.
 **/
mat3 heading( vec3 d, vec3 up )
{
    vec3 x = normalize( cross( up, d ) );
    return mat3( x, cross( d, x ), d );
}

const float Lens = 0.33; ///< Height of the lens in the marker's own length (Tools/shipyard/wonders.py, beacon).

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount, second = gl_VertexID >= meshVertexCount;
    float t = sceneTime;
    vec3  n, q, w, eye, look, up = vec3( 0.0, 1.0, 0.0 );
    if ( second )
    {
        q = craft( meshOrient2, meshOrientCenter2, meshOrientExtent2, n );
        crewRing( q, n, vec3( ringZP, ringWP, axisP ), 0.29 * time );
        vec3 d = normalize( viewP > 1.5 ? vec3( 0.60, -0.10, 0.80 ) : viewP > 0.5 ? vec3( -0.92, 0.02, -0.38 )
                                                                                  : vec3( 0.95, 0.0, 0.32 ) );
        mat3 h = heading( d, up );
        w = h * q * 34.0 * sizeP + ( viewP > 1.5 ? vec3( -26.0, 13.0, 34.0 ) : viewP > 0.5 ? vec3( 44.0, 2.0, 96.0 )
                                                                                           : vec3( -52.0, 6.0, 78.0 ) )
            + d * 0.62 * t;
        n = h * n;
    }
    else
    {
        q = attrA.xyz;
        w = turnAbout( q * 46.0, up, 0.03 * t ) + vec3( 0.0, -Lens * 46.0, 88.0 ); // the lens is at y = 0
        n = turnAbout( attrB.xyz, up, 0.03 * t );
    }
    if ( viewP > 1.5 ) // over the ship's back
    {
        eye = vec3( -40.0 + 0.40 * t, 27.0, -8.0 + 0.35 * t );
        look = normalize( vec3( 0.44, -0.24, 1.0 ) );
    }
    else if ( viewP > 0.5 ) // from below the lamp
    {
        eye = vec3( -17.0 + 0.10 * t, -15.0, 42.0 );
        look = normalize( vec3( 0.42, -0.02, 1.0 ) );
    }
    else
    {
        eye = vec3( -18.0 + 0.30 * t, 7.0, 6.0 );
        look = normalize( vec3( 0.12, -0.21, 1.0 ) );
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
    vWorld = w;
    vPart = sky ? 0.0 : second ? 2.0
                               : 1.0;
}
