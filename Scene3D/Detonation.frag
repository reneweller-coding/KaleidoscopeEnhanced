#version 330 core
/*****************************************************************************\
 *                              Detonation.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Two-sided lighting for a shattering, exploding sphere: the outer shell reads as a shadow-mapped rock/mineral
 *  crust with an environment reflection and specular highlight, while the far side -- visible through gaps once a
 *  shard has lifted away -- is shaded as a glowing molten interior.
 *
 *  Which side is which is decided from the shard's outward-oriented normal (dot(N, V)) rather than gl_FrontFacing,
 *  since the source mesh winds inward.
 *
 *  audioKick heats the underside glow of shards that have actually flown
 *  (vShard) and pumps the molten interior; audioHigh sharpens the specular
 *  highlight; audioLevel and audioSubBass drive the interior magma brightness;
 *  audioBeat and audioAmbient give the whole image a final exposure pulse; and
 *  audioChromaHue nudges the fire's hue within a bounded range. A companion
 *  shadowPass early-out skips shading during the depth-only pass that feeds
 *  the sampler2DShadow lookup used for shard-on-shard shadowing.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// Detonation.frag — cold shell outside, molten core inside.
// Once a shard lifts away, the camera starts seeing the INSIDE of the shell on
// the far side of the ball, and those fragments are shaded as glowing magma.
// The gaps therefore look like they open onto something rather than onto empty
// space.
//
// Which side we are on is decided by the normal, NOT by gl_FrontFacing: that
// flag follows the mesh's triangle winding, and the grid this sphere is built
// from winds inward, so it reports the whole outer shell as back-facing and
// paints the entire ball as magma.  The geometry shader already orients each
// shard's normal outward, so the sign of dot(N, V) is the honest test.

in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vView;   ///< View vector (from the vertex stage).
in vec3  vWorld;  ///< World position (from the vertex stage).
in float vShard;  ///< Shard (from the vertex stage).
in float vEdge;   ///< Edge (from the vertex stage).
in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).

uniform sampler2D tex0; ///< The current photo.
// Declaring this is what asks the engine for the extra depth pass.
uniform sampler2DShadow texShadow;     ///< Shadow map of the key light (depth comparison).
uniform mat4            lightM;        ///< Light view-projection matrix (shadow map).
uniform vec3            lightDir;      ///< Direction to the key light (unit length).
uniform float           shadowPass;    ///< 1 during the shadow map's depth-only pass.
uniform float           shadowTexel;   ///< Size of a shadow-map texel in world units.
uniform float           shadowExtent;  ///< Half size of the area the shadow map covers (world units).
uniform float           interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform float           time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float     glowP;        ///< Glow / afterglow knob, 0..1.
uniform float     blastP;       ///< Blast knob, 0.6..1.15.
uniform sampler2D tex1;         ///< The next photo (cross-faded in by interpolation).
uniform float     audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

// ---- photo environment light (Tools/scenegen/patch_env3d.py) ----
// The photo stands behind the viewer and lights the scene: the normal finds diffuse light in a very coarse mip, the
// reflected ray a reflection in a mip chosen by roughness.  At envP = 0 none of it runs and the scene renders as
// before.
uniform float envP; ///< Photo environment light: 0 = off (the old look) .. 1 = full; rolled per activation.

/**  Where a direction looks in the photo environment.
 *
 * @param d  The direction (any length): x screen right, y screen up; the sign of z does not matter. (in)
 *
 * @return
 *   The coordinate in the photo.
 *
 * The photo stands behind the viewer, its centre straight back toward the eye, and the far half of the sphere of
 * directions is the near half mirrored at the plane z = 0 -- so the map is continuous over the whole sphere (no seam,
 * no pole) and folds only where a direction turns from toward the viewer to away from it.  Past the photo's edge the
 * texture's mirrored repeat continues it.
 **/
vec2 envUV( vec3 d )
{
    return 0.5 + 0.6 * normalize( d ).xy;
}

