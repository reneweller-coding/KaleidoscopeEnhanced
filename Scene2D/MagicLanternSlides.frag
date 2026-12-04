#version 330 core
/*****************************************************************************\
 *                              MagicLanternSlides.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAGIC LANTERN SLIDES: a magic lantern's chromatrope -- two painted glass discs turning against each other in
 *  front of the lamp -- projected on the wall: where the paintings on the two discs overlap, their light
 *  multiplies, so patterns comb through each other, vanish and are born anew.
 *
 *  Each disc is painted with radial bands and petals from the photo (read in polar coordinates, so the painting
 *  wraps round the disc); the projection is the lamp's light passing both, with the soft fall-off of the lens at
 *  the edge.  One colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the discs turn against each other (integrated)
 *    audioSwell   -> the lamp brightens
 *    audioSectionId/Age -> every new section swaps the second disc's painting (over six seconds)
 *
 *  Knobs: petalP (the petals' count), bandP (the bands' count), hueP.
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

uniform float petalP; ///< Petal knob: the petals' count, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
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

/**  A painted disc's transmission at a point (polar: radius r, angle a), its painting turned by the given angle.
 *
 * @param r       The radius. (in)
 * @param a       The angle. (in)
 * @param turn    The disc's turn. (in)
 * @param petals  The petals' count. (in)
 * @param bands   The bands' count. (in)
 * @param seed    The painting's own offset. (in)
 *
 * @return
 *   How much light passes (0..1).
 **/
float disc( float r, float a, float turn, float petals, float bands, float seed )
{
    float b = a - turn;
    // the painting: the photo read round the disc (mirrored at the half turn, so it closes up), then petals and bands
    vec2  uv = vec2( abs( fract( b / 6.2831853 ) * 2.0 - 1.0 ), r * 0.9 + seed );
    float photo_l = luma( imgLod( uv * vec2( 0.8, 0.8 ) + 0.1, 1.5 ) );
    float petal = 0.5 + 0.5 * cos( petals * b + 6.0 * r + 3.0 * seed );
    float band = 0.5 + 0.5 * cos( bands * 6.2831853 * r - 2.0 * petal );
    return clamp( 0.15 + 0.85 * pow( petal * band, 0.7 ) * ( 0.5 + photo_l ), 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float petals = floor( 5.0 + 7.0 * clamp( petalP, 0.0, 1.0 ) );
    float bands = 3.0 + 4.0 * clamp( bandP, 0.0, 1.0 );
    float turn = 0.05 * sceneTime + 0.3 * audioAdvance;
    float lamp = 0.8 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float seed_a = 0.13 * mod( max( audioSectionPrev, 0.0 ), 5.0 ),
          seed_b = 0.13 * mod( max( audioSectionId, 0.0 ), 5.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float r = length( p ) * 1.4;
    float a = atan( p.y, p.x );
    float d1 = disc( r, a, turn, petals, bands, 0.0 );
    float d2 = mix( disc( r, a, -1.3 * turn, petals + 2.0, bands * 0.8, seed_a + 0.5 ),
                    disc( r, a, -1.3 * turn, petals + 2.0, bands * 0.8, seed_b + 0.5 ), m );
    float light = d1 * d2;
    // the lens: soft fall-off toward the edge of the projected circle, a warm hot spot in the middle
    float lens = smoothstep( 1.25, 0.6, r ) * ( 0.8 + 0.4 * exp( -r * r * 2.0 ) );
    vec3  col = famLight( fh, 0.2 + 0.6 * d1, 0.2 * light ) * light * lens * lamp * 1.4;
    col += famCol( fh, 0.4 ) * 0.02;
    finish( col );
}
