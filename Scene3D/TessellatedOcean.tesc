#version 400 core
/*****************************************************************************\
 *                              TessellatedOcean.tesc
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Tessellation control for TessellatedOcean: the level is adaptive by distance AND by the treble -- a loud, bright
 *  mix ripples the sea finer, a dull one leaves it smooth.
 *
 *  The treble term rides a SLOW blend (its own slew lives in the host's swell; here the raw high band is mixed at a
 *  quarter with the swell) and fractional_odd_spacing makes every level change continuous, so the mesh never pops.
 *  Edge levels come from the edge midpoints alone so neighbouring patches agree and the surface never cracks.
 *
 *  @author René Weller
 */
/// Layout qualifiers of this stage (work-group size, or the primitive in or out).
layout( vertices = 4 ) out;

in vec2  vUV[];    ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec4  vSeed[];  ///< Per-instance random seed (from the vertex stage).
out vec2 tcUV[];   ///< UV (from the tessellation control stage).
out vec4 tcSeed[]; ///< Seed (from the tessellation control stage).

const vec2    Extent = vec2( 220.0, 320.0 ); ///< Size of the tessellated ground patch (x, z in world units).
uniform float camHP;                         ///< Camera height knob, 0..1.
uniform float detailP;                       ///< Detail knob, 0..1.
uniform float audioHigh;                     ///< High band level, 0..1.
uniform float audioSwell;                    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHighSlow; ///< The high band over about a second, 0..1: geometry may follow it (rule V7d).

/**  The flat ground position of a patch coordinate (before the displacement).
 *
 * @param uv  The patch coordinate, 0..1. (in)
 *
 * @return
 *   The world position on the flat ground.
 **/
vec3 flatAt( vec2 uv )
{
    return vec3( ( uv.x - 0.5 ) * Extent.x, 0.0, uv.y * Extent.y + 2.0 );
}

/**  Brightness level between two coordinates.
 *
 * @param uvA  One end of the patch edge. (in)
 * @param uvB  The other end. (in)
 *
 * @return
 *   The tessellation level for the edge, 4..32.
 **/
float levelFor( vec2 uvA, vec2 uvB )
{
    vec3  mid = flatAt( mix( uvA, uvB, 0.5 ) );
    float d = distance( mid, vec3( 0.0, camHP, 0.0 ) );
    // Fineness: the treble (a quarter) and the swell (three quarters) so the
    // level breathes over seconds, not per frame.
    float fine = 0.6 + 0.8 * ( 0.25 * clamp( audioHighSlow * 2.0, 0.0, 1.0 ) + 0.75 * clamp( audioSwell, 0.0, 1.0 ) );
    return clamp( 190.0 * detailP * fine / max( d, 2.0 ), 1.0, 26.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // (03.12.2026, rule V7d: what reaches a position follows the slow signals -- the low, middle and high band over
    // a second, the swell, the eased drop --, not the drums' or the bands' own envelopes: on those the shape stood
    // elsewhere within a frame or two of every hit.  Found by following the variables to gl_Position.)
    tcUV[gl_InvocationID] = vUV[gl_InvocationID];
    tcSeed[gl_InvocationID] = vSeed[gl_InvocationID];
    if ( gl_InvocationID == 0 )
    {
        gl_TessLevelOuter[0] = levelFor( vUV[3], vUV[0] );
        gl_TessLevelOuter[1] = levelFor( vUV[0], vUV[1] );
        gl_TessLevelOuter[2] = levelFor( vUV[1], vUV[2] );
        gl_TessLevelOuter[3] = levelFor( vUV[2], vUV[3] );
        gl_TessLevelInner[0] = 0.5 * ( gl_TessLevelOuter[1] + gl_TessLevelOuter[3] );
        gl_TessLevelInner[1] = 0.5 * ( gl_TessLevelOuter[0] + gl_TessLevelOuter[2] );
    }
}
