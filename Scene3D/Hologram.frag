#version 330 core
/*****************************************************************************\
 *                              Hologram.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  GEOM="MESH" FAMILY: any loaded model re-read as a sci-fi holotable projection -- wireframe over a see-through
 *  fill, scanlines, edge glow and signal dropouts.
 *
 *  This family deliberately ships NO assets of its own: it is pointed at the ships and stations already in Models/,
 *  so every existing mesh gets a second, completely different look for free (the model= config attribute picks
 *  which).
 *
 *  TRANSPARENCY WITHOUT BLENDING. geom="mesh" draws opaque with GL_BLEND off
 *  (see Scene3DShader::draw()), so a hologram cannot simply be given a low
 *  alpha. Instead the fill is DITHERED: an ordered screen-space threshold
 *  discards most fill fragments and keeps the wire, scanlines and rim. That
 *  gives real see-through -- discarded fragments never write depth, so the
 *  backdrop behind genuinely shows through -- and it stays correct whatever
 *  order the mesh and the sky shell happen to be drawn in.
 *    audioKick    -> dropout glitch (geometry stage) + a brightness surge
 *    audioSwell   -> overall projection strength
 *    audioAdvance -> scanline travel, turntable rate (geometry stage)
 *
 *  Per-instance: sizeP, spinP (turntable rate), tintP (projection hue,
 *                radians -- 0 is valid, so it has no "unset" fallback),
 *                scanP (scanline density).
 *  Per-activation variety: hueP float palette offset (0..6.28).
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform float time;         ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                            ///< backwards).
uniform float audioKick;    ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;   ///< Slow loudness envelope, 0..1 (seconds).

uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform float tintP; ///< Tint knob, 0..1.
uniform float scanP; ///< Scan knob: scanline density, 0.8..1.9.

in vec2  vUV;       ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal;   ///< Surface normal (from the vertex stage).
in vec3  vPos;      ///< Position (from the vertex stage).
in vec3  vLocalPos; ///< Object-space position (from the vertex stage).
in vec3  vBary;     ///< Bary (from the vertex stage).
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
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec4 K = vec4( 1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0 );
    vec3 p = abs( fract( c.xxx + K.xyz ) * 6.0 - K.www );
    return c.z * mix( K.xxx, clamp( p - K.xxx, 0.0, 1.0 ), c.y );
}
/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash13( vec3 p )
{
    p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
    p *= 17.0;
    return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
/**  Smooth 3D value noise, 0..1.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise3( vec3 x )
{
    ivec3 i = ivec3( floor( x ) ); // whole numbers: a corner is the same number seen from every cell round it
    vec3  f = fract( x );
    f = f * f * ( 3.0 - 2.0 * f );
    float n000 = hash13( vec3( i + ivec3( 0, 0, 0 ) ) ), n100 = hash13( vec3( i + ivec3( 1, 0, 0 ) ) );
    float n010 = hash13( vec3( i + ivec3( 0, 1, 0 ) ) ), n110 = hash13( vec3( i + ivec3( 1, 1, 0 ) ) );
    float n001 = hash13( vec3( i + ivec3( 0, 0, 1 ) ) ), n101 = hash13( vec3( i + ivec3( 1, 0, 1 ) ) );
    float n011 = hash13( vec3( i + ivec3( 0, 1, 1 ) ) ), n111 = hash13( vec3( i + ivec3( 1, 1, 1 ) ) );
    return mix( mix( mix( n000, n100, f.x ), mix( n010, n110, f.x ), f.y ),
                mix( mix( n001, n101, f.x ), mix( n011, n111, f.x ), f.y ), f.z );
}

/**  4x4 ordered (Bayer) threshold.
 *
 * @param p  The pixel coordinate. (in)
 *
 * @return
 *   The threshold, 0..1.
 *
 * An ordered pattern beats a random one here: white noise makes the fill crawl and sparkle between frames, while a
 * fixed screen-space matrix holds still, so the hologram reads as a steady mesh of dots rather than television static.
 **/
float bayer4( vec2 p )
{
    int x = int( mod( p.x, 4.0 ) ), y = int( mod( p.y, 4.0 ) );
    int i = x + y * 4;
    int m[16] = int[16]( 0, 8, 2, 10,
                         12, 4, 14, 6,
                         3, 11, 1, 9,
                         15, 7, 13, 5 );
    return ( float( m[i] ) + 0.5 ) / 16.0;
}

// ---- Sky shell: the holotable's room. Near-black, with a cold pool of
// light on the deck below the projection and a faint tech grid, so the
// hologram has somewhere to stand. ----
/**  The sky colour for a direction.
 *
 * @param dir   The view direction. (in)
 * @param tint  Tint of the light. (in)
 *
 * @return
 *   The sky colour (RGB).
 **/
