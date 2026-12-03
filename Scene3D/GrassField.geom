#version 330 core
/*****************************************************************************\
 *                              GrassField.geom
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Geometry stage companion to GrassField.frag -- see that file's header for this scene's description.
 *
 *  @author René Weller
 */
// GrassField.geom — grow a blade of grass out of every point.
// -----------------------------------------------------------------------
// This is what a geometry shader is actually good for: the vertex buffer
// holds 60000 points and nothing else, and the GPU turns each of them into a
// tapered, wind-bent ribbon.  The blade shape lives entirely in this file —
// changing the grass costs no buffer rebuild and no CPU work at all.
//
// Two of the points are hijacked as the scene's backdrop: index 0 becomes the
// ground plane, index 1 a sky quad emitted straight in clip space.  Without
// them the gaps between blades would be pure black.
// -----------------------------------------------------------------------
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( points ) in;
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( triangle_strip, max_vertices = 10 ) out;

in vec3  gRoot[];  ///< Root (from the geometry stage).
in vec4  gRnd[];   ///< Rnd (from the geometry stage).
in float gIndex[]; ///< Index (from the geometry stage).

out vec3  vWorld;  ///< World position (from the vertex stage).
out vec3  vNormal; ///< Surface normal (from the vertex stage).
out float vAlong;  ///< 0 at the root, 1 at the tip
out float vTint;   ///< per-blade colour jitter
out float vKind;   ///< 0 = sky, 1 = ground, 2 = blade

uniform mat4  projM;        ///< Projection matrix.
uniform float eyeOff;       ///< Stereo eye offset (0 in mono).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSubBass; ///< Sub-bass band level, 0..1.
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;   ///< Overall loudness, 0..1.

uniform float camHP;  ///< preset: eye height
uniform float bladeP; ///< preset: blade height
uniform float windP;  ///< preset: wind strength

const float FieldW = 26.0; ///< Width of the grass field (world units).
const float FieldD = 55.0; ///< Depth of the grass field (world units).

/// The engine's projection looks dead level, which shows the sward edge-on as a
/// narrow band with the horizon across the middle.  Tilting the view down here
/// — a rotation in view space, nothing the engine needs to know about — lifts
/// the horizon into the upper third and lets the field open out into the frame.
const float Pitch = 0.30;

/**  Projects a world position into the eye's clip space.
 *
 * @param world  The world position. (in)
 *
 * @return
 *   The clip-space position.
 **/
vec4 project( vec3 world )
{
    vec3  vp = vec3( world.x - eyeOff, world.y - ( camHP + 1.7 ), world.z );
    float cs = cos( Pitch ), sn = sin( Pitch );
    vp = vec3( vp.x, vp.y * cs + vp.z * sn, -vp.y * sn + vp.z * cs );
    vec4 c = projM * vec4( vp.x, vp.y, -vp.z, 1.0 );
    c.x += eyeOff * 0.045 * c.w;
    return c;
}

/**  Emits one vertex with its varyings.
 *
 * @param world  World position. (in)
 * @param n      Normal. (in)
 * @param along  Position along the blade or strand, 0 root .. 1 tip. (in)
 * @param tint   Tint variation. (in)
 * @param kind   Element kind. (in)
 **/
