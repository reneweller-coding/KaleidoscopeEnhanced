#version 330 core
/*****************************************************************************\
 *                              Fleet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A formation of one craft drawn many times (the placement is in the vertex stage, via instances="N" and
 *  gl_InstanceID).
 *
 *  The subject is the ORDER, not the ship: the formation tightens on the beat, breathes between, and a drop blows
 *  it apart.
 *
 *  Shading is deliberately simple and mostly the same for every craft. Detail
 *  per ship would be wasted -- at formation scale each is a few dozen pixels --
 *  and worse, it would compete with the pattern. What DOES vary per craft is a
 *  running light whose colour walks along the formation, because a travelling
 *  signal is what makes a hundred identical objects read as a fleet under one
 *  command rather than as a swarm.
 *
 *    audioKick  -> the formation tightens; engines flare
 *    audioDrop  -> the formation scatters (vertex stage)
 *    audioSwell -> engine glow
 *    audioAdvance -> the running light travels
 *
 *  Per-instance: sizeP, formP (0 wedge / 1 column / 2 shell), spreadP, tintP.
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP; ///< Tint knob, 0..1.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vRank;   ///< Place in the squadron, 0 = leader (from the vertex stage).
in float vAft;    ///< How much a face looks toward the stern (from the vertex stage).
in float vStern;  ///< Where along the hull, 1 at the stern end (from the vertex stage).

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

/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec3 p )
{
    // Rotated octaves, same reason as FortressStation: without the
    // rotation every octave's value-noise lattice shares one set of
    // axes, and at sky frequency the aligned cells sum into blocky,
    // square-edged clouds.
    const mat3 rot = mat3( 0.00, 0.80, 0.60,
                           -0.80, 0.36, -0.48,
                           -0.60, -0.48, 0.64 );
    float      v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise3( p );
        p = rot * p * 2.02 + 5.7;
        a *= 0.5;
    }
    return v;
}

/**  Star field brightness for a direction.
 *
 * @param dir      The view direction. (in)
 * @param density  Share of grid cells with a star, 0..1. (in)
 *
 * @return
 *   The star brightness, 0..1.
 **/
float starsField( vec3 dir, float density )
{
    // Jittered point stars, NOT lattice cells. The old version lit the
    // whole cube-lattice cell that hashed as a star, and a lattice
    // projected onto the sky reads as ROWS of dots along its axes --
    // plainly visible wherever the sky is mostly stars (reported on
    // Fleet). Each star is now a small round point at a hashed offset
    // inside its cell, so no two stars share an axis to line up on.
    vec3  g = floor( dir * 210.0 );
    vec3  f = fract( dir * 210.0 );
    float h = hash11( dot( g, vec3( 1.0, 57.0, 113.0 ) ) );
    if ( h < 1.0 - density )
        return 0.0;
    vec3  jit = vec3( hash11( h * 91.7 ), hash11( h * 53.1 ), hash11( h * 27.9 ) )
                    * 0.6
                + 0.2;
    float d = length( f - jit );
    return smoothstep( 0.30, 0.05, d ) * ( 0.35 + 0.65 * hash11( h * 31.7 ) );
}

/**  Exposure that brings the material's average brightness to a common level.
 *
 * @param tex  The material texture array (layer 0 is the albedo). (in)
 *
 * @return
 *   The exposure factor, 0.3..2.
 **/
float materialExposure( sampler2DArray tex )
{
    vec3  avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    float l = dot( avg, vec3( 0.299, 0.587, 0.114 ) );
    return clamp( 0.20 / max( l, 0.02 ), 0.30, 2.0 );
}

/**  Deep sky with a distant front.
 *
 * @param dir   The view direction. (in)
 * @param tint  Tint of the light. (in)
 *
 * @return
 *   The sky colour (RGB).
 *
 * The formation has to be flying somewhere, and a plain black field gives the eye nothing to measure the motion
 * against.
 **/
vec3 renderSky( vec3 dir, vec3 tint )
{
    // Two nebula layers at different scales and a faint complementary
    // tone in the troughs: the single dim layer left the sky nearly
    // black, so the (then lattice-aligned) stars were all there was to
    // see. The music may breathe HERE -- the background is where the
    // beat belongs in this family, not on the hulls.
    float n1 = fbm3( dir * 1.7 + vec3( time * 0.004, 0.0, 0.0 ) );
    float n2 = fbm3( dir * 4.1 - vec3( 0.0, time * 0.003, 0.0 ) );
    vec3  col = vec3( 0.016, 0.018, 0.030 );
    col += tint * 0.55 * smoothstep( 0.30, 0.85, n1 ) * ( 0.55 + 0.35 * audioSwell );
    col += hueRot( tint, 2.6 ) * 0.20 * smoothstep( 0.45, 0.90, n2 )
           * ( 1.0 - 0.5 * smoothstep( 0.30, 0.85, n1 ) );
    col += vec3( 1.0 ) * starsField( dir, 0.0022 );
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
    vec3  tint = hueRot( vec3( 0.45, 0.78, 1.0 ), tintP );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), tint ), 1.0 );
        return;
    }

    float shade = min( length( vNormal ), 1.0 ); // how much of the sky this spot sees, 1 for a model without it
    vec3  n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );

    vec3 base = vec3( 0.45 );
    if ( texMeshMaterialLayers > 0 )
        base = texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb * materialExposure( texMeshMaterial );
    float lamp = 0.0, faux = 1.0; // the texel's own light; 0 if the model has lights of its own (MeshImport.h)
    if ( texMeshMaterialLayers >= 2 )
    {
        vec4 mr = texture( texMeshMaterial, vec3( vUV, 1.0 ) );
        lamp = mr.r;
        faux = mr.a;
    }
    vec3 lamps = base * ( lamp / max( max( base.r, max( base.g, base.b ) ), 0.02 ) ); // the base colour gives the hue
                                                                                      // only
    base *= shade;

    float lam = max( dot( n, normalize( vec3( -0.42, 0.66, -0.62 ) ) ), 0.0 );
    // The only family that reads dark in the catalogue's quiet passages, where
    // the engine glow and the running light have nothing to fire on. The
    // ambient term carries it there.
    vec3 col = base * ( 0.62 + 1.85 * lam );

    // The running light: a faint band travelling down each squadron.  It lit whole hulls in the tint (17.10.2026) --
    // flat, glowing silhouettes; now it is a sheen.
    float wave = fract( vRank * 1.5 - time * 0.35 - audioAdvance * 0.15 );
    float pip = smoothstep( 0.0, 0.06, wave ) * ( 1.0 - smoothstep( 0.06, 0.16, wave ) );
    col += tint * pip * 0.12 * ( 1.0 + audioSwell );

    // Engine glow on the faces toward the stern at the stern end of the hull -- the nozzles, not every aft-facing
    // panel: seen from behind, the whole craft glowed in the tint -- flaring with the kick.
    float aft = smoothstep( 0.6, 0.95, vAft ) * smoothstep( 0.55, 0.9, vStern );
    col += tint * aft * mix( 1.5 * lamp, 1.0, faux ) * ( 0.6 + 1.5 * audioKick );
    col += lamps * ( 1.5 + 0.5 * audioSwell );

    float rim = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 3.0 );
    col += tint * rim * 0.30;

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    // Distance haze: a receding squadron fades into the nebula before it reaches the far plane (220).
    col = mix( col, renderSky( normalize( vPos ), tint ), smoothstep( 135.0, 204.0, length( vPos ) ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
