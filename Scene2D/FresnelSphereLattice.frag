#version 330 core
/*****************************************************************************\
 *                              FresnelSphereLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRESNEL SPHERE LATTICE: spheres of a densest packing -- the face-centred cubic lattice -- seen as glass, only
 *  their rims glowing, the way a soap bubble shows its edge; the eye glides through the gaps between them.
 *
 *  The rays pass through every sphere and gather light where they skim a surface, so each sphere is a ring of light
 *  with a dark heart.  The nearest centre is found by rounding to the lattice D3.  One colour family from the
 *  photo, a shade per sphere.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the spheres' radius breathes
 *    audioKick    -> a quarter of the spheres flash their rims (light)
 *    audioAdvance -> the glide (integrated)
 *
 *  Knobs: radiusP (the spheres' base radius), rimP (how thin the rims), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float radiusP; ///< Radius knob, 0..1.
uniform float rimP;    ///< Rim knob: how thin the rims, 0..1.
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

/**  The nearest point of the face-centred cubic lattice (cube edge 1): round to the integer lattice at half steps,
 * and if the sum is odd, round the coordinate that was furthest off the other way.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The nearest lattice point.
 **/
vec3 fccNearest( vec3 x )
{
    vec3 q = 2.0 * x;
    vec3 f = floor( q + 0.5 );
    if ( mod( f.x + f.y + f.z, 2.0 ) > 0.5 )
    {
        vec3 e = q - f;
        vec3 a = abs( e );
        if ( a.x >= a.y && a.x >= a.z )
            f.x += e.x >= 0.0 ? 1.0 : -1.0;
        else if ( a.y >= a.z )
            f.y += e.y >= 0.0 ? 1.0 : -1.0;
        else
            f.z += e.z >= 0.0 ? 1.0 : -1.0;
    }
    return 0.5 * f;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float S = 2.6;
    float       rad = S * ( 0.2 + 0.05 * clamp( radiusP, 0.0, 1.0 ) ) * ( 0.92 + 0.14 * clamp( audioSwell, 0.0, 1.0 ) );
    float       rim = 0.012 + 0.018 * ( 1.0 - clamp( rimP, 0.0, 1.0 ) );
    float       kick = clamp( audioKick, 0.0, 1.0 );
    float       glide = 0.3 * sceneTime + 1.3 * audioAdvance;
    vec3        ro = vec3( S * 0.25 + 0.15 * sin( 0.06 * glide ), S * 0.25 + 0.15 * cos( 0.05 * glide ), glide );
    vec3        rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.35 * sin( 0.023 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.25 * sin( 0.019 * sceneTime + 2.0 ) ) * rd.yz;
    rd.xy = rot2( 0.015 * sceneTime ) * rd.xy;
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 100; ++i )
    {
        vec3  x = ro + rd * t;
        vec3  c = fccNearest( x / S ) * S;
        float d = length( x - c ) - rad;
        float hc = fract( sin( dot( c, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
        float g = exp( -pow( d / rim, 2.0 ) );
        float flash = 1.0 + 2.5 * kick * step( 0.75, hc );
        vec3  photo = imgLod( c.xy * 0.07 + 0.5 + 0.05 * c.z, 3.0 );
        vec3  tone = famLight( fh, 0.15 + 0.7 * luma( photo ), 0.15 + 0.2 * kick * step( 0.75, hc ) );
        float fade = exp( -0.17 * t ) * smoothstep( 0.1, 0.8, t );
        float step_len = clamp( abs( d ) * 0.6, 0.012, 0.4 );
        col += tone * g * flash * fade * min( step_len, 0.05 ) * 4.0;
        t += step_len;
        if ( t > 30.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
