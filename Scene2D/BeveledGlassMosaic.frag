#version 330 core
/*****************************************************************************\
 *                              BeveledGlassMosaic.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEVELED GLASS MOSAIC: a window of bevelled glass panes in dark leading before the photo: the flat middle of each
 *  pane shows the picture almost straight, while its bevelled borders, cut at an angle, throw their strips of the
 *  picture sideways and fringe them with a little colour, so the photo is broken into prismatic pieces; the window
 *  slides slowly, and its panes grow or shrink with the chords.
 *
 *  A pane is a rectangle; its bevel shifts the picture by a constant step toward the pane's edge (the facets meet
 *  in mitred corners), the three colours a little apart.  Two windows of different pane sizes are cross-faded as
 *  the harmony changes.  The photo's colours, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the window slides (integrated)
 *    audioHarmAdvance -> the panes' size: every chord change cross-fades to a window of another pane size
 *
 *  Knobs: paneP (the panes' base size), bevelP (the bevels' width), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float paneP;  ///< Pane knob: the panes' base size, 0..1.
uniform float bevelP; ///< Bevel knob: the bevels' width, 0..1.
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

/**  The photo seen through one window of bevelled panes.
 *
 * @param p      The place on screen. (in)
 * @param S      The panes' size. (in)
 * @param slide  The window's slide. (in)
 * @param bev    The bevels' width (in pane units). (in)
 * @param fh     The colour family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 window( vec2 p, float S, vec2 slide, float bev, float fh )
{
    vec2  q = ( p + slide ) / ( S * vec2( 1.0, 0.72 ) );
    vec2  f = fract( q ) - 0.5;
    float e = 0.5 - max( abs( f.x ), abs( f.y ) ); // the distance to the pane's edge
    vec2  dir = abs( f.x ) > abs( f.y ) ? vec2( sign( f.x ), 0.0 ) : vec2( 0.0, sign( f.y ) );
    float on_bev = smoothstep( bev, bev - 0.012, e );
    vec2  sh = dir * 0.09 * on_bev;
    vec2  uv = p * 0.6 + 0.5;
    vec3  c = vec3( imgLod( uv + sh * 1.12, 0.5 ).r, imgLod( uv + sh, 0.5 ).g, imgLod( uv + sh * 0.88, 0.5 ).b );
    c = tone( c, fh );
    c *= 0.85 + 0.45 * on_bev * dot( dir, normalize( vec2( -0.5, 0.7 ) ) );
    c += famLight( fh, 0.6, 0.85 ) * exp( -pow( ( e - bev ) / 0.006, 2.0 ) ) * 0.2; // the facet's crease catches light
    float lead = smoothstep( 0.012, 0.024, e );
    return mix( famCol( fh, 0.4 ) * 0.03, c, lead );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S0 = 0.22 + 0.12 * clamp( paneP, 0.0, 1.0 );
    float bev = 0.1 + 0.1 * clamp( bevelP, 0.0, 1.0 );
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    vec2  slide = vec2( 0.6, 0.25 ) * ( 0.02 * sceneTime + 0.08 * audioAdvance );
    float s_a = S0 * ( 0.75 + 0.5 * fract( hk * 0.618034 ) ),
          s_b = S0 * ( 0.75 + 0.5 * fract( ( hk + 1.0 ) * 0.618034 ) );
    vec3  col = ( 1.0 - hm ) * window( p, s_a, slide, bev, fh ) + hm * window( p, s_b, slide, bev, fh );
    finish( col );
}
