#version 330 core
/*****************************************************************************\
 *                              LichtenbergAcrylicBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LICHTENBERG ACRYLIC BLOOM: Lichtenberg figures branching through a block of acrylic from all sides: glowing
 *  dendrites, each fork leaning its own way, grow inward from the block's edges and from points within it, finer
 *  and finer toward their tips, deeper ones dimmer; as the music swells they reach further, and each onset sends a
 *  glow running through the twigs.
 *
 *  A dendrite is drawn by repeated folding: measure the branch, step to its tip, mirror the sides, then turn and
 *  shorten by amounts taken from the branch's own number (the path of left and right turns that leads to it), so
 *  every fork differs; the levels beyond the growth fade.  The glow is shades of one colour family from the photo
 *  with a white core.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> how far the dendrites have grown (their deepest level)
 *    audioOnset   -> a glow runs through the twigs (light)
 *    audioAdvance -> the dendrites sway slowly (integrated)
 *
 *  Knobs: treeP (the trees' size), forkP (how wide the forks open), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.

uniform float treeP; ///< Tree knob: the trees' size, 0..1.
uniform float forkP; ///< Fork knob: how wide the forks open, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
}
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/**  The distance from a point to a segment.
 *
 * @param p  The point. (in)
 * @param a  The segment's start. (in)
 * @param b  The segment's end. (in)
 *
 * @return
 *   The distance.
 **/
float segD( vec2 p, vec2 a, vec2 b )
{
    vec2 ab = b - a, ap = p - a;
    return length( ap - ab * clamp( dot( ap, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 ) );
}

/**  A dendrite: the distance to its branches and how deep the nearest lies.
 *
 * @param q     The place, the root at 0 and the trunk along +y. (in)
 * @param L     The trunk's length. (in)
 * @param seed  The dendrite's own number. (in)
 * @param grow  How many levels have grown (fractional: the last fades in). (in)
 * @param fork  How wide the forks open. (in)
 *
 * @return
 *   x the distance, y the nearest branch's depth (0 trunk .. 1 twig).
 **/
vec2 dendrite( vec2 q, float L, float seed, float grow, float fork )
{
    float d = segD( q, vec2( 0.0 ), vec2( 0.0, L ) );
    float depth = 0.0;
    float id = 1.0;
    for ( int i = 1; i <= 8; ++i )
    {
        float fi = float( i );
        float vis = clamp( grow - fi + 1.0, 0.0, 1.0 );
        if ( vis <= 0.0 )
            break;
        q.y -= L;
        float side = q.x < 0.0 ? 0.0 : 1.0;
        q.x = abs( q.x );
        id = mod( id * 2.0 + side, 4096.0 );
        float h = fract( sin( id * 12.9898 + seed * 78.233 ) * 43758.5453 );
        q = rot2( -( 0.2 + fork * ( 0.3 + 0.5 * h ) ) ) * q; // (rot2(a) turns by -a: the branch leans out)
        L *= 0.6 + 0.22 * fract( h * 7.1 );
        float di = segD( q, vec2( 0.0 ), vec2( 0.0, L * vis ) ) + ( 1.0 - vis ) * 0.01; // a growing branch brightens in
        if ( di < d )
        {
            d = di;
            depth = fi / 8.0;
        }
    }
    return vec2( d, depth );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float L0 = 0.13 + 0.06 * clamp( treeP, 0.0, 1.0 );
    float fork = 0.5 + 0.5 * clamp( forkP, 0.0, 1.0 );
    float grow = 3.0 + 5.0 * clamp( audioSwell, 0.0, 1.0 );
    float sway = 0.01 * sceneTime + 0.04 * audioAdvance;
    float flash = clamp( audioOnset, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.45 ) * 0.02;
    for ( int t = 0; t < 7; ++t )
    {
        float ft = float( t );
        // roots round the block's edges, pointing inward; the last ones deeper inside and dimmer
        float ang = 6.2831853 * ft / 5.0 + 0.3 * sin( sway + ft );
        vec2 root = t < 5 ? vec2( 1.05 * cos( ang ), 0.62 * sin( ang ) ) : vec2( 0.35 * ( ft - 5.5 ), 0.1 * sin( ft ) );
        vec2  dir = t < 5 ? -normalize( root ) : vec2( sin( 1.7 * ft + sway ), cos( 1.7 * ft + sway ) );
        float sc = t < 5 ? 1.0 : 0.6;
        vec2  rel = p - root;
        vec2  q = vec2( dot( rel, vec2( dir.y, -dir.x ) ), dot( rel, dir ) );
        vec2  dd = dendrite( q, L0 * sc, ft, grow, fork );
        float lw = ( 0.0012 + 0.002 * ( 1.0 - dd.y ) ) * sc;
        float core = exp( -pow( dd.x / lw, 2.0 ) );
        float halo = exp( -dd.x / ( 6.0 * lw ) ) * 0.25;
        float dim = t < 5 ? 1.0 : 0.55;
        col += mix( famLight( fh, 0.3 + 0.4 * dd.y, 0.4 ), vec3( 1.0 ), 0.4 * core ) * ( core + halo ) * dim
               * ( 0.7 + 0.8 * flash * dd.y );
    }
    finish( famExpose( col, 2.75, 0.80, 0.03, fh ) );
}
