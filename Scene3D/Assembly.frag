#version 330 core
/*****************************************************************************\
 *                              Assembly.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Pieces flying in from nowhere and settling into an object that was not there a moment ago (the flight itself is
 *  in the geometry stage).
 *
 *  A piece still in the air is hot and half-transparent; a seated one is cold, solid and lit. The transition
 *  between those two states is what the eye follows.
 *
 *  A shatter can be watched passively -- it is over in a second and the eye just
 *  catches the debris. An assembly has to be READ, because for most of its
 *  length the object is an ambiguous cloud, and every arriving piece narrows
 *  down what it will turn out to be. Keeping unseated pieces hot and vague is
 *  what protects that ambiguity; drawing them fully lit from the start would
 *  give the answer away in the first frame.
 *
 *    sceneProgress -> the arrival (geometry stage)
 *    audioKick     -> seated pieces jolt; arrivals flare
 *    audioSwell    -> heat on the pieces still in flight
 *
 *  Per-instance: sizeP, chunkP (grid density), spreadP (how far out they start),
 *                tintP (heat hue).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform sampler2DArray texMeshMaterial;       ///< The mesh's material textures (albedo, roughness, normal ...).
uniform int            texMeshMaterialLayers; ///< Number of layers in texMeshMaterial.

uniform float time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioKick;     ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float sceneProgress; ///< Progress through this scene's solo time, 0..1.

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP; ///< Tint knob, 0..1.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vSeat;   ///< Seat (from the vertex stage).
in float vLand;   ///< Land (from the vertex stage).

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
    vec3  g = floor( dir * 200.0 );
    float h = hash11( dot( g, vec3( 1.0, 57.0, 113.0 ) ) );
    return step( 1.0 - density, h ) * ( 0.35 + 0.65 * hash11( h * 31.7 ) );
}

/**  A 4x4 ordered dither: the pieces in flight are made see-through by DISCARDING fragments rather than by blending,
 * because discarded fragments write no depth and the result stays correct whatever order the chunks happen to be
 * drawn in.
 *
 * @param p  The pixel coordinate. (in)
 *
 * @return
 *   The dither threshold, 0..1.
 **/
float bayer4( vec2 p )
{
    int   x = int( mod( p.x, 4.0 ) ), y = int( mod( p.y, 4.0 ) );
    int   i = y * 4 + x;
    float m[16] = float[16]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0,
                             3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
    return ( m[i] + 0.5 ) / 16.0;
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

/**  An empty volume with a far light: the pieces have to arrive FROM somewhere, and a busy backdrop would hide them
 * on the way in.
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
    // Same floor as the sibling Dissolve: for the first third of the scene
    // the pieces are still far out and the sky IS the picture, and at
    // 0.014..0.030 that picture measured luma 0.004 and was flagged empty
    // in every screening window.  Dark is the intent; invisible is not.
    vec3  col = mix( vec3( 0.030, 0.034, 0.048 ), vec3( 0.062, 0.058, 0.086 ), h );
    float d = max( dot( dir, normalize( vec3( -0.4, 0.5, 0.76 ) ) ), 0.0 );
    // The beat lives HERE now. The hulls hold still (their kick hops and
    // the camera's swell-dolly are gone), so the backgrounds carry the
    // music: a kick pulse on the dominant glow, sized to read clearly
    // without breaking the temporal budget's full-frame brightness cap.
    col += tint * pow( d, 40.0 ) * 0.55 * ( 0.70 + 0.60 * audioKick ); // the yard floodlight answers the beat
    col += vec3( 1.0 ) * starsField( dir, 0.0016 );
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
    vec3  tint = hueRot( vec3( 1.0, 0.52, 0.20 ), tintP );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), tint ), 1.0 );
        return;
    }

    float seat = clamp( vSeat, 0.0, 1.0 );

    // In flight: thinned out by the dither, so the cloud reads as a swarm with
    // depth rather than as a solid mass of debris.
    float solidity = 0.30 + 0.70 * seat;
    if ( solidity < bayer4( gl_FragCoord.xy ) )
        discard;

    float shade = min( length( vNormal ), 1.0 ); // how much of the sky this spot sees, 1 for a model without it
    vec3  n = normalize( vNormal );
    // Relief from the material's normal map, where the asset has one.
    n = perturbNormal( texMeshMaterial, texMeshMaterialLayers, vUV, n, vPos, 1.0 );
    vec3 view_dir = normalize( -vPos );

    vec3 base = vec3( 0.5 );
    if ( texMeshMaterialLayers > 0 )
        base = texture( texMeshMaterial, vec3( vUV, 0.0 ) ).rgb * materialExposure( texMeshMaterial );
    vec3 lamps = vec3( 0.0 ); // the model's own lights (MeshImport.h): they come on as the parts seat
    if ( texMeshMaterialLayers >= 2 )
        lamps = base * texture( texMeshMaterial, vec3( vUV, 1.0 ) ).r * seat
                / max( max( base.r, max( base.g, base.b ) ), 0.02 ); // hue only
    base *= shade;

    float lam = max( dot( n, normalize( vec3( -0.4, 0.72, -0.55 ) ) ), 0.0 );
    vec3  col = base * ( 0.22 + 1.15 * lam ) * ( 0.45 + 0.55 * seat );
    col += lamps * ( 1.5 + 0.5 * audioSwell );

    // Heat, strongest just before a piece lands: it fades as the piece seats,
    // so the arrival has a visible last moment instead of simply stopping.
    float heat = ( 1.0 - seat ) * ( 0.55 + 0.9 * audioSwell );
    col += tint * heat * ( 0.8 + 1.4 * pow( seat, 2.0 ) );

    // The flare AT the moment of seating.  Computed in the geometry stage on
    // the flight's own clock, where it can actually END: the old form here,
    // a window in `seat` closing at 1.02, never closed because seat is
    // clamped to 1 -- so the flash stayed on and painted every finished
    // object a flat orange with no shading.
    float landing = clamp( vLand, 0.0, 1.0 );
    col += tint * landing * ( 1.2 + 2.2 * audioKick );

    float rim = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 3.0 );
    col += tint * rim * ( 0.22 + 0.45 * audioSwell ) * seat;

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
