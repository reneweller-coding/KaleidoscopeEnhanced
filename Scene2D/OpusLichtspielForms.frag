#version 330 core
/*****************************************************************************\
 *                              OpusLichtspielForms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OPUS LICHTSPIEL FORMS: after Walter Ruttmann's "Lichtspiel Opus I": painted forms -- waves rolling in from the
 *  side, wedges thrusting forward, discs swelling and parting -- interlocking and moving on, in rich colours.
 *
 *  Three kinds of form lie in layers, each layer playing its part (leading, answering, ground); with every new
 *  section the parts pass on, the forms trading their places in the layering, cross-faded.  The colours are three
 *  tones of the photo, calmed toward one colour family, saturated as painted film.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section passes the parts on (the forms trade layers, over six seconds)
 *    audioAdvance       -> the forms move on (integrated)
 *    audioSwell         -> the wedges thrust further and the discs swell
 *
 *  Knobs: waveP (how many waves), formP (the forms' size), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP; ///< Wave knob.
uniform float formP; ///< Form knob: the forms' size, 0..1.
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

/**  A colour: one of three tones of the photo, calmed toward the colour family.
 *
 * @param k   Which tone, 0..2. (in)
 * @param fh  The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone3( float k, float fh )
{
    vec3  c = imgLod( vec2( 0.2 + 0.3 * k, 0.4 + 0.2 * sin( 2.0 * k ) ), 5.5 );
    float l = luma( c );
    return mix( c * 1.4, famCol( fh, 0.15 + 0.35 * k ) * ( 0.6 + 0.8 * l ), 0.5 );
}

/**  A form's coverage: waves (0), wedges (1) or discs (2).
 *
 * @param p      The point. (in)
 * @param kind   The form. (in)
 * @param t      The motion's phase. (in)
 * @param size   The forms' size. (in)
 * @param waves  How many waves. (in)
 * @param push   The swell's push. (in)
 *
 * @return
 *   0..1.
 **/
float form( vec2 p, float kind, float t, float size, float waves, float push )
{
    if ( kind < 0.5 )
    {
        float y = 0.25 * sin( waves * p.x * 3.0 - 1.3 * t ) + 0.12 * sin( waves * p.x * 5.0 + 0.7 * t ) - 0.15;
        return smoothstep( 0.006, -0.006, p.y - y );
    }
    if ( kind < 1.5 )
    {
        // wedges thrusting from the left, their tips sliding forward and back
        vec2 q = vec2( p.x + 0.9 - ( 0.6 + 0.4 * push ) * ( 0.5 + 0.5 * sin( 0.8 * t ) ), p.y - 0.25 * sin( 0.5 * t ) );
        float wedge = max( abs( q.y ) * 3.0 * size - ( -q.x ), -q.x - 1.2 );
        return smoothstep( 0.006, -0.006, wedge );
    }
    float cover = 0.0;
    for ( int i = 0; i < 3; ++i )
    {
        float fi = float( i );
        vec2  c = vec2( 0.5 * sin( 0.4 * t + 2.1 * fi ), 0.25 * cos( 0.33 * t + 1.7 * fi ) );
        float r = size * ( 0.18 + 0.1 * fi ) * ( 1.0 + 0.4 * push );
        cover = max( cover, smoothstep( 0.006, -0.006, length( p - c ) - r ) );
    }
    return cover;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float t = 0.15 * sceneTime + 0.6 * audioAdvance;
    float size = 0.7 + 0.6 * clamp( formP, 0.0, 1.0 );
    float waves = 0.6 + 0.8 * clamp( waveP, 0.0, 1.0 );
    float push = clamp( audioSwell, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float s_a = mod( max( audioSectionPrev, 0.0 ), 3.0 ), s_b = mod( max( audioSectionId, 0.0 ), 3.0 );
    vec3  col = tone3( 2.0, fh ) * 0.12; // the ground
    // three layers, back to front; the form in each layer passes on with the section
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L );
        float k_a = mod( fl + s_a, 3.0 ), k_b = mod( fl + s_b, 3.0 );
        float c_a = form( p, k_a, t + fl, size, waves, push ), c_b = form( p, k_b, t + fl, size, waves, push );
        vec3  c3 = tone3( fl, fh ) * ( 0.85 + 0.25 * fl );
        col = mix( col, c3, mix( c_a, c_b, m ) * 0.92 );
    }
    finish( col );
}
