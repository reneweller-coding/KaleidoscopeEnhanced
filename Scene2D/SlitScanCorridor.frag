#version 330 core
/*****************************************************************************\
 *                              SlitScanCorridor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SLIT SCAN CORRIDOR: the slit-scan corridor of "2001": two walls of coloured light patterns rushing past on
 *  either side, streaked into long bands by their speed, converging on a vanishing point ahead, endless.
 *
 *  On a wall at distance 1 from the axis a screen point at x sees depth 1 / |x| and height y / |x|; the pattern is
 *  a photo slice stretched along the depth and scrolled by the travel, with bright slots, so it streams.  The
 *  patterns are the photo's colours calmed toward one colour family; a new section swaps in the photo shown before.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance       -> the travel (integrated)
 *    audioSectionId/Age -> every new section crosses over to the other photo's patterns (over six seconds)
 *    audioSwell         -> the streaks' brightness
 *
 *  Knobs: streakP (how long the streaks are), slotP (how many slots of light), hueP.  Distinct from SlitScanPhoto
 *  (a
 *  time picture) and StargateWormhole (a ring).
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

uniform float     streakP;    ///< Streak knob: how long the streaks are, 0..1.
uniform float     slotP;      ///< Slot knob: how many slots of light, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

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


// ---- the second photo ----
/**  The second photo at a mip level: the photo shown before the current one, gliding over to the next when the photos
 * change (the app's two slots, mixed by photoBMix).
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param lod  The mip level: 0 full detail, ~4 a soft field. (in)
 *
 * @return
 *   The colour.
 **/
vec3 imgB( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    float m = smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) );
    return mix( textureLod( texPhotoB0, uv, lod ), textureLod( texPhotoB1, uv, lod ), m ).rgb;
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

/**  A wall's pattern at (depth, height).
 *
 * @param z      The depth. (in)
 * @param y      The height. (in)
 * @param side   -1 or 1. (in)
 * @param which  0 the current photo, 1 the photo before. (in)
 * @param sl     The streak's stretch. (in)
 * @param slots  The slots' count. (in)
 *
 * @return
 *   The colour.
 **/
vec3 wall( float z, float y, float side, float which, float sl, float slots )
{
    vec2 uv = vec2( 0.5 + 0.35 * tanh( y * 0.6 ), fract( z * sl * 0.03 ) * 0.8 + 0.1 );
    uv.x = mix( uv.x, 1.0 - uv.x, step( 0.0, side ) );
    vec3  c = which > 0.5 ? imgB( uv, 1.5 ) : imgLod( uv, 1.5 );
    float slot = pow( 0.5 + 0.5 * cos( slots * y + 2.0 * sin( 0.3 * z ) ), 6.0 );
    return c * ( 0.25 + 1.2 * slot );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float travel = 0.6 * sceneTime + 2.5 * audioAdvance;
    float sl = 0.4 + 0.8 * clamp( streakP, 0.0, 1.0 );
    float slots = 12.0 + 18.0 * clamp( slotP, 0.0, 1.0 );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float w_a = mod( max( audioSectionPrev, 0.0 ), 2.0 ), w_b = mod( max( audioSectionId, 0.0 ), 2.0 );
    float ax = max( abs( p.x ), 0.002 );
    float z = 0.6 / ax; // depth along the wall
    float y = p.y / ax; // height on the wall
    float side = sign( p.x );
    float zz = z + travel;
    vec3  c = mix( wall( zz, y, side, w_a, sl, slots ), wall( zz, y, side, w_b, sl, slots ), m );
    float l = luma( c );
    vec3  col = mix( c * 1.2, famCol( fh, 0.15 + 0.7 * l ) * ( 0.3 + 1.2 * l ), 0.45 );
    col *= ( 0.7 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * smoothstep( 60.0, 8.0, z )
           * smoothstep( 2.6, 1.2, abs( y ) );
    col += famLight( fh, 0.6, 0.7 ) * exp( -length( p ) * 9.0 ) * 0.4; // the vanishing point's glow
    finish( col );
}
