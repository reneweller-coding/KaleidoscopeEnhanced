#version 330 core
/*****************************************************************************\
 *                              ModalVibration.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A real object rung by the music: four spectral bands drive four spatial standing waves across its surface (the
 *  displacement itself is in the vertex stage).
 *
 *  This stage paints where the surface is moving -- crests hot, nodes dark -- so the vibration pattern is visible
 *  even when the displacement is too small to see as motion.
 *
 *  The nodal lines are what carry it. On a struck plate the still lines between
 *  moving regions are the thing the eye locks onto, so they get drawn
 *  explicitly: |amplitude| near zero is inked dark, which is the same figure
 *  sand makes on a Chladni plate.
 *
 *    audioSubBass..audioHigh -> the four modes (vertex stage)
 *    audioKick    -> a strike that excites every mode at once
 *    audioSwell   -> glow on the crests
 *
 *  Per-instance: sizeP, spinP, gainP (displacement scale), tintP (crest hue).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP; ///< Tint knob, 0..1.

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vLocalPos; ///< Object-space position (from the vertex stage).
in float vAmp;      ///< Amp (from the vertex stage).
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
    vec3  g = floor( dir * 190.0 );
    float h = hash11( dot( g, vec3( 1.0, 57.0, 113.0 ) ) );
    return step( 1.0 - density, h ) * ( 0.35 + 0.65 * hash11( h * 31.7 ) );
}

/**  AUTO-EXPOSURE against the material's own average (coarsest mip = average).
 *
 * @param tex  The material texture array (layer 0 is the albedo). (in)
 *
 * @return
 *   The exposure factor, 0.3..2.
 *
 * Base-colour luma across this asset set runs 0.14..0.67; a fixed gain cannot serve both ends.
 **/
float materialExposure( sampler2DArray tex )
{
    vec3  avg = textureLod( tex, vec3( 0.5, 0.5, 0.0 ), 20.0 ).rgb;
    float l = dot( avg, vec3( 0.299, 0.587, 0.114 ) );
    return clamp( 0.20 / max( l, 0.02 ), 0.30, 2.0 );
}

/**  A dark chamber with a faint standing-wave field on the walls -- the room the object is being sounded in, not a
 * landscape.
 *
 * @param dir   The view direction. (in)
 * @param tint  Tint of the light. (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir, vec3 tint )
{
    float band = 0.5 + 0.5 * sin( dir.y * 22.0 + time * 0.6 + audioAdvance * 0.3 );
    band = pow( band, 6.0 );
    vec3 col = vec3( 0.020, 0.021, 0.028 ) + tint * band * 0.06 * ( 0.4 + 0.6 * audioSwell );
    col += vec3( 1.0 ) * starsField( dir, 0.0010 );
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
    vec3  tint = hueRot( vec3( 1.0, 0.55, 0.18 ), tintP );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), tint ), 1.0 );
        return;
    }

    vec3 n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );

    vec3 base = vec3( 0.5 );
    if ( texMeshMaterialLayers > 0 )
        base = texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb * materialExposure( texMeshMaterial );

    float lam = max( dot( n, normalize( vec3( -0.35, 0.72, -0.6 ) ) ), 0.0 );
    vec3  col = base * ( 0.30 + 1.25 * lam );

    // Crests and troughs. Signed, so the two phases of the standing wave get
    // different colours and the wave is seen travelling rather than pulsing.
    float a = clamp( vAmp, -1.5, 1.5 );
    vec3  hot = tint;
    vec3  cold = hueRot( tint, 3.0 );
    col += hot * max( a, 0.0 ) * ( 0.55 + 0.9 * audioSwell );
    col += cold * max( -a, 0.0 ) * ( 0.35 + 0.6 * audioSwell );

    // Nodal lines: where the surface is NOT moving. Inking them is what turns a
    // wobble into a visible mode pattern -- it is the sand figure on a Chladni
    // plate, and the eye reads the geometry from the still lines, not the
    // moving ones. fwidth keeps them a constant width on screen.
    float w = max( fwidth( a ) * 2.4, 1e-4 );
    float node = 1.0 - smoothstep( 0.0, w, abs( a ) );
    col = mix( col, col * 0.10, node * 0.95 );
    col += tint * node * audioKick * 0.9; // the strike lights them briefly

    // A rim so the silhouette survives against the dark chamber.
    float rim = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 3.0 );
    col += tint * rim * ( 0.30 + 0.5 * audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
