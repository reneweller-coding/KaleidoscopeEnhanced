#version 330 core
/*****************************************************************************\
 *                              PhyllotaxisSphereNest.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHYLLOTAXIS SPHERE NEST: spheres of light nested inside each other, each covered with points in the sunflower's
 *  spiral (the spherical Fibonacci lattice), and the eye sinks into the nest without end -- every shell grows
 *  toward it and passes through it while new ones open at the heart, each a fixed factor smaller than the last.
 *
 *  Every shell turns on its own; a ray meets each shell at most twice, and the nearest lattice point to each
 *  meeting is found directly by Keinert's inverse spherical Fibonacci mapping.  One colour family from the photo, a
 *  shade per shell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the spirals lean: each chord change glides a twist that shears the lattice from pole to
 *    pole
 *                        (as if the divergence angle wavered round the golden angle)
 *    audioAdvance     -> the sinking (integrated) and the shells' turning
 *    audioOnset       -> a scattering of points flares up
 *
 *  Knobs: pointP (how many points per shell), sizeP (the points' size), hueP.  Distinct from PhyllotaxisZoom, which
 *  is flat.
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
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.

uniform float pointP; ///< Point knob: how many points per shell, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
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

/**  The fractional part of a product.
 *
 * @param a  One factor. (in)
 * @param b  The other. (in)
 *
 * @return
 *   fract(a b).
 **/
float madfrac( float a, float b )
{
    return a * b - floor( a * b );
}

/**  The nearest point of the spherical Fibonacci lattice of n points (Keinert et al. 2015, inverse mapping).
 *
 * @param p  The unit direction. (in)
 * @param n  The number of points. (in)
 * @param q  Returns the nearest lattice point. (out)
 *
 * @return
 *   The nearest point's index.
 **/
float inverseSF( vec3 p, float n, out vec3 q )
{
    const float Phi = 1.6180339887;
    const float PI = 3.14159265;
    float       m = 1.0 - 1.0 / n;
    float       phi = min( atan( p.y, p.x ), PI );
    float       cos_theta = p.z;
    float k = max( 2.0, floor( log( n * PI * sqrt( 5.0 ) * ( 1.0 - cos_theta * cos_theta ) ) / log( Phi * Phi ) ) );
    float       fk = pow( Phi, k ) / sqrt( 5.0 );
    vec2        F = vec2( floor( fk + 0.5 ), floor( fk * Phi + 0.5 ) );
    vec2        ka = 2.0 * F / n;
    vec2        kb = 2.0 * PI * ( fract( ( F + 1.0 ) * Phi ) - ( Phi - 1.0 ) );
    mat2        i_b = mat2( ka.y, -ka.x, kb.y, -kb.x ) / ( ka.y * kb.x - ka.x * kb.y );
    vec2        c = floor( i_b * vec2( phi, cos_theta - m ) );
    float       best = 8.0, j = 0.0;
    q = vec3( 0.0, 0.0, 1.0 );
    for ( int s = 0; s < 4; ++s )
    {
        vec2  uv = vec2( float( s - 2 * ( s / 2 ) ), float( s / 2 ) );
        float i = clamp( dot( F, uv + c ), 0.0, n - 1.0 );
        float ph = 2.0 * PI * madfrac( i, Phi - 1.0 );
        float ct = m - 2.0 * i / n;
        float st = sqrt( max( 1.0 - ct * ct, 0.0 ) );
        vec3  cand = vec3( cos( ph ) * st, sin( ph ) * st, ct );
        float dd = dot( cand - p, cand - p );
        if ( dd < best )
        {
            best = dd;
            q = cand;
            j = i;
        }
    }
    return j;
}

/**  A shell's light where a ray meets it.
 *
 * @param n      The unit direction from the nest's centre. (in)
 * @param K      The shell's number. (in)
 * @param spin   The shells' turning phase. (in)
 * @param tw     The lattice's twist (pole to pole). (in)
 * @param N      The points per shell. (in)
 * @param dotR   The points' angular radius. (in)
 * @param flare  The onsets' flare. (in)
 *
 * @return
 *   The light (x) and the point's own hash (y).
 **/
