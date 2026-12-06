#version 330 core
/*****************************************************************************\
 *                              TextureStarSapphire.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE STAR SAPPHIRE: a star sapphire cut as a dome fills the picture: the photo glows deep inside the stone, a
 *  star of light rides on its surface where the light is reflected, and it wanders over the dome as the light moves
 *  with the music's phase; the star brightens as the music swells, and every section brings another stone.
 *
 *  The dome is a sphere's cap; its normal at each place decides where the light is mirrored, and the star's rays
 *  are three lines crossing at that point at sixty degrees, as the silk needles in the stone cast them (six or
 *  twelve rays by the section); the stone's body is the photo seen through the dome, tinted and calmed toward one
 *  colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase         -> the light moves, and the star wanders over the dome (integrated)
 *    audioSwell         -> the star brightens
 *    audioSectionId/Age -> every section brings another stone: its tint, its piece of the photo, its rays
 *    (cross-faded)
 *
 *  Knobs: domeP (the dome's size), rayP (the rays' length), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.

uniform float domeP; ///< Dome knob: the dome's size, 0..1.
uniform float rayP;  ///< Ray knob: the rays' length, 0..1.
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

/**  The stone at a place, for one section.
 *
 * @param q     The place on the dome (radius 1). (in)
 * @param sec   The section. (in)
 * @param star  The star's centre on the dome. (in)
 * @param rays  The rays' length. (in)
 * @param sw    The swell. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   The light.
 **/
vec3 stone( vec2 q, float sec, vec2 star, float rays, float sw, float fh )
{
    float r2 = dot( q, q );
    vec3  n = vec3( q, sqrt( max( 1.0 - r2, 0.0 ) ) );
    vec2  off = vec2( 0.23, 0.31 ) * mod( sec, 5.0 );
    vec3  body = tone( imgLod( vec2( 0.5 ) + q * 0.35 * ( 1.0 - 0.3 * n.z ) + off, 2.0 ), fh );
    body = mix( body, famCol( fh, 0.35 + 0.1 * mod( sec, 3.0 ) ) * ( 0.3 + 0.8 * luma( body ) ), 0.5 )
           * ( 0.35 + 0.5 * n.z );
    float nr = mod( sec, 2.0 ) < 0.5 ? 3.0 : 6.0; // lines through the star: six or twelve rays
    vec2  d = q - star;
    float g = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        if ( fi >= nr )
            break;
        float an = 3.14159265 * fi / nr;
        vec2  dir = vec2( cos( an ), sin( an ) );
        float across = abs( dot( d, vec2( -dir.y, dir.x ) ) );
        float along = abs( dot( d, dir ) );
        g += exp( -pow( across / 0.012, 2.0 ) ) * exp( -along / rays );
    }
    g += exp( -dot( d, d ) / 0.004 ) * 1.5;
    float silk = 1.0; // the silk needles, three ways at sixty degrees
    for ( int i = 0; i < 3; ++i )
    {
        float an = 2.0943951 * float( i );
        silk += 0.025 * sin( dot( q, vec2( cos( an ), sin( an ) ) ) * 220.0 + 3.0 * fbm( q * 6.0 + float( i ) ) );
    }
    return body * silk + famLight( fh, 0.5, 0.85 ) * g * ( 0.4 + 1.0 * sw );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float R = 0.62 + 0.28 * clamp( domeP, 0.0, 1.0 );
    vec2  q = p / R;
    float la = 0.04 * sceneTime + 0.45 * audioPhase;
    vec2  star = 0.45 * vec2( cos( la ), sin( 0.7 * la ) );
    float rays = 0.25 + 0.35 * clamp( rayP, 0.0, 1.0 );
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float s_a = max( audioSectionPrev, 0.0 ), s_b = max( audioSectionId, 0.0 );
    vec3  st = m * stone( q, s_b, star, rays, sw, fh );
    if ( m < 0.999 )
        st += ( 1.0 - m ) * stone( q, s_a, star, rays, sw, fh );
    float r = length( q );
    float inside = 1.0 - smoothstep( 1.0 - 2.0 / ( R * resolution.y ), 1.0 + 2.0 / ( R * resolution.y ), r );
    vec3  col = famCol( fh, 0.4 ) * 0.03 + famLight( fh, 0.5, 0.5 ) * 0.1 * exp( -max( r - 1.0, 0.0 ) * 6.0 );
    col = mix( col, st, inside );
    finish( col );
}
