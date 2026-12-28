#version 330 core
/*****************************************************************************\
 *                              LiquidLensWobble.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIQUID LENS WOBBLE: liquid lenses wobble over the photo, each a soft drop of clear liquid that magnifies what
 *  lies beneath it, its outline trembling: the magnified pieces swell and drift, new drops gather while old ones
 *  flatten away.
 *
 *  A drop's height falls off from its middle to its trembling rim (1 - (r/R)^2); the picture under it is drawn
 *  toward the drop's middle by that height, so the middle magnifies and the rim joins the picture seamlessly; the
 *  rim catches a thin highlight and the dome a soft reflection.  The photo's colours, calmed toward one colour
 *  family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell     -> the wobble: the drops' rims tremble harder as the music swells
 *    audioPhrasePos -> each phrase a new drop gathers while an old one flattens away
 *    audioAdvance   -> the drops drift and the wobble runs (integrated)
 *
 *  Knobs: dropP (how many drops), magP (how strongly they magnify), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float dropP; ///< Drop knob: how many drops, 0..1.
uniform float magP;  ///< Mag knob: how strongly they magnify, 0..1.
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

/**  Which way a photo's mean colour lies from grey: its direction is the hue, its length the saturation.
 *
 * @param m  The mean colour. (in)
 *
 * @return
 *   The way, at most 1 long.
 *
 * Smooth in the colour everywhere, grey and black included, where a hue is noise.
 **/
vec2 famWay( vec3 m )
{
    return vec2( m.r - 0.5 * ( m.g + m.b ), 0.8660254 * ( m.g - m.b ) ) / max( max( m.r, max( m.g, m.b ) ), 0.1 );
}

/**  The hue the scene is built on, steady beside a running picture: the hue knob's, drawn toward the hue of the
 * picture's mean by at most a tenth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull grows with the part of the mean's colour that stands square to the knob's hue, so it is nothing at grey,
 * nothing where the two are opposite, and never changes sides in one frame.
 **/
float famHue()
{
    vec2  w = mix( famWay( textureLod( tex1, vec2( 0.5 ), 12.0 ).rgb ),
                   famWay( textureLod( tex0, vec2( 0.5 ), 12.0 ).rgb ), interpolation );
    float away = w.y * cos( hueP ) - w.x * sin( hueP );
    return fract( ( hueP + 0.9 * away / ( 0.45 + abs( away ) ) ) / 6.2831853 + 2.0 );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float N = floor( 3.0 + 3.0 * clamp( dropP, 0.0, 1.0 ) );
    float mag = 0.5 + 0.35 * clamp( magP, 0.0, 1.0 );
    float wob = 0.04 + 0.12 * clamp( audioSwell, 0.0, 1.0 );
    float run = 0.03 * sceneTime + 0.12 * audioAdvance;
    vec2  delta = vec2( 0.0 );
    float rim = 0.0, dome = 0.0, hsum = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        if ( fi >= N )
            break;
        vec2  c = vec2( 0.6 * sin( run * ( 0.4 + 0.1 * fi ) + 2.1 * fi ),
                        0.3 * cos( run * ( 0.33 + 0.12 * fi ) + 1.3 * fi ) );
        float life = 0.5 + 0.5 * cos( 6.2831853 * ( audioPhrasePos + fi / N ) );
        float on = smoothstep( 0.0, 0.5, life );
        float R = ( 0.28 + 0.14 * fract( fi * 0.618 ) ) * ( 0.4 + 0.6 * on );
        vec2  d = p - c;
        float an = atan( d.y, d.x );
        float rw = R
                   * ( 1.0
                       + wob
                             * ( 0.6 * sin( 3.0 * an + 5.0 * run + fi )
                                 + 0.4 * sin( 5.0 * an - 4.0 * run + 2.0 * fi ) ) );
        float x = length( d ) / rw;
        if ( x >= 1.0 )
            continue;
        float hgt = ( 1.0 - x * x ) * on;
        delta -= d * mag * hgt; // drawn toward the middle: magnified
        hsum += hgt;
        rim += exp( -pow( ( x - 0.97 ) / 0.03, 2.0 ) ) * on;
        dome += exp( -dot( d / R - vec2( -0.3, 0.35 ), d / R - vec2( -0.3, 0.35 ) ) / 0.03 ) * on;
    }
    vec2 seen = p + delta;
    vec3 col = tone( imgLod( seen * 0.6 + 0.5, 0.5 ), fh ) * ( 1.0 + 0.15 * hsum );
    col += famLight( fh, 0.6, 0.8 ) * ( 0.4 * rim + 0.35 * dome );
    finish( col );
}
