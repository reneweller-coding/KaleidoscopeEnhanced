#version 330 core
/*****************************************************************************\
 *                              Hologram.geom
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Geometry stage companion to Hologram.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// Hologram.geom -- barycentric coordinates for the wireframe, plus the
// horizontal signal glitch.
// -----------------------------------------------------------------------
// Drawing the mesh as a wireframe in one pass needs each vertex to know
// which corner of its triangle it is. With (1,0,0), (0,1,0), (0,0,1) at the
// corners the interpolated value IS the barycentric coordinate, and its
// smallest component is the distance to the nearest edge -- which is what
// Hologram.frag thresholds to draw the wire. (Same trick as Blueprint.geom,
// which documents it at length.)
//
// The glitch is done here rather than in the fragment stage on purpose: a
// real hologram dropout displaces the PROJECTED IMAGE in horizontal bands,
// so the geometry has to move. Doing it per-fragment would only smear the
// shading and leave the silhouette intact, which reads as a texture
// artefact instead of a broken projection.
// -----------------------------------------------------------------------
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangles ) in;
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangle_strip, max_vertices = 3 ) out;

in vec3  gPos[];    ///< Positions of the four magnets.
in vec3  gNormal[]; ///< Normal (from the geometry stage).
in vec2  gUV[];     ///< UV (from the geometry stage).
in float gBg[];     ///< Bg (from the geometry stage).

out vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
out vec3  vNormal;   ///< Surface normal (from the vertex stage).
out vec3  vPos;      ///< Position (from the vertex stage).
out vec3  vLocalPos; ///< Object-space position (from the vertex stage).
out vec3  vBary;     ///< Bary (from the vertex stage).
out float vBg;       ///< Background flag (from the vertex stage).

uniform mat4  projM;  ///< Projection matrix.
uniform float eyeOff; ///< Stereo eye offset (0 in mono).
uniform float time;   ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
uniform float spinP; ///< Spin knob, 0..1.

/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 12.9898 ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // The sky shell passes through untouched -- glitching the room around
    // the projection would say the ROOM is the hologram.
    if ( gBg[0] > 0.5 )
    {
        for ( int i = 0; i < 3; ++i )
        {
            vec3 w = gPos[i];
            vUV = vec2( 0.0 );
            vNormal = gNormal[i];
            vPos = w;
            vLocalPos = vec3( 0.0 );
            vBary = vec3( 1.0 );
            vBg = 1.0;
            vec3 vp = vec3( w.x - eyeOff, w.y, w.z );
            gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
            gl_Position.x += eyeOff * 0.045 * gl_Position.w;
            // Pin the shell just inside the far plane -- its cube corners
            // otherwise reach sqrt(3) * kSkyShellRadius and get clipped,
            // punching wedges out of the room behind the projection.
            gl_Position.z = gl_Position.w * 0.999999;
            EmitVertex();
        }
        EndPrimitive();
        return;
    }

    float sz = ( sizeP > 0.01 ? sizeP : 1.0 );
    float sp = ( spinP > 0.01 ? spinP : 1.0 );

    float       rot_y = time * 0.25 * sp; // time alone: advance speeds up on every kick
    float       cy = cos( rot_y ), sy = sin( rot_y );
    mat3        rot_y_mat = mat3( cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy );
    const float tilt_x = -0.20; // from above (until 24.12.2026 the sign showed every object from below)
    float       cx = cos( tilt_x ), sx = sin( tilt_x );
    mat3        rot_x_mat = mat3( 1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx );
    mat3        rot_mat = rot_x_mat * rot_y_mat;

    // One horizontal band per ~1/14 of object height. Only strong beats
    // trigger a dropout, and only some bands take part -- a glitch on every
    // beat stops reading as a fault and just becomes the animation.
    float band_id = floor( ( gPos[0].y + 0.5 ) * 14.0 );
    // The bands that take part fade into the next draw, and the kick eases them in, instead of switching in a
    // frame (the jump screening of 02.12.2026).
    float bsel = time * 3.0, fb = smoothstep( 0.0, 1.0, fract( bsel ) );
    float band_rnd0 = hash11( band_id * 3.7 + floor( bsel ) * 11.0 );
    float band_rnd1 = hash11( band_id * 3.7 + ( floor( bsel ) + 1.0 ) * 11.0 );
    // (03.12.2026: the frame follows the slow swell, V7d)
    float kick_on = smoothstep( 0.2, 0.9, audioSwell );
    float slip = mix( ( band_rnd0 - 0.5 ) * step( 0.72, band_rnd0 ), ( band_rnd1 - 0.5 ) * step( 0.72, band_rnd1 ), fb )
                 * 2.0 * kick_on * 0.09;
    float fire = mix( step( 0.72, band_rnd0 ), step( 0.72, band_rnd1 ), fb ) * kick_on;

    vec3 bary[3] = vec3[3]( vec3( 1.0, 0.0, 0.0 ), vec3( 0.0, 1.0, 0.0 ), vec3( 0.0, 0.0, 1.0 ) );

    for ( int i = 0; i < 3; ++i )
    {
        vec3 p = gPos[i];
        p.x += slip;
        // A holotable projection has to have PRESENCE. At 30 units and 84 out
        // the object covered about a tenth of the frame -- a coloured smudge
        // on a dark floor. Size also drives brightness here, because the wire
        // is gated on how big a triangle lands on screen (see the .frag): a
        // small projection is a dim one, so the two faults had one cause.
        vec3 w = rot_mat * ( p * ( 48.0 * sz ) );
        w.z += 76.0;

        vUV = gUV[i];
        vNormal = normalize( rot_mat * gNormal[i] );
        vPos = w;
        vLocalPos = gPos[i];
        vBary = bary[i];
        vBg = 0.0;

        vec3 vp = vec3( w.x - eyeOff, w.y, w.z );
        gl_Position = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
        gl_Position.x += eyeOff * 0.045 * gl_Position.w;
        EmitVertex();
    }
    EndPrimitive();
}
