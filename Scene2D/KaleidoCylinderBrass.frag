#version 330 core
/*****************************************************************************\
 *                              KaleidoCylinderBrass.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO CYLINDER BRASS: a teleidoscope with a glass-ball lens: in front of the three mirrors sits a ball of
 *  glass, and behind the ball a wheel of colours turns -- pieces of the photo set as sectors -- so the image is a
 *  ring of facets that rolls without rest.
 *
 *  Optics: the ball lens shows the wheel upside down and magnified, more so toward its rim (a ray at height h
 *  through a ball of radius 1 lands at about -h / (1 - 0.6 h^2)); the three mirrors fold that lens image into the
 *  triangle and repeat it; the tube's brass rim frames the view.  One colour family from the photo; every bounce
 *  costs a tenth of the light.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the colour wheel turns (integrated)
 *    audioSwell   -> the lens wanders over the wheel
 *    audioKick    -> the wheel's sector edges flash (light)
 *
 *  Knobs: sectorP (the wheel's sector count), lensP (the lens' strength), hueP.  Distinct from Teleidoscope, which
 *  folds without a wheel.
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

uniform float sectorP; ///< Sector knob: the wheel's sector count, 0..1.
uniform float lensP;   ///< Lens knob, 0..1.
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

/**  Fold a point into the equilateral triangle (side 1, centre at 0) by reflecting it across the side it lies beyond,
 * again and again.
 *
 * @param p  The point. (in)
 * @param n  Returns how many reflections it took. (out)
 * @param e  Returns the distance to the nearest side. (out)
 *
 * @return
 *   The point inside the triangle.
 **/
vec2 triFold( vec2 p, out float n, out float e )
{
    const vec2  N0 = vec2( 0.0, -1.0 ), N1 = vec2( 0.8660254, 0.5 ), N2 = vec2( -0.8660254, 0.5 );
    const float H = 0.2886751;
    n = 0.0;
    for ( int i = 0; i < 48; ++i )
    {
        float d0 = dot( p, N0 ) - H, d1 = dot( p, N1 ) - H, d2 = dot( p, N2 ) - H;
        float dm = max( d0, max( d1, d2 ) );
        if ( dm <= 0.0 )
            break;
        p -= 2.0 * dm * ( dm == d0 ? N0 : dm == d1 ? N1
                                                   : N2 );
        n += 1.0;
    }
    e = -max( dot( p, N0 ) - H, max( dot( p, N1 ) - H, dot( p, N2 ) - H ) );
    return p;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float sectors = floor( 5.0 + 7.0 * clamp( sectorP, 0.0, 1.0 ) );
    float lens_k = 0.4 + 0.5 * clamp( lensP, 0.0, 1.0 );
    float wheel_turn = 0.05 * sceneTime + 0.3 * audioAdvance;
    vec2  lens_at = 0.25
                    * vec2( sin( 0.05 * sceneTime + 1.5 * clamp( audioSwell, 0.0, 1.0 ) ), cos( 0.04 * sceneTime ) );
    float n, e;
    vec2  q = triFold( p / 0.55, n, e );
    // the ball lens: inverted, magnified toward its rim
    vec2 h = q * 1.7;
    vec2 w = -h / max( 1.0 - lens_k * dot( h, h ), 0.25 ) * 0.6 + lens_at;
    // the colour wheel behind the lens: sectors, each a piece of the photo, turning
    float ang = atan( w.y, w.x ) + wheel_turn;
    float sec = floor( ang / 6.2831853 * sectors );
    float in_sec = fract( ang / 6.2831853 * sectors );
    float hs = fract( sin( mod( sec, sectors ) * 12.9898 ) * 43758.5453 );
    vec2  uv = vec2( 0.2 + 0.6 * hs, 0.2 + 0.6 * fract( hs * 3.7 ) ) + 0.25 * vec2( in_sec - 0.5, length( w ) - 0.5 );
    vec3  photo = imgLod( uv, 1.2 );
    vec3  col = famCol( fh, 0.1 + 0.8 * hs ) * ( 0.35 + 1.1 * luma( photo ) );
    float edge = min( in_sec, 1.0 - in_sec ) * length( w ) * 6.2831853 / sectors;
    col *= smoothstep( 0.0, 0.01, edge );
    col += famLight( fh, 0.6, 0.7 ) * exp( -edge / 0.006 ) * clamp( audioKick, 0.0, 1.0 ) * 0.5;
    // the mirrors: every bounce costs a tenth of the light, fine seams; the brass rim frames the view
    col *= pow( 0.9, n ) * smoothstep( 0.0, 0.006, e );
    float rim = length( p ) / 0.78; // the tube's rim, wider than the frame is high
    col *= smoothstep( 1.0, 0.94, rim );
    col += famLight( fh, 0.55, 0.3 ) * 0.25 * exp( -pow( ( rim - 1.03 ) / 0.04, 2.0 ) );
    finish( col );
}
