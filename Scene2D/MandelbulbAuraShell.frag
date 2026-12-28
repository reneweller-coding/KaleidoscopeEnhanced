#version 330 core
/*****************************************************************************\
 *                              MandelbulbAuraShell.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MANDELBULB AURA SHELL: a flight close above the Mandelbulb's surface, of which only the rim glows -- the Fresnel
 *  edge where the surface turns away from the eye -- a range of mountains drawn in lines of light that passes
 *  filling the frame, the bulb's body dark beneath it.
 *
 *  The bulb is z <- z^n + c in spherical coordinates, the distance 0.5 r log r / dr; the rim's light is (1 - |n .
 *  v|)^k, gathered with a faint glow of the surface passed close by.  One colour family from the photo, the rim
 *  shaded by the orbit trap.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the power glides with the chord changes between 4 and 9: ridges multiply and merge
 *    audioAdvance     -> the flight over the surface (integrated)
 *    audioSwell       -> the rim widens
 *
 *  Knobs: heightP (how high above the surface the eye flies), rimP (how thin the rim), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float heightP; ///< Height knob, 0..1.
uniform float rimP;    ///< Rim knob: how thin the rim, 0..1.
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

/**  The Mandelbulb's distance.
 *
 * @param p     The point. (in)
 * @param n     The power; between two whole ones the bulb is a blend of both. (in)
 * @param trap  Returns the smallest radius along the orbit. (out)
 *
 * @return
 *   The distance estimate.
 *
 * Only a whole power is the same after one turn about the axis; a broken one tore the bulb open along a half plane.
 **/
float bulb( vec3 p, float n, out float trap )
{
    vec3  z = p;
    float dr = 1.0, r = length( z );
    trap = 1e9;
    float n0 = floor( n ), n1 = n0 + 1.0, f = n - n0;
    for ( int i = 0; i < 8; ++i )
    {
        r = length( z );
        if ( r > 2.0 )
            break;
        trap = min( trap, r );
        float th = acos( clamp( z.z / max( r, 1e-6 ), -1.0, 1.0 ) );
        float ph = atan( z.y, z.x );
        float ra = pow( r, n0 ), rb = ra * r;
        dr = mix( ra / max( r, 1e-6 ) * n0, ra * n1, f ) * dr + 1.0;
        z = mix( ra * vec3( sin( n0 * th ) * vec2( cos( n0 * ph ), sin( n0 * ph ) ), cos( n0 * th ) ),
                 rb * vec3( sin( n1 * th ) * vec2( cos( n1 * ph ), sin( n1 * ph ) ), cos( n1 * th ) ), f )
            + p;
    }
    return 0.5 * log( max( r, 1e-6 ) ) * r / dr;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float n = 6.5 + 2.0 * sin( 0.6 * h ) + 0.5 * sin( 0.27 * h + 1.0 );
    float rim_k = 2.0 + 3.0 * clamp( rimP, 0.0, 1.0 ) - 1.2 * clamp( audioSwell, 0.0, 1.0 );
    float height = 1.42 + 0.2 * clamp( heightP, 0.0, 1.0 );
    float fly = 0.025 * sceneTime + 0.05 * audioAdvance;
    vec3  ro = height * normalize( vec3( cos( fly ), 0.45 * sin( 0.7 * fly ), sin( fly ) ) );
    vec3  at = 0.85 * normalize( vec3( cos( fly + 0.45 ), 0.4 * sin( 0.7 * fly + 0.4 ), sin( fly + 0.45 ) ) );
    vec3  fw = normalize( at - ro );
    vec3  rt = normalize( cross( fw, normalize( ro ) ) );
    vec3  up = cross( rt, fw );
    vec3  rd = normalize( fw * 1.0 + rt * p.x + up * p.y );
    vec3  col = vec3( 0.0 );
    float t = 0.02, glow = 0.0, trap = 1.0;
    bool  hit = false;
    for ( int i = 0; i < 120; ++i )
    {
        float d = bulb( ro + rd * t, n, trap );
        glow += exp( -40.0 * max( d, 0.0 ) ) * 0.015;
        if ( d < 0.0016 * ( 1.0 + 2.0 * t ) )
        {
            hit = true;
            break;
        }
        t += d * 0.85;
        if ( t > 4.0 )
            break;
    }
    if ( hit )
    {
        vec3  x = ro + rd * t;
        float e = 0.004 * ( 1.0 + 2.0 * t ), tr; // (0.0008: finer than a pixel, the rims flickered)
        vec3 nrm = normalize( vec3( bulb( x + vec3( e, 0.0, 0.0 ), n, tr ) - bulb( x - vec3( e, 0.0, 0.0 ), n, tr ),
                                    bulb( x + vec3( 0.0, e, 0.0 ), n, tr ) - bulb( x - vec3( 0.0, e, 0.0 ), n, tr ),
                                    bulb( x + vec3( 0.0, 0.0, e ), n, tr ) - bulb( x - vec3( 0.0, 0.0, e ), n, tr ) ) );
        float rim = pow( 1.0 - abs( dot( nrm, rd ) ), max( rim_k, 0.8 ) );
        float fade = exp( -0.4 * t );
        col += famLight( fh, clamp( trap * 0.9, 0.0, 1.0 ), 0.4 * rim ) * rim * fade * 1.3;
    }
    col += famCol( fh, 0.35 ) * glow;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