vec2 shellLight( vec3 n, float K, float spin, float tw, float N, float dotR, float flare )
{
    float hk = fract( sin( K * 12.9898 ) * 43758.5453 );
    n.xy = rot2( spin * ( 0.5 + hk ) * ( hk < 0.5 ? -1.0 : 1.0 ) + 6.2831853 * hk ) * n.xy;
    n.yz = rot2( 1.3 * hk ) * n.yz;
    n.xy = rot2( tw * n.z ) * n.xy; // the twist: the spirals lean
    vec3  q;
    float j = inverseSF( n, N, q );
    float d = length( n - q );
    float hj = fract( sin( j * 78.233 + K * 37.719 ) * 43758.5453 );
    float g = exp( -pow( d / dotR, 2.0 ) ) + 0.04 * dotR * dotR / ( dotR * dotR + d * d );
    return vec2( g * ( 1.0 + flare * smoothstep( 0.82, 0.97, hj ) ), hj );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float Lam = 0.36; // shell to shell: radius times e^0.36
    float       N = floor( 260.0 + 320.0 * clamp( pointP, 0.0, 1.0 ) );
    float       dotR = ( 0.16 + 0.12 * clamp( sizeP, 0.0, 1.0 ) ) * sqrt( 4.0 * 3.14159265 / N ) * 0.5;
    float       h = max( audioHarmAdvance, 0.0 );
    float       tw = 0.9 * sin( 0.7 * h ) + 0.4 * sin( 0.29 * h + 1.0 );
    float       sink = 0.06 * sceneTime + 0.3 * audioAdvance; // in shells
    float       spin = 0.04 * sceneTime + 0.25 * audioAdvance;
    float       flare = 2.5 * clamp( audioOnset, 0.0, 1.0 );
    // the eye: at distance 1 from the centre, circling slowly, looking past the centre
    vec3 o = vec3( 0.0, 0.0, -1.0 );
    o.xz = rot2( 0.05 * sceneTime ) * o.xz;
    o.yz = rot2( 0.3 * sin( 0.03 * sceneTime ) ) * o.yz;
    vec3  fw = normalize( -o + 0.25 * vec3( sin( 0.04 * sceneTime ), cos( 0.033 * sceneTime ), 0.0 ) );
    vec3  rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3  up = cross( rt, fw );
    vec3  rd = normalize( fw * 0.9 + rt * p.x + up * p.y );
    float u = fract( sink );
    float K0 = floor( sink );
    vec3  col = vec3( 0.0 );
    float b = dot( o, rd );
    for ( int k = 0; k < 18; ++k )
    {
        float e = float( k ) - 12.0; // radius exp(LAM (e + u)): from tiny to around the eye
        float r = exp( Lam * ( e + u ) );
        float c = dot( o, o ) - r * r;
        float disc = b * b - c;
        if ( disc <= 0.0 )
            continue;
        float sq = sqrt( disc );
        float K = e - K0;                                     // the shell's identity (fixed while it grows)
        float near = smoothstep( 0.0, 0.25, abs( r - 1.0 ) ); // a shell passing the eye fades out
        for ( int s = 0; s < 2; ++s )
        {
            float t = s == 0 ? -b - sq : -b + sq;
            if ( t <= 0.02 )
                continue;
            vec3  n = ( o + rd * t ) / r;
            vec2  L = shellLight( n, K, spin, tw, N, dotR, flare );
            float fade = exp( -0.25 * t ) * ( s == 0 ? 1.0 : 0.55 );
            float sh = fract( 0.13 * K + 0.5 );
            col += famLight( fh, sh, 0.2 + 0.4 * smoothstep( 0.82, 0.97, L.y ) * flare / 2.5 ) * L.x * fade * near
                   * mix( 1.0, 0.0, smoothstep( 4.0, 5.5, e + u ) );
        }
    }
    col *= 0.8;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
