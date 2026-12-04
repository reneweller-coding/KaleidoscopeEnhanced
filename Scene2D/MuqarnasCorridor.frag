#version 330 core
/*****************************************************************************\
 *                              MuqarnasCorridor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MUQARNAS CORRIDOR: a corridor vaulted with muqarnas -- tier upon tier of pointed niches, each holding two
 *  smaller niches, their rims glowing -- flown through endlessly while the order of the niches changes with the
 *  harmony.
 *
 *  The vault is the tunnel's wall, cut into tiers along the flight and niches around, every tier offset by half a
 *  niche; a niche is a pointed arch (two arcs meeting at the apex), shaded like a hollow lit from below, and its
 *  lower half holds two half-size niches.  The number of niches round a tier steps with the harmony's advance and
 *  is cross-faded as light.  The niches take the photo's colours, calmed toward one colour family.  Distinct from
 *  MuqarnasDome, which is a dome.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the niches' order: a chord change brings more or fewer niches round a tier (cross-faded)
 *    audioAdvance     -> the flight (integrated)
 *    audioSwell       -> the rims' glow
 *
 *  Knobs: tierP (the tiers' depth), rimP (how bright the rims are), hueP.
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

uniform float tierP; ///< Tier knob: the tiers' depth, 0..1.
uniform float rimP;  ///< Rim knob: how bright the rims are, 0..1.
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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  A pointed niche: how far a place lies inside it.
 *
 * @param u  Across the niche (-0.5..0.5). (in)
 * @param v  Up the niche (0 at its foot, 1 at its apex). (in)
 *
 * @return
 *   The distance inside (positive) or outside (negative), in niche widths.
 **/
float niche( float u, float v )
{
    float au = abs( u );
    float side = 0.45 - au;
    float arc = 0.75 - length( vec2( au + 0.3, ( v - 0.6 ) / 0.58 ) ); // two arcs meeting at the apex
    return min( v < 0.6 ? side : min( side, arc ), v );
}

/**  The vault at a place, in niches.
 *
 * @param x   Around (in niches). (in)
 * @param y   Along (in tiers). (in)
 * @param M   The niches round a tier. (in)
 * @param px  A pixel in niches. (in)
 * @param fh  The family's hue. (in)
 *
 * @return
 *   rgb the vault's colour, a the rims' glow.
 **/
vec4 vault( float x, float y, float M, float px, float fh )
{
    float j = floor( y ), v = fract( y );
    float xo = x - 0.5 * mod( j, 2.0 );
    float i = floor( xo ), u = fract( xo ) - 0.5;
    float d1 = niche( u, v );
    // the two small niches in the lower half
    float u2 = fract( u * 2.0 + 0.5 ) - 0.5, v2 = v * 2.0;
    float d2 = v < 0.5 ? niche( u2, v2 ) * 0.5 : -1.0;
    vec3  fill = tone( imgLod( fract( vec2( mod( i, M ) / M, j * 0.137 ) ) * 0.8 + 0.1, 3.0 ), fh );
    float hollow = 0.3 + 0.7 * ( 1.0 - v ) * ( 1.0 - v ); // lit from below, dark in the apex
    float hollow2 = 0.35 + 0.65 * ( 1.0 - v2 );
    vec3  col = fill * 0.12;
    col = mix( col, fill * hollow * 0.8, smoothstep( -px, px, d1 ) );
    col = mix( col, fill * hollow2 * 0.9, smoothstep( -px, px, d2 ) );
    float rim = exp( -pow( d1 / ( 1.4 * px + 0.006 ), 2.0 ) ) + 0.7 * exp( -pow( d2 / ( 1.4 * px + 0.004 ), 2.0 ) );
    return vec4( col, rim );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float R0 = 0.4;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x );
    float       z = R0 / r;
    float       fly = 0.22 * sceneTime + 0.8 * audioAdvance;
    float       T = 0.3 + 0.2 * clamp( tierP, 0.0, 1.0 ); // a tier's depth
    float       h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    float       MA = 10.0 + 2.0 * mod( hk, 3.0 ), MB = 10.0 + 2.0 * mod( hk + 1.0, 3.0 );
    float       py = R0 / ( r * r * resolution.y ) / T;
    vec4 v_a = vault( a / 6.2831853 * MA, ( z + fly ) / T, MA, max( py, MA / ( 6.2831853 * r * resolution.y ) ), fh );
    vec4 v_b = vault( a / 6.2831853 * MB, ( z + fly ) / T, MB, max( py, MB / ( 6.2831853 * r * resolution.y ) ), fh );
    vec4        v = mix( v_a, v_b, m );
    float       detail = 1.0 - smoothstep( 0.1, 0.3, py );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        col = v.rgb * glow
                      + famLight( fh, 0.65, 0.5 ) * v.a * ( 0.25 + 0.5 * clamp( rimP, 0.0, 1.0 ) ) * detail * glow;
    col = mix( col, famCol( fh, 0.5 ) * 0.3, smoothstep( 5.0, 18.0, z ) );
    col += famLight( fh, 0.6, 0.6 ) * exp( -r * 9.0 ) * 0.35;
    finish( col );
}
