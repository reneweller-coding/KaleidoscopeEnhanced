#version 330 core
/*****************************************************************************\
 *                              GateWindow.vert
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Vertex stage of GateWindow.frag: the camera's path and where the craft stand (see there).
 *
 *  @author René Weller
 */

in vec4 attrA; ///< Position of the vertex (xyz) and its texture u (w).
in vec4 attrB; ///< Normal (xyz; its length is the shade) and texture v (w).

uniform mat4  projM;             ///< Projection matrix.
uniform float eyeOff;            ///< Stereo eye offset (0 in mono).
uniform float time;              ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneTime;         ///< Seconds since this activation (starts at 0).
uniform float sceneProgress;     ///< Progress through this scene's solo time, 0..1.
uniform int   meshVertexCount;   ///< Vertices of the first model.
uniform int   meshInstances;     ///< Number of instances the scene draws (the entry's instances).
uniform int   mesh2VertexCount;  ///< First vertex of the sky shell (the second model's run ends here).
uniform mat3  meshOrient2;       ///< Rotation of the second model into its craft frame.
uniform vec3  meshOrientExtent2; ///< Half-extents of the second model in its craft frame.
uniform vec3  meshOrientCenter2; ///< Centre of the second model in its craft frame.

uniform float sizeP; ///< Size of the craft, 1 = as staged.
uniform float viewP; ///< Which of the scene's camera places (see the file description of the .frag).

out vec2  vUV;     ///< Material texture coordinate.
out vec3  vNormal; ///< Surface normal; its length is the share of the sky the spot sees.
out vec3  vPos;    ///< Position relative to the camera, along the world's axes.
out vec3  vLocal;  ///< Position in the model's own frame.
out float vPart;   ///< 0 the sky, 1 the first model, 2 the second.
out vec3  vEye;    ///< The camera's place in the world.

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

/**  Three pseudo-random numbers 0..1 from one.
 *
 * @param n  The number. (in)
 *
 * @return
 *   The three.
 **/
vec3 dice( float n )
{
    vec3 p = fract( vec3( n ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p += dot( p, p.yzx + 33.33 );
    return fract( ( p.xxy + p.yzz ) * p.zyx );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    bool  sky = gl_VertexID >= mesh2VertexCount;
    float fit2 = 0.5 / max( max( meshOrientExtent2.x, meshOrientExtent2.y ), meshOrientExtent2.z );
    vec3  q2 = ( meshOrient2 * attrA.xyz - meshOrientCenter2 ) * fit2, n2 = meshOrient2 * attrB.xyz;
    bool  second = gl_VertexID >= meshVertexCount, here = second || gl_InstanceID == 0;
    float p = sceneProgress, id = float( gl_InstanceID );
    vec3  n = attrB.xyz, local = attrA.xyz, w = attrA.xyz * 150.0, h = dice( id + 4.1 );
    vec3  eye, look, up = vec3( 0.0, 1.0, 0.0 );
    float len = 46.0 * ( sizeP > 0.01 ? sizeP : 1.0 );
    float way = -1.0, z, gap = 255.0 / float( meshInstances ); // the ships' distance from each other
    vec2  lane = ( h.xy - 0.5 ) * vec2( 30.0, 22.0 );
    if ( viewP > 1.5 ) // along the coils, the opening beyond them
    {
        float a = 0.70 + 0.30 * p + 0.004 * sceneTime, c = cos( a ), s = sin( a );
        vec3  out_ = vec3( c, s, 0.0 ), along = vec3( -s, c, 0.0 );
        eye = out_ * 66.0 + vec3( 0.0, 0.0, -33.0 );
        look = normalize( along * 0.80 - out_ * 0.74 + vec3( 0.0, 0.0, 0.42 ) );
        up = normalize( out_ * 0.8 + vec3( 0.0, 0.0, -0.45 ) );
        z = 60.0 + gap * id - 150.0 * p - 0.30 * sceneTime;
    }
    else if ( viewP > 0.5 ) // through it, behind the ships
    {
        way = 1.0;
        float go = mix( -190.0, 95.0, p ) + 0.30 * sceneTime;
        eye = vec3( 5.0 * sin( 0.05 * time ), 7.0 + 3.0 * sin( 0.041 * time + 1.0 ), go );
        look = normalize( vec3( 0.10 * sin( 0.037 * time ), -0.05 + 0.03 * sin( 0.031 * time ), 1.0 ) );
        z = go + 62.0 + 0.92 * gap * id + 40.0 * p + 0.15 * sceneTime;
        lane = ( h.xy - 0.5 ) * vec2( 38.0, 26.0 ) + vec2( id < 0.5 ? 15.0 : -6.0, -9.0 );
    }
    else // from before it
    {
        float a = -0.62 + 0.34 * p + 0.0016 * sceneTime;
        eye = vec3( 142.0 * sin( a ), 26.0 - 20.0 * p, -142.0 * cos( a ) );
        look = normalize( vec3( 10.0 * sin( 0.03 * time ), 0.0, 0.0 ) - eye );
        up = normalize( vec3( 0.10, 1.0, 0.0 ) );
        z = 34.0 + gap * id - 170.0 * p - 0.35 * sceneTime;
    }
    if ( second )
    {
        float roll = 0.12 * sin( 0.05 * time + 6.28 * h.z );
        vec3  q = q2 * len, m = n2;
        q.xy = mat2( cos( roll ), sin( roll ), -sin( roll ), cos( roll ) ) * q.xy;
        m.xy = mat2( cos( roll ), sin( roll ), -sin( roll ), cos( roll ) ) * m.xy;
        w = vec3( way * q.x, q.y, way * q.z ) + vec3( lane, z );
        n = vec3( way * m.x, m.y, way * m.z );
        local = q2;
    }
    vEye = eye;
    if ( !here )
        w = eye - look * 50.0;
    if ( sky )
    {
        w = eye + attrA.xyz * ( gl_InstanceID == 0 ? 1.0 : 0.0 ); // one sky for all the instances;
        n = vec3( 0.0 );
        local = vec3( 0.0 );
    }
    gl_Position = project( w, eye, look, up );
    if ( sky )
        gl_Position.z = gl_Position.w * 0.999999;

    vUV = vec2( attrA.w, attrB.w );
    vNormal = n; // not normalised: its length is the shade (MeshImport.cpp)
    vPos = w - eye;
    vLocal = local;
    vPart = sky ? 0.0 : gl_VertexID >= meshVertexCount ? 2.0
                                                       : 1.0;
}
