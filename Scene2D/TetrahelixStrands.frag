#version 330 core
/*****************************************************************************\
 *                              TetrahelixStrands.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TETRAHELIX STRANDS: Boerdijk-Coxeter helices -- tetrahedra stacked face to face into a twisted column -- drawn
 *  only by their edges of light, many of them side by side, the whole bundle winding about itself; the eye flies
 *  along between them.
 *
 *  A helix's vertices sit at n times the angle arccos(-2/3) round its axis and n times 1/sqrt(10) along it, each
 *  joined to the next three, every edge of length one.  One colour family from the photo, a shade per strand.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the bundle's winding swells and eases with the chord changes (a bounded wave of twist),
 *    and
 *                        every strand turns on its own axis
 *    audioAdvance     -> the flight (integrated)
 *    audioSwell       -> the edges' glow widens
 *    audioKick        -> the vertices flash (light)
 *
 *  Knobs: spacingP (how far apart the strands stand), edgeP (the edges' thickness), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float spacingP; ///< Spacing knob: how far apart the strands stand, 0..1.
uniform float edgeP;    ///< Edge knob: the edges' thickness, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A vertex of the Boerdijk-Coxeter helix.
 *
 * @param n     The vertex number. (in)
 * @param hand  +1 or -1: the helix' hand. (in)
 *
 * @return
 *   The vertex.
 **/
vec3 bcVertex( float n, float hand )
{
    const float TH = 2.3005240, R = 0.5196152, H = 0.3162278;
    return vec3( R * cos( hand * n * TH ), R * sin( hand * n * TH ), n * H );
}

/**  The distance to the helix' edges and to its vertices.
 *
 * @param q     The point in the strand's frame (axis z). (in)
 * @param hand  The hand. (in)
 *
 * @return
 *   x: the nearest edge, y: the nearest vertex.
 **/
vec2 tetrahelix( vec3 q, float hand )
{
    const float H = 0.3162278;
    float       n0 = floor( q.z / H );
    float       de = 1e9, dv = 1e9;
    for ( int k = -3; k <= 1; ++k )
    {
        float n = n0 + float( k );
        vec3  a = bcVertex( n, hand );
        dv = min( dv, length( q - a ) );
        de = min( de, min( segD( q, a, bcVertex( n + 1.0, hand ) ),
                           min( segD( q, a, bcVertex( n + 2.0, hand ) ), segD( q, a, bcVertex( n + 3.0, hand ) ) ) ) );
    }
    return vec2( de, dv );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float SP = 2.6 + 1.2 * clamp( spacingP, 0.0, 1.0 );
    float h = max( audioHarmAdvance, 0.0 );
    float wave = 0.35 * sin( 0.8 * h ) + 0.2 * sin( 0.33 * h + 1.0 );
    float edge = ( 0.018 + 0.016 * clamp( edgeP, 0.0, 1.0 ) ) * ( 0.85 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float fly = 0.35 * sceneTime + 1.5 * audioAdvance;
    vec3  ro = vec3( 0.3 * sin( 0.05 * fly ), 0.25 * cos( 0.04 * fly ), fly ); // between four strands
    vec3  rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.3 * sin( 0.023 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.22 * sin( 0.019 * sceneTime + 2.0 ) ) * rd.yz;
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 96; ++i )
    {
        vec3 x = ro + rd * t;
        // the bundle winds about the line of flight's mean axis
        vec2  xy = rot2( 0.03 * x.z + wave * sin( 0.12 * x.z ) ) * x.xy;
        vec2  cid = floor( xy / SP );
        vec2  qc = xy - ( cid + 0.5 ) * SP;
        float hc = fract( sin( dot( cid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        float hand = hc < 0.5 ? 1.0 : -1.0;
        vec3  q = vec3( rot2( 6.2831853 * hc + 0.6 * wave * ( hc - 0.5 ) * 4.0 ) * qc, x.z + 7.0 * hc );
        vec2  d = tetrahelix( q, hand );
        float de = d.x - edge;
        float ge = 1.0 / ( 1.0 + pow( max( de, 0.0 ) * 32.0, 2.0 ) );
        float gv = exp( -pow( d.y / ( 3.0 * edge ), 2.0 ) ) * ( 0.4 + 2.0 * kick );
        float fade = exp( -0.08 * t ) * smoothstep( 0.05, 0.5, t );
        col += ( famLight( fh, 0.15 + 0.7 * hc, 0.15 ) * ge + famLight( fh, 0.5, 0.6 ) * gv ) * fade * 0.075;
        float wall = ( 0.5 * SP - max( abs( qc.x ), abs( qc.y ) ) ) / max( length( rd.xy ), 1e-3 );
        t += clamp( 0.6 * min( de, d.y ), 0.02, max( wall, 0.0 ) + 0.03 );
        if ( t > 36.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
