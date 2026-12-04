#version 330 core
/*****************************************************************************\
 *                              ConicSectionDance.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CONIC SECTION DANCE: a space full of unseen double cones, one in every cell, each standing its own way, and
 *  through them a stack of planes; only where a plane cuts a cone does light appear -- circles, ellipses,
 *  parabolas, hyperbolas, each passing into the next as the planes tilt -- and the eye flies through the drifting
 *  figures.
 *
 *  A figure is where both the cone's and the plane's distances vanish, so the light is the length of the two.  The
 *  planes are laid out within each cell, so nothing far away races.  One colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the planes' tilt glides with every chord change: circles stretch to ellipses, open into
 *                        parabolas and hyperbolas
 *    audioSpread      -> how many planes: a broad spectrum packs them closer
 *    audioAdvance     -> the flight and the planes' slow drift through the cones (integrated)
 *    audioSwell       -> the curves' glow widens
 *
 *  Knobs: openP (the cones' opening), lineP (the curves' thickness), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float openP; ///< Open knob: the cones' opening, 0..1.
uniform float lineP; ///< Line knob: the curves' thickness, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2        p = screenP();
    float       fh = famHue();
    const float Cell = 4.0;
    float       h = max( audioHarmAdvance, 0.0 );
    float       tilt = 0.75 + 0.55 * sin( 0.8 * h ) + 0.2 * sin( 0.31 * h + 1.0 );
    float       half_ = 0.35 + 0.25 * clamp( openP, 0.0, 1.0 ); // the cones' half angle
    float       ca = cos( half_ ), sa = sin( half_ );
    float       sp = 0.5 - 0.2 * clamp( audioSpread, 0.0, 1.0 );
    float       width = ( 0.018 + 0.016 * clamp( lineP, 0.0, 1.0 ) ) * ( 0.85 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float       slide = 0.25 * audioAdvance + 0.02 * sceneTime;
    float       fly = 0.3 * sceneTime + 1.3 * audioAdvance;
    vec3        ro = vec3( 0.4 * sin( 0.04 * fly ), 0.35 * cos( 0.035 * fly ), fly );
    vec3        rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.3 * sin( 0.022 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.2 * sin( 0.018 * sceneTime + 1.0 ) ) * rd.yz;
    const mat3 Skew = mat3( 0.9287, 0.0000, -0.3709, 0.1778, 0.8776, 0.4452, 0.3255, -0.4794, 0.8150 );
    vec3       rd_l = Skew * rd;
    vec3       col = vec3( 0.0 );
    float      t = 0.05;
    for ( int i = 0; i < 100; ++i )
    {
        vec3  x = Skew * ( ro + rd * t );
        vec3  cid = floor( x / Cell );
        vec3  q0 = x - ( cid + 0.5 ) * Cell;
        float hc = fract( sin( dot( cid, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        vec3  q = axisRot( normalize( fract( hc * vec3( 3.1, 5.7, 7.3 ) ) - 0.5 + vec3( 0.0, 0.0, 0.01 ) ),
                           6.2831853 * hc )
                  * q0;
        // the double cone round z, apex at the cell's centre
        float dc = ( length( q.xy ) * ca - abs( q.z ) * sa );
        // the planes: normal tilted from the cone's axis by the music, stacked every sp
        vec3  n = vec3( sin( tilt ) * cos( 6.2831853 * hc ), sin( tilt ) * sin( 6.2831853 * hc ), cos( tilt ) );
        float u = dot( q, n ) / sp + slide + hc;
        float dp = abs( u - floor( u + 0.5 ) ) * sp;
        float d = length( vec2( dc, dp ) );
        float reach = smoothstep( 1.9, 1.3, max( abs( q0.x ), max( abs( q0.y ), abs( q0.z ) ) ) );
        float g = exp( -pow( d / width, 2.0 ) ) + 0.1 * width * width / ( width * width + d * d );
        float fade = exp( -0.07 * t ) * smoothstep( 0.05, 0.5, t );
        col += famLight( fh, 0.15 + 0.7 * fract( hc * 3.3 + 0.1 * floor( u + 0.5 ) ),
                         0.2 * exp( -pow( d / width, 2.0 ) ) )
               * g * reach * fade * 0.3;
        vec3 wall = ( 0.5 * Cell - abs( q0 ) ) / max( abs( rd_l ), 1e-3 );
        t += clamp( 0.5 * d, 0.02, max( min( wall.x, min( wall.y, wall.z ) ), 0.0 ) + 0.03 );
        if ( t > 32.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
