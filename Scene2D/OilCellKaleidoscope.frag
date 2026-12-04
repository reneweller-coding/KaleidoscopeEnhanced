#version 330 core
/*****************************************************************************\
 *                              OilCellKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OIL CELL KALEIDOSCOPE: a kaleidoscope whose object cell is filled with oil: glitter and drops of colour sink
 *  slowly through it, tumbling, and three mirrors set as a triangle turn the cell into a flowing rosette.
 *
 *  Optics as in the real thing: the view ray is folded back into the triangle across the side it crossed, every
 *  bounce costs a tenth of the light, the mirrors' meeting lines are fine dark seams.  The drops are soft and
 *  translucent, the glitter round and sharp; both enter at the top of the cell and fade out at its bottom.  One
 *  colour family from the photo, the drops lit by the photo behind them.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance     -> the sinking: the music carries the fall (integrated; without music it creeps)
 *    audioHarmAdvance -> every chord change tilts the cell a little (the fall runs aslant)
 *    audioHat         -> the glitter glints (light)
 *
 *  Knobs: dropP (how many drops), glitterP (how much glitter), hueP.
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
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.

uniform float dropP;    ///< Drop knob: how many drops, 0..1.
uniform float glitterP; ///< Glitter knob: how much glitter, 0..1.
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
    float h = max( audioHarmAdvance, 0.0 );
    float tilt = 0.25 * sin( 0.7 * h ) + 0.1 * sin( 0.31 * h + 1.0 );
    float fall = 0.008 * sceneTime + 0.35 * sceneAdvance;
    float drops = 6.0 + 8.0 * clamp( dropP, 0.0, 1.0 );
    float glit = 0.3 + 0.6 * clamp( glitterP, 0.0, 1.0 );
    float n, e;
    vec2  q = triFold( p / 0.6, n, e );
    vec2  c = rot2( tilt ) * q;
    vec3  col = famCol( fh, 0.5 ) * ( 0.08 + 0.18 * luma( imgLod( q * 0.6 + 0.5, 4.0 ) ) );
    // the drops: soft blobs, each in its own column, falling through the cell (period 1.2, faded at the ends)
    for ( int i = 0; i < 14; ++i )
    {
        float fi = float( i );
        if ( fi >= drops )
            break;
        float h1 = fract( sin( fi * 12.9898 ) * 43758.5453 ), h2 = fract( sin( fi * 78.233 ) * 43758.5453 );
        float y = fract( h1 - fall * ( 0.6 + 0.8 * h2 ) );
        vec2  at = vec2( -0.4 + 0.8 * h2 + 0.05 * sin( 6.0 * y + fi ), 0.6 - 1.2 * y );
        float r = 0.07 + 0.07 * fract( h1 * 5.3 );
        float d = length( ( c - at ) * vec2( 1.0, 1.0 + 0.3 * sin( fi + 3.0 * y ) ) ) / r;
        float body = exp( -d * d * 2.2 ) * smoothstep( 0.0, 0.12, y ) * smoothstep( 1.0, 0.85, y );
        vec3  lit = famCol( fh, 0.15 + 0.7 * h1 ) * ( 0.5 + 0.9 * luma( imgLod( at * 0.8 + 0.5, 2.0 ) ) );
        col = mix( col, lit * 1.4, body * 0.85 );
        col += famLight( fh, h1, 0.7 ) * exp( -pow( ( d - 0.75 ) / 0.12, 2.0 ) ) * body * 0.15; // the drop's rim
    }
    // the glitter: round sparkles on a fine lattice, falling with the oil
    vec2  g = ( c + vec2( 0.0, fall * 0.9 ) ) * 28.0;
    vec2  gid = floor( g );
    float hg = fract( sin( dot( gid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    vec2  gat = gid + 0.5 + 0.35 * ( vec2( fract( hg * 7.3 ), fract( hg * 3.1 ) ) - 0.5 );
    float sp = exp( -dot( g - gat, g - gat ) * 30.0 ) * step( 1.0 - glit * 0.5, hg );
    float glint = 0.4 + 1.6 * clamp( audioHat, 0.0, 1.0 ) * step( 0.8, fract( hg * 11.0 ) );
    col += famLight( fh, fract( hg * 3.0 ), 0.7 ) * sp * glint;
    col *= pow( 0.9, n ) * smoothstep( 0.0, 0.006, e );
    finish( col );
}
