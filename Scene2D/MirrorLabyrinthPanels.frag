#version 330 core
/*****************************************************************************\
 *                              MirrorLabyrinthPanels.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MIRROR LABYRINTH PANELS: a grid of square mirror panels, each turning about its vertical axis at its own moment
 *  -- a wave of turning runs through the grid in time with the bar -- so the photo appears in strips and flip
 *  images: a panel seen at an angle shows the reflected picture squeezed and shifted, and when it turns past
 *  edge-on it shows its other side, which reflects the photo shown before.
 *
 *  Optics: a panel at the angle a appears cos(a) wide; its reflection is the picture seen from 2a further round.
 *  One colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase -> the wave of turning runs through the grid, one sweep per bar (continuous)
 *    audioSwell    -> how far each panel turns
 *    audioAdvance  -> the pictures drift (integrated)
 *
 *  Knobs: panelP (the panels' size), waveP (the wave's direction), hueP.  Distinct from KineticMirrorHexagonArray,
 *  which has hexagonal mirrors.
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
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float     panelP;     ///< Panel knob: the panels' size, 0..1.
uniform float     waveP;      ///< Wave knob.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.12 + 0.1 * clamp( panelP, 0.0, 1.0 );
    float reach = 0.6 + 1.4 * clamp( audioSwell, 0.0, 1.0 );
    float drift = 0.02 * sceneTime + 0.08 * audioAdvance;
    vec2  dir = normalize( vec2( cos( 3.0 * clamp( waveP, 0.0, 1.0 ) ), sin( 3.0 * clamp( waveP, 0.0, 1.0 ) ) ) );
    vec2  cid = floor( p / S );
    vec2  f = fract( p / S ) - 0.5;
    vec2  centre = ( cid + 0.5 ) * S;
    // the panel's angle: a wave running through the grid once per bar (smooth, it wraps with the bar)
    float wave = sin( 6.2831853 * ( audioBarPhase - dot( centre, dir ) * 0.8 ) );
    float a = reach * 1.2 * wave; // -reach .. reach (radians, up to past edge-on)
    float w = cos( a );
    // the panel seen at an angle: cos(a) wide; outside that the dark gap behind it
    // (since 04.12.2026 the panel's borders are a pixel soft, the squeezed picture is read at its mip, and edge-on the
    // panel keeps a thickness of about three pixels: hard step() borders and the fixed mip 0.8 of a picture squeezed
    // to cos(a) gave 38 blinking-tile frames on the bench with the event piece, 21 after this; and at a swell above
    // 0.5 the panel would shrink to nothing past edge-on, its edge light below on a sliver under a pixel)
    float pxf = 1.0 / ( resolution.y * S );
    float hw = max( 0.5 * abs( w ) * 0.94, 1.5 * pxf );
    float inside = ( 1.0 - smoothstep( hw - pxf, hw + pxf, abs( f.x ) ) )
                   * ( 1.0 - smoothstep( 0.47 - pxf, 0.47 + pxf, abs( f.y ) ) );
    float u = clamp( f.x / max( abs( w ), 0.05 ), -0.5, 0.5 );
    // the squeezed picture at a matching mip: a panel cos(a) wide shows the photo 1/cos(a) narrower
    float lod = 0.8 + log2( 1.0 / max( abs( w ), 0.05 ) );
    // the reflection: the picture seen 2a further round, squeezed; the back side shows the photo before
    // (the turn shifts the picture by 0.12 since 04.12.2026: at 0.6 a panel turning with the bar slid the photo by a
    // tenth of its width a frame, and its light changed tile by tile -- the 21 blinking-tile frames left on the bench
    // with the event piece after the fix above; 0 after this)
    vec2 uv = vec2( centre.x * 0.8 + u * S * 0.8 + 0.12 * sin( 2.0 * a ) + drift, centre.y * 0.8 + f.y * S * 0.8 )
              + 0.5;
    vec3 pic = w > 0.0 ? imgLod( uv, lod ) : imgB( uv, lod );
    vec3 col = famCol( fh, 0.15 + 0.7 * luma( pic ) ) * ( 0.25 + 1.2 * luma( pic ) ) * ( 0.35 + 0.65 * abs( w ) );
    // the panel's edge catches the light as it passes edge-on
    // (over |cos a| < ~0.25 since 04.12.2026: 0.08 was one frame of the turn at a bar's speed and a swell above 0.5)
    col += famLight( fh, 0.6, 0.6 ) * exp( -pow( abs( w ) / 0.22, 2.0 ) ) * 0.6;
    col *= inside;
    col += famCol( fh, 0.4 ) * 0.025;
    finish( col );
}