vec3 renderSky( vec3 dir, vec3 tint )
{
    vec3 col = vec3( 0.008, 0.010, 0.016 ) * ( 1.0 - dir.y * 0.4 );
    if ( dir.y < -0.02 )
    {
        float t = -1.0 / dir.y;
        vec2  g = dir.xz * t;
        vec2  cell = abs( fract( g * 0.5 ) - 0.5 );
        float line = 1.0 - smoothstep( 0.0, 0.06, min( cell.x, cell.y ) );
        float fade = exp( -t * 0.09 );
        col += tint * line * fade * 0.22;
        col += tint * 0.10 * pow( max( 1.0 - t * 0.06, 0.0 ), 2.0 ) * ( 0.6 + 0.5 * audioSwell );
    }
    col += vec3( 0.6, 0.7, 0.8 ) * step( 0.9985, hash13( floor( dir * 300.0 ) ) ) * 0.25;
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec3 tint = hsv2rgb( vec3( tintP / 6.2831853, 0.62, 1.0 ) );

    if ( vBg > 0.5 )
    {
        fragColor = vec4( renderSky( normalize( vPos ), tint ), 1.0 );
        return;
    }

    float hue = ( hueP > 0.01 ? hueP : 0.0 );
    float sc = ( scanP > 0.01 ? scanP : 1.0 );

    vec3 n = normalize( vNormal );
    vec3 view_dir = normalize( -vPos );

    // Silhouette glow: a projection is brightest where the surface turns
    // away, because that is where the most of it lies along the sight line.
    // Sharpened hard. At 2.2 this reads as a silhouette on a smooth hull and
    // as a full-surface wash on a detailed one, because a finely modelled hull
    // presents grazing micro-facets everywhere -- which is exactly how the
    // projection filled in solid once the models gained detail.
    float fresnel = pow( 1.0 - max( dot( n, view_dir ), 0.0 ), 4.5 );

    // Wireframe: distance to the nearest triangle edge, in a width that
    // stays constant on screen thanks to the derivative.
    //
    // Gated on triangle SIZE. These meshes carry ~20k triangles, so on
    // screen most are around a pixel across -- and then every pixel is
    // "near an edge", the wire covers the whole surface, and the hologram
    // comes out a solid blob. fwidth(d) is large exactly when the triangle
    // is small, so fading the wire out as fwidth grows draws it only where
    // a triangle is actually big enough to read as a wire. That makes the
    // effect self-adjusting across meshes of very different density instead
    // of needing a hand-tuned constant per model.
    float d = min( min( vBary.x, vBary.y ), vBary.z );
    float fw = fwidth( d );
    float wire = ( 1.0 - smoothstep( 0.0, fw * 1.6, d ) ) * smoothstep( 0.30, 0.09, fw );

    // ...but on a DENSE mesh that gate is always shut, and then there is no
    // structure at all. These models were 14k faces when the wire was written;
    // rebuilding them at 150k left every triangle sub-pixel, the wire drew
    // nothing, and the projection rendered as an opaque lump you could not
    // identify. So the structure also comes from a lattice in OBJECT space,
    // whose spacing is a property of the model's own coordinates and therefore
    // says the same thing however finely the model happens to be tessellated.
    vec3 lp = vLocalPos * ( 13.0 * sc );
    vec3 cell = abs( fract( lp ) - 0.5 );
    vec3 lw = fwidth( lp ) * 1.2;
    vec3 line = vec3( 1.0 ) - smoothstep( vec3( 0.0 ), lw, cell );
    // Only where two of the three planes nearly meet, so it reads as a grid
    // drawn ON the surface rather than as three overlapping stripe sets.
    float lattice = clamp( max( max( line.x, line.y ), line.z ), 0.0, 1.0 )
                    * smoothstep( 0.9, 0.4, max( max( lw.x, lw.y ), lw.z ) );

    // Scanlines travelling up the object in OBJECT space, so they climb the
    // model itself rather than sliding across the screen.
    float scan = 0.5 + 0.5 * sin( ( vLocalPos.y * 90.0 * sc ) - time * 3.0 - audioAdvance * 1.5 );
    scan = pow( scan, 3.0 );

    // A slow bright sweep, like the projector refreshing a slice at a time.
    float sweep = fract( vLocalPos.y * 0.9 - time * 0.14 - audioAdvance * 0.08 );
    float sweep_band = smoothstep( 0.0, 0.03, sweep ) * ( 1.0 - smoothstep( 0.03, 0.10, sweep ) );

    // How solid this fragment is. Everything above is a reason to KEEP a
    // fragment; the dither below decides which of the weak ones survive.
    // Deliberately small numbers: the dither can only make the projection
    // see-through if most fragments land BELOW the threshold. Summing terms
    // that each look reasonable on their own pushed alpha over 1 across the
    // whole surface, nothing was discarded, and the hologram rendered as a
    // solid glowing lump.
    float alpha = 0.04                 // faint body fill, so the volume reads
                  + wire * 0.85        // triangle edges, on a mesh coarse enough to have them
                  + lattice * 0.70     // object-space grid: the structure on dense meshes
                  + fresnel * 0.30     // silhouette
                  + scan * 0.10        // scanline banding
                  + sweep_band * 0.60; // refresh sweep
    // Thin where the surface faces us square on. A projection has no
    // substance of its own: what you see is how much of it lies along the
    // sight line, so a face-on panel should be nearly absent and only the
    // turning-away parts should hold. Without this the flat sides of a boxy
    // hull fill in and the whole thing reads as a painted solid.
    alpha *= mix( 0.38, 1.0, sqrt( fresnel ) );
    alpha *= ( 0.70 + 0.30 * audioSwell + 0.40 * audioKick );

    // Interference: horizontal noise bands that thin the projection out.
    float interf = valueNoise3( vec3( vLocalPos.y * 40.0, time * 2.2, 0.0 ) );
    alpha *= mix( 0.55, 1.0, smoothstep( 0.25, 0.6, interf ) );

    if ( alpha < bayer4( gl_FragCoord.xy ) )
        discard;

    // Colour: the tint everywhere, pushed toward white at the brightest
    // features so the wire and sweep read as overdriven rather than just
    // more saturated.
    float hot = clamp( wire * 0.8 + lattice * 0.7 + sweep_band * 0.9 + fresnel * 0.4, 0.0, 1.0 );
    vec3  col = mix( tint, vec3( 1.0 ), hot * 0.55 );
    col *= 0.55 + 1.25 * clamp( alpha, 0.0, 1.4 );
    col += tint * fresnel * ( 0.4 + 0.7 * audioSwell );

    if ( hue > 0.001 )
        col = hueRot( col, 0.12 * sin( hue ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
