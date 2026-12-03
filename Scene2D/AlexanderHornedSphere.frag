#version 330 core
/*****************************************************************************\
 *                              AlexanderHornedSphere.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ALEXANDER HORNED SPHERE: a tree of linked rings in the manner of Alexander's horned sphere -- every ring holds
 *  two smaller rings hooked through its body, each of those holds two more, turned a quarter, and so on: the
 *  linking that never comes undone and makes the space round the horned sphere so strange.
 *
 *  With every change of harmony a new generation of rings grows from the tips, up to six; then they withdraw one by
 *  one.  The tree turns slowly; the photo lies on the rings.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony grows (or withdraws) a generation, gliding
 *    audioPhase      -> the tree turns (integrated)
 *    audioKick       -> the newest rings flash (light)
 *
 *  Knobs: shrinkP (how much smaller each generation), tubeP (the rings' thickness), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float shrinkP; ///< Shrink knob: how much smaller each generation, 0..1.
uniform float tubeP;   ///< Tube knob: the rings' thickness, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

float gLvl = 0.0;         ///< the generation hit
vec3  gLoc = vec3( 0.0 ); ///< the hit in that ring's frame

/**  The tree's distance: a ring of radius 1 in the frame's xy-plane, its two children hooked through it at (+-1, 0,
 * 0) in the xz-plane, scaled by s and turned a quarter within their own plane.
 *
 * @param x       The point. (in)
 * @param levels  The generations grown (fractional: the newest grows in). (in)
 * @param s       The shrink per generation. (in)
 * @param tube    The rings' relative thickness. (in)
 *
 * @return
 *   The distance estimate (sets gLvl, gLoc).
 **/
float treeD( vec3 x, float levels, float s, float tube )
{
    vec3  q = x;
    float sc = 1.0, d = 1e9;
    for ( int i = 0; i < 7; ++i )
    {
        float fi = float( i );
        float grow = clamp( levels - fi, 0.0, 1.0 );
        if ( grow <= 0.0 )
            break;
        float dr = ( length( vec2( length( q.xy ) - 1.0, q.z ) ) - tube * grow ) * sc;
        if ( dr < d )
        {
            d = dr;
            gLvl = fi;
            gLoc = q;
        }
        q.x = abs( q.x ); // the two children, mirror images
        q -= vec3( 1.0, 0.0, 0.0 );
        q = vec3( -q.z, q.x, -q.y ); // into the child's frame: its ring in our xz-plane,
                                     // turned a quarter so its own children spread in z
        q /= s;
        sc *= s;
    }
    return d;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float s = 0.4 + 0.1 * clamp( shrinkP, 0.0, 1.0 );
    float tube = 0.07 + 0.06 * clamp( tubeP, 0.0, 1.0 );
    // the generations: up by one per change of harmony to six, then down again (gliding)
    float h = max( audioHarmAdvance, 0.0 );
    float hs = floor( h ) + smoothstep( 0.2, 0.8, fract( h ) );
    float levels = 2.0 + 4.0 - abs( mod( hs, 8.0 ) - 4.0 );
    float spin = 0.04 * sceneTime + 0.01 * audioPhase;
    float ya = 0.035 * sceneTime, pa = 0.5 + 0.3 * sin( 0.023 * sceneTime );
    vec3  ro = 3.0 * vec3( cos( pa ) * sin( ya ), sin( pa ), cos( pa ) * cos( ya ) );
    vec3  fw = normalize( -ro ), rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.5 + rt * p.x + up * p.y );
    mat2  R = rot2( spin );
    float t = 0.0;
    bool  hit = false;
    for ( int i = 0; i < 110; ++i )
    {
        vec3 x = ro + rd * t;
        x.xz = R * x.xz;
        float d = treeD( x, levels, s, tube );
        if ( d < 0.0005 * ( 1.0 + t ) )
        {
            hit = true;
            break;
        }
        t += d * 0.8;
        if ( t > 12.0 )
            break;
    }
    vec3 tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3 bg = imgLod( p * 0.3 + 0.5, 3.5 ) * 0.15 + tone * 0.04;
    vec3 col = bg;
    if ( hit )
    {
        vec3 x = ro + rd * t;
        x.xz = R * x.xz;
        float lv = gLvl;
        vec3  lq = gLoc;
        vec2  e = vec2( 0.0012, 0.0 );
        vec3  n = normalize( vec3( treeD( x + e.xyy, levels, s, tube ) - treeD( x - e.xyy, levels, s, tube ),
                                   treeD( x + e.yxy, levels, s, tube ) - treeD( x - e.yxy, levels, s, tube ),
                                   treeD( x + e.yyx, levels, s, tube ) - treeD( x - e.yyx, levels, s, tube ) ) );
        float ang = atan( lq.y, lq.x ), tub = atan( lq.z, length( lq.xy ) - 1.0 );
        vec3  photo = imgLod( mirrorUV( vec2( ang, tub ) / 3.14159265 + vec2( 0.13 * lv, 0.0 ) ), 0.5 );
        vec3  tl = imgPalette( 0.15 + 0.13 * lv + 0.03 * audioPhase );
        float head = abs( dot( n, rd ) );
        float diff = 0.3 + 0.7 * abs( dot( n, normalize( vec3( 0.4, 0.8, 0.3 ) ) ) );
        vec3  c = mix( tl * 1.2, photo * 1.35, 0.45 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.5 * diff + 0.5 * head );
        float newest = 1.0 - smoothstep( 0.0, 1.0, abs( levels - 1.0 - lv ) );
        c += mix( tl, vec3( 1.0 ), 0.5 ) * newest * 0.4 * clamp( audioKick, 0.0, 1.0 );
        col = mix( bg, c, exp( -0.06 * max( t - 3.0, 0.0 ) ) );
    }
    finish( col );
}