void emit( vec3 world, vec3 n, float along, float tint, float kind )
{
    vWorld = world;
    vNormal = n;
    vAlong = along;
    vTint = tint;
    vKind = kind;
    gl_Position = project( world );
    EmitVertex();
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float idx = gIndex[0];

    // ---- backdrop -------------------------------------------------------
    if ( idx < 0.5 )
    {
        // Ground: one big quad under everything.  Wide and long enough that it
        // still fills the screen corners out at the horizon.
        vec3        n = vec3( 0.0, 1.0, 0.0 );
        const float G = 400.0;
        emit( vec3( -G, 0.0, -2.0 ), n, 0.0, 0.5, 1.0 );
        emit( vec3( G, 0.0, -2.0 ), n, 0.0, 0.5, 1.0 );
        emit( vec3( -G, 0.0, G ), n, 1.0, 0.5, 1.0 );
        emit( vec3( G, 0.0, G ), n, 1.0, 0.5, 1.0 );
        EndPrimitive();
        return;
    }
    if ( idx < 1.5 )
    {
        // Sky: written directly in clip space at the far plane, so the depth
        // test lets every blade and the ground draw in front of it.
        vKind = 0.0;
        vNormal = vec3( 0.0, 0.0, 1.0 );
        vTint = 0.5;
        vWorld = vec3( -1.0, -1.0, 0.0 );
        vAlong = 0.0;
        gl_Position = vec4( -1.0, -1.0, 0.9999, 1.0 );
        EmitVertex();
        vWorld = vec3( 1.0, -1.0, 0.0 );
        gl_Position = vec4( 1.0, -1.0, 0.9999, 1.0 );
        EmitVertex();
        vWorld = vec3( -1.0, 1.0, 0.0 );
        gl_Position = vec4( -1.0, 1.0, 0.9999, 1.0 );
        EmitVertex();
        vWorld = vec3( 1.0, 1.0, 0.0 );
        gl_Position = vec4( 1.0, 1.0, 0.9999, 1.0 );
        EmitVertex();
        EndPrimitive();
        return;
    }

    // ---- one blade ------------------------------------------------------
    vec3 root = gRoot[0];
    vec4 h = gRnd[0];

    float height = bladeP * ( 0.55 + 0.85 * h.z );
    float width = 0.020 + 0.016 * h.w;

    // Wind as a travelling wave across the field, plus a gust on the bass.
    // The phase comes from audioAdvance (host-integrated), never from
    // time x level — that product jitters the whole field on every beat.
    float gust = windP * ( 0.55 + 0.75 * audioSwell );
    float phase = dot( root.xz, vec2( 0.22, 0.31 ) ) - audioAdvance * 1.6;
    float bend = gust * ( 0.42 * sin( phase ) + 0.18 * sin( phase * 2.7 + 1.3 ) );
    bend += 0.10 * gust * sin( audioAdvance * 0.9 + h.x * 31.0 ); // per-blade flutter

    // Each blade leans in its own direction, so a gust ripples rather than
    // sweeping the whole lawn like a single rigid sheet.
    float lean = 6.2831853 * h.y;
    vec2  dir = vec2( cos( lean ) * 0.35 + 0.94, sin( lean ) * 0.35 + 0.34 );
    dir = normalize( dir );

    // Quadratic Bezier: root, an upright control point, and a bent tip.
    vec3 p0 = root;
    vec3 p1 = root + vec3( 0.0, height * 0.62, 0.0 );
    vec3 p2 = root + vec3( dir.x * height * bend, height * ( 1.0 - 0.35 * bend * bend ), dir.y * height * bend );

    // The blade is widened across the screen, not across its own facing, so no
    // blade can turn exactly edge-on and vanish.  Its NORMAL still comes from
    // the per-blade lean, which is what gives the field its scattered
    // highlights instead of one uniform sheen.
    vec3 to_eye = normalize( vec3( eyeOff, camHP, 0.0 ) - root );
    vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), to_eye ) );
    vec3 lean_n = normalize( vec3( -dir.y, 0.55, dir.x ) );

    const int Seg = 4;
    for ( int i = 0; i <= Seg; ++i )
    {
        float t = float( i ) / float( Seg );
        vec3  a = mix( p0, p1, t );
        vec3  b = mix( p1, p2, t );
        vec3  p = mix( a, b, t );

        // Taper: the tip is a point, which is what keeps grass from reading as
        // a field of tiny rectangles.
        float w = width * ( 1.0 - t ) * ( 1.0 - t * 0.45 );

        vec3 tang = normalize( b - a );
        vec3 n = normalize( mix( lean_n, cross( tang, side ), 0.35 ) );

        emit( p - side * w, n, t, h.w, 2.0 );
        emit( p + side * w, n, t, h.w, 2.0 );
    }
    EndPrimitive();
}