/**  The photo as the environment sees it: tex0 and tex1 cross-faded with interpolation like img(), at a mip level,
 * colour only (the alpha channel carries the photo's depth).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level: 0 = full size, 7 = 8 x 8 texels of a 1024 photo. (in)
 *
 * @return
 *   The photo's colour (RGB).
 **/
vec3 envPhoto( vec2 uv, float lod )
{
    return interpolation * textureLod( tex0, uv, lod ).rgb + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ).rgb;
}

/**  Diffuse light from the photo: its very coarse mip in the normal's direction stands in for the light gathered over
 * the half sphere around the normal.
 *
 * @param n  The surface normal (frame as for envUV()). (in)
 *
 * @return
 *   The diffuse light (RGB), 0..1.
 **/
vec3 envDiffuse( vec3 n )
{
    return envPhoto( envUV( n ), 7.0 );
}

/**  The photo reflected along a ray, in a mip chosen by the roughness and never finer than the pixel's footprint in
 * the photo -- a small or strongly curved mirror does not shimmer.
 *
 * @param r      The reflected ray (frame as for envUV()). (in)
 * @param rough  Roughness: 0 = mirror .. 1 = matt (the diffuse mip). (in)
 *
 * @return
 *   The reflected light (RGB), 0..1.
 *
 * The footprint comes from screen-space derivatives: call it outside pixel-dependent branches.
 **/
vec3 envReflect( vec3 r, float rough )
{
    vec2  uv = envUV( r );
    vec2  ts = vec2( textureSize( tex0, 0 ) );
    vec2  dx = dFdx( uv ) * ts, dy = dFdy( uv ) * ts;
    float px = 0.5 * log2( max( max( dot( dx, dx ), dot( dy, dy ) ), 1.0 ) );
    return envPhoto( uv, max( px, 1.0 + 6.0 * clamp( rough, 0.0, 1.0 ) ) );
}

/**  How much light a surface reflects at this angle (Schlick's approximation of Fresnel's equations).
 *
 * @param n   The surface normal (unit length). (in)
 * @param v   The direction toward the eye (unit length). (in)
 * @param f0  The reflectance looking straight on. (in)
 *
 * @return
 *   The reflectance, f0..1.
 **/
float envFresnel( vec3 n, vec3 v, float f0 )
{
    return f0 + ( 1.0 - f0 ) * pow( 1.0 - clamp( dot( n, v ), 0.0, 1.0 ), 5.0 );
}
// ---- end of the photo environment light ----

/**  Same normal-offset lookup as PillarHall; the offset is in world units, so it follows this scene's much smaller
 * shadow box automatically.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
}
/**  Shadow factor from the shadow map at a world position.
 *
 * @param world  The world position. (in)
 * @param n      Its normal (lifts the lookup off the surface). (in)
 * @param ndl    N dot L there (scales the bias). (in)
 *
 * @return
 *   1 for lit, 0 for shadowed (filtered in between).
 **/
