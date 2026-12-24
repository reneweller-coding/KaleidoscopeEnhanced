#version 330 core
/*****************************************************************************\
 *                              CrossSection.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A plane sweeps through a real 3D model and everything in front of it is cut away, leaving the object opened like
 *  a scan through a body.
 *
 *  The cut face glows; a bright contour runs along the exact line where the surface meets the plane, so the shape
 *  of the section reads even where the interior is dark.
 *
 *  These meshes are HOLLOW shells with no interior, so a real solid section is
 *  not available. What sells it instead is that culling is off engine-wide
 *  (RenderPipeline disables GL_CULL_FACE), so once the near wall is cut away
 *  the FAR wall's inside is already being drawn -- shading those inward-facing
 *  fragments as a machined surface reads as the inside of a solid object. Which
 *  side a fragment is on is decided by the normal against the view direction,
 *  NOT by gl_FrontFacing: these models wind inconsistently (the same trap
 *  Detonation.frag documents).
 *
 *  The plane travels with audioAdvance, faster in livelier music, and smoothly:
 *  a kick lights the cut and does not move it.  It stands a little askew to
 *  the object's axes, so that no flat face of a model lies in it.
 *
 *    audioAdvance -> plane travel
 *    audioKick    -> cut-face flare
 *    audioSwell   -> contour brightness
 *    audioHigh    -> measurement ticks on the cut
 *
 *  Per-instance: sizeP, spinP (turn rate), axisP (which object axis the plane
 *                travels along, 0/1/2), tintP (cut-face hue, radians).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< layer 0 = baseColor+opacity, layer 1 = (unused,roughness,metallic)
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;    ///< High band level, 0..1.

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP; ///< Tint knob, 0..1.
uniform float axisP; ///< Axis knob: which object axis the plane travels along, 0/1/2, 0..2.

uniform vec3 meshExtent; ///< half-extents of THIS model, object space
uniform vec3 meshCenter; ///< Centre of the scene's mesh bounding box.

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vLocalPos; ///< Object-space position (from the vertex stage).
in float vBg;       ///< Background flag (from the vertex stage).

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
    const vec3 k = vec3( 0.57735 );
    float      ca = cos( a );
    return c * ca + cross( k, c ) * sin( a ) + k * dot( k, c ) * ( 1.0 - ca );
}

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

/**  Smooth 3D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise3( vec3 p )
{
    vec3 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix( mix( mix( hash11( n ), hash11( n + 1.0 ), f.x ),
                     mix( hash11( n + 57.0 ), hash11( n + 58.0 ), f.x ), f.y ),
                mix( mix( hash11( n + 113.0 ), hash11( n + 114.0 ), f.x ),
                     mix( hash11( n + 170.0 ), hash11( n + 171.0 ), f.x ), f.y ),
                f.z );
}

/**  AUTO-EXPOSURE against the material's own average brightness.
 *
 * @param tex  The material texture array (layer 0 is the albedo). (in)
 *
 * @return
 *   The exposure factor, 0.3..2.
 *
 * This asset set is not uniform -- measured base-colour luma runs from 0.14 to 0.67 -- so a fixed gain blows the bright
 * models out and leaves the dark ones invisible. The coarsest mip IS the texture average.
 **/
float materialExposure( sampler2DArray tex )
{
    vec3  avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    float l = dot( avg, vec3( 0.299, 0.587, 0.114 ) );
    return clamp( 0.20 / max( l, 0.02 ), 0.30, 2.0 );
}

