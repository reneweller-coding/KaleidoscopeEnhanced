#version 330 core
/*****************************************************************************\
 *                              ArchimedeanCageLights.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ARCHIMEDEAN CAGE LIGHTS: Archimedean solids -- the cuboctahedron, the icosidodecahedron -- as cages of light
 *  strung along the line of flight and all around it; as the eye comes near, a cage opens, its edges withdrawing
 *  toward their middles until only short bars float in a ring, and the eye passes through.
 *
 *  Each solid is folded by its mirror group onto half of one edge (the cube's group for the cuboctahedron, the
 *  icosahedron's for the other); opening trims that half edge from the corner end.  One colour family from the
 *  photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section turns the cages into the other solid, over six seconds
 *    audioSwell         -> the cages open wider (on top of the opening as the eye approaches)
 *    audioAdvance       -> the flight and the cages' turning (integrated)
 *    audioKick          -> the corners flash (light)
 *
 *  Knobs: barP (the bars' thickness), spaceP (the cages' spacing), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float barP;   ///< Bar knob: the bars' thickness, 0..1.
uniform float spaceP; ///< Space class knob of the 3D chain, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

/**  The distance to a segment.
 *
 * @param x  The point. (in)
 * @param a  One end. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec3 x, vec3 a, vec3 b )
{
    vec3 ab = b - a;
    return length( x - a - ab * clamp( dot( x - a, ab ) / dot( ab, ab ), 0.0, 1.0 ) );
}

/**  The cuboctahedron's edges (corners (+-1,+-1,0) and permutations, scaled to radius 1.618): fold by the cube's
 * mirrors (sort x >= y >= z >= 0), then the half edge from the corner (1,1,0) to the edge's middle (1,.5,.5).
 *
 * @param x     The point. (in)
 * @param open  How far the edge has withdrawn from its corner, 0..1. (in)
 *
 * @return
 *   The distance to the nearest edge, and (y) to the nearest corner.
 **/
vec2 cuboctaEdges( vec3 x, float open )
{
    x = abs( x ) / 1.1441;
    if ( x.x < x.y )
        x.xy = x.yx;
    if ( x.x < x.z )
        x.xz = x.zx;
    if ( x.y < x.z )
        x.yz = x.zy;
    const vec3 V = vec3( 1.0, 1.0, 0.0 ), M = vec3( 1.0, 0.5, 0.5 );
    return vec2( segD( x, mix( V, M, open ), M ), length( x - V ) ) * 1.1441;
}

/**  The icosidodecahedron's edges (corners at radius phi): fold by the icosahedral mirrors, then the half edge from
 * the corner (0,0,phi) to the edge's middle.
 *
 * @param x     The point. (in)
 * @param open  How far the edge has withdrawn from its corner, 0..1. (in)
 *
 * @return
 *   The distance to the nearest edge, and (y) to the nearest corner.
 **/
vec2 icosidodecaEdges( vec3 x, float open )
{
    const vec3 r2 = vec3( -0.809017, -0.5, 0.309017 );
    for ( int k = 0; k < 6; ++k )
    {
        x.xy = abs( x.xy );
        x -= 2.0 * min( dot( x, r2 ), 0.0 ) * r2;
    }
    const vec3 V = vec3( 0.0, 0.0, 1.618034 ), M = vec3( 0.4045085, 0.25, 1.4635255 );
    return vec2( segD( x, mix( V, M, open ), M ), length( x - V ) );
}

/**  A rotation about an axis.
 *
 * @param ax  The unit axis. (in)
 * @param a   The angle. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat3 axisRot( vec3 ax, float a )
{
    float c = cos( a ), s = sin( a );
    return mat3(
        c + ax.x * ax.x * ( 1.0 - c ), ax.y * ax.x * ( 1.0 - c ) + ax.z * s, ax.z * ax.x * ( 1.0 - c ) - ax.y * s,
        ax.x * ax.y * ( 1.0 - c ) - ax.z * s, c + ax.y * ax.y * ( 1.0 - c ), ax.z * ax.y * ( 1.0 - c ) + ax.x * s,
        ax.x * ax.z * ( 1.0 - c ) + ax.y * s, ax.y * ax.z * ( 1.0 - c ) - ax.x * s, c + ax.z * ax.z * ( 1.0 - c ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float cell = 5.0 + 2.0 * clamp( spaceP, 0.0, 1.0 );
    float kind = mix( mod( max( audioSectionPrev, 0.0 ), 2.0 ), mod( max( audioSectionId, 0.0 ), 2.0 ),
                      smoothstep( 0.0, 6.0, audioSectionAge ) );
    float bar = 0.03 + 0.03 * clamp( barP, 0.0, 1.0 );
    float swell_open = 0.45 * clamp( audioSwell, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float fly = 0.45 * sceneTime + 2.0 * audioAdvance;
    float spin = 0.04 * sceneTime + 0.25 * audioAdvance;
    vec3  ro = vec3( 0.25 * sin( 0.05 * fly ), 0.2 * cos( 0.04 * fly ), fly ); // through the cages' centres
    vec3  rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.25 * sin( 0.022 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.18 * sin( 0.018 * sceneTime + 1.0 ) ) * rd.yz;
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 100; ++i )
    {
        vec3  x = ro + rd * t;
        vec3  cid = floor( x / cell + 0.5 );
        vec3  q0 = x - cid * cell;
        float hc = fract( sin( dot( cid, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        // a cage opens as the eye comes near it
        float near = 1.0 - smoothstep( 0.6 * cell, 1.6 * cell, length( cid * cell - ro ) );
        float open = clamp( 0.85 * near + swell_open, 0.0, 0.92 );
        vec3  q = axisRot( normalize( fract( hc * vec3( 3.1, 5.7, 7.3 ) ) - 0.5 + vec3( 0.0, 0.0, 0.01 ) ),
                           spin * ( 0.5 + hc ) + 6.2831853 * hc )
                  * q0;
        float sc = 1.3;
        vec2  d_a = cuboctaEdges( q / sc, open ) * sc;
        vec2  d_b = icosidodecaEdges( q / sc, open ) * sc;
        // the two solids cross-fade in light (a blend of their distances would show neither)
        float de = min( d_a.x, d_b.x ) - bar;
        float g = ( 1.0 - kind ) / ( 1.0 + pow( max( d_a.x - bar, 0.0 ) * 28.0, 2.0 ) )
                  + kind / ( 1.0 + pow( max( d_b.x - bar, 0.0 ) * 28.0, 2.0 ) );
        float gv = ( ( 1.0 - kind ) * exp( -pow( d_a.y / ( 4.0 * bar ), 2.0 ) )
                     + kind * exp( -pow( d_b.y / ( 4.0 * bar ), 2.0 ) ) )
                   * ( 1.0 - open ) * ( 0.3 + 2.0 * kick );
        float fade = exp( -0.07 * t ) * smoothstep( 0.05, 0.5, t );
        col += ( famLight( fh, 0.2 + 0.6 * hc, 0.15 ) * g + famLight( fh, 0.6, 0.6 ) * gv ) * fade * 0.08;
        vec3 wall = ( 0.5 * cell - abs( q0 ) ) / max( abs( rd ), 1e-3 );
        t += clamp( 0.6 * de, 0.02, max( min( wall.x, min( wall.y, wall.z ) ), 0.0 ) + 0.03 );
        if ( t > 45.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
