#version 330 core
/*****************************************************************************\
 *                              LaserEtchedCrystalForms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LASER ETCHED CRYSTAL FORMS: floating inside a block of clear glass into which forms have been etched as clouds
 *  of tiny fractured points -- spheres, tori, octahedra and twisted rings, repeated through the block and
 *  surrounding the eye -- the forms slowly changing into one another with the chords while the view drifts between
 *  them.
 *
 *  The points are a skewed jittered lattice; a point shines where it lies in a thin shell round the surface of the
 *  form in its cell; a form changes by cross-fading the two forms' shells.  The block is lit from below, so the
 *  points glow brighter low in each form; their light is warm white, toned by the photo's colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the forms change into one another with the chords (cross-faded)
 *    audioAdvance     -> the view drifts through the block (integrated)
 *    audioSwell       -> the points' glow
 *
 *  Knobs: dotP (the points' spacing), cellP (the forms' spacing), hueP.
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

uniform float dotP;  ///< Dot knob: the points' spacing, 0..1.
uniform float cellP; ///< Cell size knob, 0..1.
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

/**  The distance to an etched form.
 *
 * @param q     The point (the form's centre at 0). (in)
 * @param kind  0 sphere, 1 torus, 2 octahedron, 3 twisted ring. (in)
 *
 * @return
 *   The distance (roughly).
 **/
float formD( vec3 q, float kind )
{
    float k = mod( kind, 4.0 );
    if ( k < 0.5 )
        return length( q ) - 0.28;
    if ( k < 1.5 )
        return length( vec2( length( q.xz ) - 0.26, q.y ) ) - 0.07;
    if ( k < 2.5 )
        return ( abs( q.x ) + abs( q.y ) + abs( q.z ) - 0.36 ) * 0.577;
    float a = atan( q.z, q.x );
    vec2  r = vec2( length( q.xz ) - 0.25, q.y );
    r = rot2( 1.5 * a ) * r;
    return length( max( abs( r ) - vec2( 0.09, 0.03 ), 0.0 ) ) - 0.01;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float D = 0.028 - 0.01 * clamp( dotP, 0.0, 1.0 );
    float L = 0.9 + 0.4 * clamp( cellP, 0.0, 1.0 );
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float fly = 0.08 * sceneTime + 0.3 * audioAdvance;
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  ro = vec3( 0.5 * L + 0.12 * sin( 0.3 * fly ), 0.5 * L + 0.1 * cos( 0.23 * fly ), fly );
    vec3  rd = normalize( vec3( p, 1.2 ) );
    rd.xz = rot2( 0.25 * sin( 0.04 * fly ) ) * rd.xz;
    rd.yz = rot2( 0.2 * sin( 0.03 * fly + 1.0 ) ) * rd.yz;
    const mat3 Skew = mat3( 0.9287, 0.0000, -0.3709, 0.1778, 0.8776, 0.4452, 0.3255, -0.4794, 0.8150 );
    vec3       col = vec3( 0.0 );
    float      t = 0.1;
    for ( int i = 0; i < 120; ++i )
    {
        vec3 x = ro + rd * t;
        // the nearest candidate point of the skewed jittered lattice
        vec3  dc = floor( Skew * x / D );
        float hd = fract( sin( dot( dc, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        vec3  dp = ( ( dc + 0.5 + 0.6 * ( fract( hd * vec3( 3.1, 5.7, 7.3 ) ) - 0.5 ) ) * D ) * Skew;
        float d = length( cross( dp - ro, rd ) );
        vec3  cid = floor( dp / L );
        vec3  q = dp - ( cid + 0.5 ) * L;
        float own = floor( 4.0 * fract( sin( dot( cid, vec3( 7.1, 3.3, 5.9 ) ) ) * 4375.85 ) );
        q.xz = rot2( 6.2831853 * fract( own * 0.37 + 0.1 * dot( cid, vec3( 1.0, 2.0, 3.0 ) ) ) ) * q.xz;
        float s_a = exp( -pow( formD( q, hk + own ) / 0.014, 2.0 ) ),
              s_b = exp( -pow( formD( q, hk + 1.0 + own ) / 0.014, 2.0 ) );
        float shell = ( 1.0 - hm ) * s_a + hm * s_b;
        float below = 0.55 + 0.6 * smoothstep( 0.3, -0.3, q.y ); // lit from below
        float lit = exp( -pow( d / ( 0.16 * D ), 2.0 ) ) * shell * below;
        col += famLight( fh, 0.3 + 0.4 * hd, 0.75 ) * lit * exp( -0.3 * t ) * 0.9;
        t += D * 0.7;
    }
    col = col * glow + famCol( fh, 0.5 ) * 0.015;
    finish( col );
}