float shadowAt( vec3 world, vec3 n, float ndl )
{
    float lift = ( 2.0 * shadowExtent * shadowTexel ) * 2.2 / max( ndl, 0.15 );
    vec4  lp = lightM * vec4( world + n * lift, 1.0 );
    vec3  proj = lp.xyz / lp.w * 0.5 + 0.5;
    if ( proj.z > 1.0 )
        return 1.0;
    float bias = 0.0006 + 0.0030 * ( 1.0 - ndl );
    float s = 0.0;
    float r = shadowTexel * 1.6;
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
            s += texture( texShadow,
                          vec3( proj.xy + vec2( float( x ), float( y ) ) * r, proj.z - bias ) );
    return s / 9.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    // Depth pass: nothing to shade, and sampling texShadow here would read the
    // texture currently being rendered into.
    if ( shadowPass > 0.5 )
    {
        fragColor = vec4( 0.0 );
        return;
    }

    vec3 n = normalize( vNormal );
    vec3 V = normalize( vView );
    vec3 L = normalize( lightDir );

    vec3 col;

    if ( dot( n, V ) > 0.0 )
    {
        // --- outer shell: dark, mineral, with the photo as its environment ---
        float diff = max( dot( n, L ), 0.0 );
        float wrap = 0.5 + 0.5 * dot( n, L );

        // Shards now cast onto each other: a plate lifting off the shell throws
        // its shadow across the ones still in place, which is what finally
        // makes the surface read as a solid crust rather than as a mosaic.
        float shadow = shadowAt( vWorld, n, diff );

        vec3 rock = mix( vec3( 0.16, 0.17, 0.21 ), vec3( 0.36, 0.31, 0.27 ), vEdge );
        col = rock * ( 0.30 + 0.95 * diff * shadow + 0.55 * wrap * wrap );

        // Cool counter-light, so the shards facing away are still solid objects
        // and not black holes with glowing edges.
        col += rock * vec3( 0.45, 0.58, 0.95 )
               * max( dot( n, normalize( vec3( -0.6, -0.3, -0.7 ) ) ), 0.0 ) * 0.55;

        vec3 R = reflect( -V, n );
        vec2 env_uv = vec2( atan( R.x, R.z ) / 6.2831853 + 0.5,
                            clamp( R.y * 0.5 + 0.5, 0.0, 1.0 ) );
        // Both photos, cross-faded like img(): tex0 alone jumped at the end of every photo fade (27.11.2026).
        vec3 env = envPhoto( fract( env_uv ), 0.0 );
        if ( envP > 0.0 )
        {
            // The photo environment (patch_env3d.py): no seam, both photos; an explicit mip, since this
            // branch depends on the pixel (no screen-space derivatives here).  And its diffuse light.
            env = envPhoto( envUV( R ), 2.5 );
            col += rock * envDiffuse( n ) * ( 0.5 * envP );
        }
        float fres = pow( 1.0 - clamp( dot( n, V ), 0.0, 1.0 ), 4.0 );
        col = mix( col, env * 0.55, fres * 0.45 );

        vec3 H = normalize( L + V );
        col += vec3( 0.9, 0.92, 1.0 ) * pow( max( dot( n, H ), 0.0 ), 70.0 )
               * shadow * ( 0.6 + 1.8 * audioHigh );

        // A shard that has flown glows along its underside — the heat it took
        // with it.  This is what ties the flying pieces to the core.
        // Only the shards that really travelled carry heat.  A gentle exponent
        // here lights every plate at rest and the shell turns into a disco
        // ball; the steep one keeps the glow as a signal that something moved.
        vec3 hot = palTint( mix( vec3( 1.0, 0.32, 0.05 ), vec3( 1.0, 0.78, 0.25 ), vEdge ), 0.08 * vEdge, 0.18 );
        col += hot * pow( vShard, 3.0 ) * ( 0.25 + 0.7 * glowP )
               * ( 0.5 + 0.9 * audioKick );
    }
    else
    {
        // --- inside: molten, seen through the gaps the shards left behind ---
        float band = 0.5 + 0.5 * sin( vUV.y * 42.0 + time * 0.6 + vUV.x * 9.0 );
        vec3  magma = palTint( mix( vec3( 1.0, 0.22, 0.03 ), vec3( 1.0, 0.85, 0.35 ),
                                    band * ( 0.35 + 0.5 * audioLevel ) ),
                               0.08, 0.18 );
        col = magma * ( 0.35 + 0.8 * glowP ) * ( 0.4 + 1.0 * audioSubBass );

        // A shard's own back face only glows once it has actually flown; at
        // rest the inside of the shell is cooling crust, and lighting all of it
        // would leave the ball orange even while it is closed.
        col *= 0.30 + 1.1 * vShard;

        // Darken toward grazing angles so the core still has a shape.
        col *= 0.45 + 0.55 * abs( dot( n, V ) );
        col += vec3( 1.0, 0.55, 0.15 ) * audioKick * vShard * 0.8;
    }

    // Bounded hue nudge — the fire has to stay fire.
    float hr = 0.08 * sin( audioChromaHue );
    col.rb = mat2( cos( hr ), -sin( hr ), sin( hr ), cos( hr ) ) * col.rb;

    col *= 1.0 + 0.22 * audioBeat + 0.20 * audioAmbient;
    col = col / ( 1.0 + col * 0.26 );
    fragColor = vec4( col, interpolation );
}