/**  A clinical bay rather than a landscape: this scene is an examination, and a busy sky would compete with the one
 * thing worth reading, which is the shape of the cut.
 *
 * @param dir   The view direction. (in)
 * @param tint  Tint of the light. (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir, vec3 tint )
{
    float h = clamp( dir.y * 0.5 + 0.5, 0.0, 1.0 );
    vec3  col = mix( vec3( 0.020, 0.023, 0.032 ), vec3( 0.052, 0.058, 0.078 ), h );

    // Faint measurement grid, far away and dim: it gives the eye a fixed frame
    // to judge the plane's travel against.
    vec3  a = abs( fract( dir * 7.0 ) - 0.5 );
    float g = 1.0 - smoothstep( 0.0, 0.035, min( min( a.x, a.y ), a.z ) );
    // The beat lives HERE now. The hulls hold still (their kick hops and
    // the camera's swell-dolly are gone), so the backgrounds carry the
    // music: a kick pulse on the dominant glow, sized to read clearly
    // without breaking the temporal budget's full-frame brightness cap.
    col += tint * g * 0.16 * ( 0.70 + 0.50 * audioKick + 0.30 * audioHigh );
    return col;
}

// ---- normal mapping ------------------------------------------------------
/**  Layer 2 of the material array is a tangent-space normal map, present on the assets whose generator run produced a
 * usable one (about a fifth of them).
 *
 * @param N   The surface normal. (in)
 * @param p   The position (world). (in)
 * @param uv  The texture coordinate. (in)
 *
 * @return
 *   The tangent frame (tangent, bitangent, normal) as the columns of a matrix.
 *
 * There are no tangents in the vertex format -- it is a fixed 8 floats shared
 * by every geom kind -- so the frame is rebuilt per fragment from screen-space
 * derivatives of position and UV. That is the standard cotangent-frame trick,
 * and it costs nothing in the vertex stage and no change to the buffer layout.
 * A model WITHOUT a normal map has materialLayers < 3 and this returns the
 * interpolated normal untouched, so every scene works either way.
 **/
mat3 cotangentFrame( vec3 N, vec3 p, vec2 uv )
{
    vec3  dp1 = dFdx( p ), dp2 = dFdy( p );
    vec2  du1 = dFdx( uv ), du2 = dFdy( uv );
    vec3  dp2perp = cross( dp2, N );
    vec3  dp1perp = cross( N, dp1 );
    vec3  T = dp2perp * du1.x + dp1perp * du2.x;
    vec3  B = dp2perp * du1.y + dp1perp * du2.y;
    float inv = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-12 ) );
    // The world is left-handed (z runs away from the camera), which turns both axes round; the loader has turned the
    // map's green already (MeshImport.cpp), so only T is left to turn back.
    return mat3( -T * inv, B * inv, N );
}

/**  The normal tilted by the material's normal map.
 *
 * @param tex       The material texture array. (in)
 * @param layers    Its layer count (the normal map is layer 2). (in)
 * @param uv        Material texture coordinate. (in)
 * @param n         The surface normal. (in)
 * @param wpos      World position (for the tangent frame). (in)
 * @param strength  Strength of the normal map. (in)
 *
 * @return
 *   The tilted normal (unit length); n itself without a normal map.
 **/
