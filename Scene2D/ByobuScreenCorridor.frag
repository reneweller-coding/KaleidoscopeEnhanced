#version 330 core
/*****************************************************************************\
 *                              ByobuScreenCorridor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BYOBU SCREEN CORRIDOR: a corridor lined with painted folding screens, the photo painted across their panels,
 *  that fold shut and open again with the bars -- light from behind the screens leaking through the gaps as they
 *  open -- over a dark polished floor.
 *
 *  The walls are the planes beside the eye; each screen is four panels whose shading alternates with the fold's
 *  angle, so folding shows as light and shade, and between screens a gap opens with the fold; the fold follows the
 *  bar's phase as a cosine, so it opens and closes smoothly once a bar.  The floor mirrors the walls' light softly.
 *  The paintings are the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase -> the screens fold shut and open once a bar, the gaps letting the light through
 *    audioAdvance  -> the walk down the corridor (integrated)
 *    audioSwell    -> the light behind the screens
 *
 *  Knobs: panelP (the panels' width), foldP (how far they fold), hueP.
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
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float panelP; ///< Panel knob: the panels' width, 0..1.
uniform float foldP;  ///< Fold knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A wall of folding screens at a place.
 *
 * @param zw    The place along the corridor. (in)
 * @param y     The height on the wall (floor at 0). (in)
 * @param side  Which wall (-1 left, +1 right). (in)
 * @param P     A panel's width. (in)
 * @param open  How far the screens are folded open (0..1). (in)
 * @param px    A pixel's length along the wall here. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   The wall's light.
 **/
vec3 screens( float zw, float y, float side, float P, float open, float px, float fh )
{
    float S = 4.0 * P + 0.25; // a screen and the gap after it
    float sid = floor( zw / S ), x = zw - sid * S;
    float gap = 0.04 + 0.2 * open; // the gap grows as the screens fold
    float panel_w = ( S - gap ) / 4.0;
    float pi = floor( x / panel_w ), px0 = x - pi * panel_w;
    vec3  behind = famLight( fh, 0.7, 0.4 ) * ( 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    if ( x > S - gap || y > 1.35 || y < 0.05 )
        return behind * smoothstep( 1.6, 0.9, y ) * 0.8;
    // the painting: the photo across the screen's four panels
    vec2 puv = vec2( ( x / ( S - gap ) ) * 0.8 + 0.1, 0.15 + 0.7 * y / 1.4 );
    puv.x = side > 0.0 ? puv.x : 1.0 - puv.x;
    puv += vec2( 0.31, 0.17 ) * mod( sid, 3.0 );
    vec3  paint = tone( imgLod( 1.0 - abs( fract( 0.5 * ( puv ) ) * 2.0 - 1.0 ), 1.5 ), fh );
    float ang = 0.15 + 0.6 * open; // the fold's angle
    float shade = 0.65 + 0.35 * sin( ang ) * ( mod( pi, 2.0 ) < 0.5 ? 1.0 : -1.0 );
    float hinge = exp( -pow( min( px0, panel_w - px0 ) / ( 1.5 * px + 0.002 ), 2.0 ) );
    float frame = exp( -pow( min( abs( y - 0.05 ), abs( y - 1.35 ) ) / ( 1.5 * px + 0.004 ), 2.0 ) );
    return paint * shade * 0.8 - paint * hinge * 0.4 + famLight( fh, 0.6, 0.6 ) * frame * 0.3;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float W = 0.9, Floor = -0.55, F = 1.2;
    float       walk = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       P = 0.35 + 0.2 * clamp( panelP, 0.0, 1.0 );
    float       bp = clamp( audioBarPhase, 0.0, 1.0 );
    float       open = ( 0.5 - 0.5 * cos( 6.2831853 * bp ) ) * ( 0.5 + 0.5 * clamp( foldP, 0.0, 1.0 ) );
    vec3        col = famCol( fh, 0.45 ) * 0.02;
    float       z_wall = W * F / max( abs( p.x ), 1e-4 );
    float       z_floor = p.y < 0.0 ? -Floor * F / -p.y : 1e9;
    if ( z_wall < z_floor )
    {
        float y = p.y * z_wall / F - Floor;
        float px = z_wall * z_wall / ( W * F ) / resolution.y;
        col = screens( z_wall + walk, y, sign( p.x ), P, open, px, fh ) * exp( -0.07 * z_wall );
    }
    else
    {
        // the floor: dark polished wood mirroring the screens' light
        float x = p.x * z_floor / F;
        float z_m = W * F / max( abs( p.x ), 1e-4 );
        float y_m = -( p.y * z_m / F - Floor );
        vec3 mirror = y_m > 0.0 && y_m < 1.6 ? screens( z_m + walk, y_m, sign( p.x ), P, open, 0.01, fh ) : vec3( 0.0 );
        float grain = 0.8 + 0.2 * valueNoise2( vec2( x * 20.0, ( z_floor + walk ) * 1.5 ) );
        col = famCol( fh, 0.3 ) * 0.05 * grain + mirror * 0.25 * exp( -0.07 * z_m ) * exp( -1.5 * abs( y_m ) * 0.3 );
        col *= exp( -0.05 * z_floor );
    }
    col += famLight( fh, 0.6, 0.6 ) * exp( -length( p - vec2( 0.0, 0.05 ) ) * 7.0 ) * 0.25;
    finish( max( col, vec3( 0.0 ) ) );
}
