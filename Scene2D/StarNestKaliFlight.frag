#version 330 core
/*****************************************************************************\
 *                              StarNestKaliFlight.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STAR NEST KALI FLIGHT: a flight through Kali's fractal -- every point folded again and again by p <- |p| / (p.p) -
 *  c, and light gathered where the fold's magnitude barely changes from one step to the next -- an endless nebula
 *  of fine veins and knots of light, sampled in several depths so that it opens as the eye passes.
 *
 *  The colour is one family taken from the photo, deeper layers a neighbouring hue; the photo's own light shimmers
 *  faintly through the veins.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each chord change shifts the fold constant c: the veins re-order, gliding
 *    audioAdvance     -> the flight (integrated)
 *    audioRolloff     -> the light's temperature: brighter music warmer and whiter cores
 *    audioSwell       -> how sharp the veins are drawn
 *
 *  Knobs: densityP (how dense the veins), warpP (the fold's base), hueP.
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
uniform float audioRolloff;     ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float densityP; ///< Density knob, 0..1.
uniform float warpP;    ///< Warp knob: the fold's base, 0..1.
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

/**  Kali's field at a point: the folds' magnitudes, light where they change little.
 *
 * @param p      The point. (in)
 * @param c      The fold's constant. (in)
 * @param sharp  How sharply the veins are drawn. (in)
 *
 * @return
 *   The light, 0..~1.
 **/
float kaliField( vec3 p, vec3 c, float sharp )
{
    float accum = 0.0, prev = 0.0, tw = 0.0;
    for ( int i = 0; i < 20; ++i )
    {
        float mag = dot( p, p );
        p = abs( p ) / mag + c;
        float w = exp( -float( i ) / 7.0 );
        accum += w * exp( -sharp * pow( abs( mag - prev ), 2.2 ) );
        tw += w;
        prev = mag;
    }
    return max( 0.0, 5.0 * accum / tw - 0.7 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    vec3  dir = normalize( vec3( p * 1.2, 1.0 ) );
    dir.xz = rot2( 0.3 * sin( 0.019 * sceneTime ) ) * dir.xz;
    dir.xy = rot2( 0.013 * sceneTime ) * dir.xy;
    float fly = 0.01 * sceneTime + 0.025 * audioAdvance;
    vec3  from = vec3( 0.35 * sin( 0.07 * fly ), 0.3 * cos( 0.05 * fly ), fly );
    float h = max( audioHarmAdvance, 0.0 );
    vec3  c = vec3( -0.5, -0.4, -1.5 ) + 0.04 * vec3( sin( 0.9 * h ), sin( 0.37 * h + 1.3 ), cos( 0.61 * h ) )
              + vec3( 0.06, 0.0, 0.08 ) * ( clamp( warpP, 0.0, 1.0 ) - 0.5 );
    float sharp = 6.0 + 2.0 * clamp( audioSwell, 0.0, 1.0 ) + 2.0 * clamp( densityP, 0.0, 1.0 );
    float warm = clamp( audioRolloff, 0.0, 1.0 );
    // exposure: four fixed probe rays tell how bright this stretch of the fractal is; sparse stretches are lifted
    // Eight rays at two depths, and the gain held to a narrower range on a gentler power: four rays of a chaotic field
    // read another brightness every frame as the flight moved, and the whole frame's exposure flickered with them
    // (nine frames on the catalogue bench with the event piece, 04.12.2026).
    float probe = 0.0;
    for ( int j = 0; j < 8; ++j )
    {
        vec2  q = 0.45 * vec2( cos( 0.785398 * float( j ) + 0.4 ), sin( 0.785398 * float( j ) + 0.4 ) );
        float f = kaliField( from + normalize( vec3( q * 1.2, 1.0 ) ) * ( j < 4 ? 0.32 : 0.7 ), c, sharp );
        probe += f * f * f;
    }
    float gain = clamp( pow( 0.5 / max( 0.125 * probe, 0.04 ), 0.35 ), 0.85, 1.8 );
    vec3  v = vec3( 0.0 );
    float wsum = 0.0;
    for ( int k = 0; k < 8; ++k )
    {
        float d = 0.04 + 0.14 * float( k );
        float f = kaliField( from + dir * d, c, sharp );
        float layer = float( k ) / 7.0;
        float w = exp( -2.0 * layer );
        v += famLight( fh, layer, 0.05 + 0.45 * warm * f ) * f * f * f * w;
        wsum += w;
    }
    v *= 0.55 / wsum;
    v = ( v * v * 2.2 + v * 0.35 ) * gain; // contrast: dark gaps, bright veins
    v += famCol( fh, 0.5 ) * luma( imgLod( p * 0.25 + 0.5, 5.0 ) ) * 0.05;
    finish( v );
}