vec3 perturbNormal( sampler2DArray tex, int layers, vec2 uv, vec3 n, vec3 wpos, float strength )
{
    if ( layers < 3 )
        return n;
    vec3 m = texture( tex, vec3( uv, 2.0 ) ).rgb * 2.0 - 1.0;
    // A degenerate tap (an all-black texel from a failed decode) would
    // normalize to garbage and pit the whole surface.
    if ( dot( m, m ) < 1e-4 )
        return n;
    m.xy *= strength;
    return normalize( cotangentFrame( n, wpos, uv ) * normalize( m ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.01 ? hueP : 0.0 );
    vec3  tint = hueRot( vec3( 0.30, 0.85, 1.0 ), tintP );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), tint ), 1.0 );
        return;
    }

    // ---- the cutting plane, in OBJECT space ----------------------------
    // Object space so the plane cuts the model itself; in world space a
    // turning object would sweep its own cut around, which reads as the
    // object wobbling rather than as a section being taken.
    vec3 axis = ( axisP < 0.5 )   ? vec3( 1.0, 0.0, 0.0 )
                : ( axisP < 1.5 ) ? vec3( 0.0, 1.0, 0.0 )
                                  : vec3( 0.0, 0.0, 1.0 );
    // A little askew, by some fifteen degrees: square to the axis the plane met
    // the whole side of a plinth or a box in one frame, and a glowing face was
    // gone at a blow (the iron arch, 24.12.2026).  Now the cut wanders across it.
    axis = normalize( axis + 0.17 * axis.zxy + 0.21 * axis.yzx );

    // Travel on the music, there and back (a hard wrap would snap the whole cut
    // face across the object in one frame).
    // Sweep across THIS model's real extent along THIS axis. A fixed range was
    // the first version's mistake: assets are normalised on their longest axis
    // only, so on a short axis the plane spent most of the cycle outside the
    // model entirely -- half the frames showed an untouched object and the
    // other half nothing at all.
    float half_len = dot( abs( axis ), meshExtent ) * 1.04; // 4% margin, so the
                                                            // sweep starts clear
                                                            // of the surface
    // No kick term here. It shoved the plane a step deeper on every beat,
    // which on screen was the whole cut face TWITCHING in time -- exactly the
    // "solid objects jerking to the music" complaint. The advance term already
    // carries the musical pacing, smoothly.
    float travel = audioAdvance * 0.035 + time * 0.02;
    float ph = fract( travel );

    // From clear of the surface to just past the middle and back, on a raised
    // cosine: it slows at both turns, so the section through the middle -- the
    // largest -- is held.  Until 22.12.2026 it went through to the far side,
    // and for a good part of every cycle the object was gone: a hull with wide
    // vanes was cut away whole while the plane still crossed the empty half.
    float u = mix( -0.08, 1.0, 0.5 + 0.5 * cos( 6.2831853 * ph ) );
    float plane_d = half_len * u
                    + dot( axis, meshCenter );

    float d = dot( vLocalPos, axis ) - plane_d;
    if ( d > 0.0 )
        discard; // everything in front is gone

    float shade = min( length( vNormal ), 1.0 ); // how much of the sky this spot sees, 1 for a model without it
    vec3  n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3  view_dir = normalize( -vPos );
    float ndv = dot( n, view_dir );

    vec3 base = vec3( 0.5 );
    if ( texMeshMaterialLayers > 0 )
        base = texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb * materialExposure( texMeshMaterial );
    vec3 lamps = vec3( 0.0 ); // the model's own lights (MeshImport.h)
    if ( texMeshMaterialLayers >= 2 )
        lamps = base * texture( texMeshMaterial, vec3( vUV, 1.0 ) ).r
                / max( max( base.r, max( base.g, base.b ) ), 0.02 ); // hue only

    // Inward-facing fragments are the inside of the far wall, exposed by the
    // cut. Shade them as machined material -- flat, bright, faintly grained --
    // so the opened volume reads as solid rather than as a hole.
    float inside = smoothstep( 0.05, -0.25, ndv );

    // abs(), not max(,0): the cut exposes interior walls whose normals face
    // away from the light, and one-sided lighting left them near-black. On a
    // curved tube the transition zone (not inward enough to count as machined,
    // not outward enough to catch light) swept dark BANDS across the surface
    // -- the reported black streaks. Two-sided lighting closes that gap; the
    // machined blend below still overrides where the fragment truly faces in.
    float lam = abs( dot( n, normalize( vec3( -0.4, 0.75, -0.5 ) ) ) );
    vec3  col = base * ( 0.55 + 1.95 * lam ) * shade + lamps * ( 1.5 + 0.5 * audioSwell );

    vec3 machined = mix( base * 0.7 + 0.60, tint * 1.35, 0.5 );
    // Machining grain follows the plane's own axes, so it reads as a surface
    // that was CUT rather than one that was always there.
    float grain = valueNoise3( vLocalPos * 90.0 + axis * plane_d * 40.0 );
    machined *= 0.80 + 0.35 * grain;
    col = mix( col, machined, inside * 0.92 );

    // ---- the contour where the surface meets the plane ------------------
    // fwidth keeps it a constant width on screen whatever the model's scale
    // or how close the camera is, so it never thickens into a slab.
    float w = fwidth( d ) * 1.5;
    float edge = 1.0 - smoothstep( 0.0, max( w, 1e-5 ), abs( d ) );
    col += tint * edge * ( 3.2 + 3.0 * audioSwell + 3.4 * audioKick );

    // Measurement ticks running along the contour: bright dashes that make the
    // section read as a reading being taken, and give the highs something.
    float ticks = step( 0.72, fract( dot( vLocalPos, vec3( 37.0, 23.0, 31.0 ) ) * 0.5 + time * 0.6 ) );
    col += tint * edge * ticks * audioHigh * 2.2;

    // A short haze just behind the cut, so the opened interior has depth
    // instead of ending flat at the plane.
    col += tint * exp( d * 9.0 ) * 0.45 * inside;

    if ( hue > 0.001 )
        col = hueRot( col, 0.10 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.4 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
