#version 330 core
/*****************************************************************************\
 *                              ObjectCellKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OBJECT CELL KALEIDOSCOPE: the classic kaleidoscope worked out as optics -- an object cell of tumbling glass
 *  pieces, beads and oil bubbles behind three mirrors set as a triangle; the eye looks down the tube and every
 *  mirror shows the cell again, each image of an image a little darker (the mirrors lose a tenth of the light at
 *  every bounce) and a little softer, the seams where mirrors meet a fine dark line.
 *
 *  A view ray is folded back into the triangle across whichever side it crossed, counting the bounces.  The glass
 *  takes its shades from one colour family, its light from the photo shining through it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance        -> the pieces tumble (integrated)
 *    audioSectionId/Age  -> every new section turns the object cell a step further (over six seconds)
 *    audioKick           -> shakes the smallest pieces only (beads), never the view
 *
 *  Knobs: pieceP (how many pieces), sizeP (the triangle's size on screen), hueP.  Distinct from Kaleidoscope, which
 *  folds the photo itself.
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
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float pieceP; ///< Piece knob: how many pieces, 0..1.
uniform float sizeP;  ///< Size knob, 0..1.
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/**  Fold a point into the equilateral triangle (side 1, centre at 0, one side at the bottom) by reflecting it across
 * the side it lies beyond, again and again.
 *
 * @param p  The point. (in)
 * @param n  Returns how many reflections it took. (out)
 * @param e  Returns the distance to the nearest side (the seams). (out)
 *
 * @return
 *   The point inside the triangle.
 **/
vec2 triFold( vec2 p, out float n, out float e )
{
    const vec2  N0 = vec2( 0.0, -1.0 ), N1 = vec2( 0.8660254, 0.5 ), N2 = vec2( -0.8660254, 0.5 );
    const float H = 0.2886751; // the inradius of a triangle of side 1
    n = 0.0;
    for ( int i = 0; i < 48; ++i )
    {
        float d0 = dot( p, N0 ) - H, d1 = dot( p, N1 ) - H, d2 = dot( p, N2 ) - H;
        float dm = max( d0, max( d1, d2 ) );
        if ( dm <= 0.0 )
            break;
        vec2 nn = dm == d0 ? N0 : dm == d1 ? N1
                                           : N2;
        p -= 2.0 * dm * nn;
        n += 1.0;
    }
    e = -max( dot( p, N0 ) - H, max( dot( p, N1 ) - H, dot( p, N2 ) - H ) );
    return p;
}

/**  The object cell at a point: glass pieces (soft polygons), beads and oil bubbles, as colour and coverage.
 *
 * @param q     The point in the cell (the triangle's frame). (in)
 * @param tumb  The tumbling phase. (in)
 * @param turn  The cell's turn. (in)
 * @param cnt   How many pieces. (in)
 * @param fh    The colour family. (in)
 *
 * @return
 *   The light coming through (rgb) and how much glass is there (a).
 **/
vec4 objectCell( vec2 q, float tumb, float turn, float cnt, float fh )
{
    q = rot2( turn ) * q;
    vec3  light = vec3( 0.0 );
    float cover = 0.0;
    float kick = clamp( audioKick, 0.0, 1.0 );
    for ( int i = 0; i < 28; ++i )
    {
        float fi = float( i );
        if ( fi >= cnt )
            break;
        float h1 = fract( sin( fi * 12.9898 ) * 43758.5453 ), h2 = fract( sin( fi * 78.233 ) * 43758.5453 );
        // each piece wanders the cell on its own slow loop and turns
        vec2  c = 0.42
                  * vec2( sin( tumb * ( 0.3 + 0.4 * h1 ) + 6.2831853 * h2 ),
                          cos( tumb * ( 0.25 + 0.35 * h2 ) + 6.2831853 * h1 ) );
        float kind = fract( h1 * 7.0 );
        float r = kind < 0.6 ? 0.04 + 0.11 * h2 * h2 : 0.02 + 0.025 * h2;
        if ( kind >= 0.6 )
            c += 0.012 * kick * vec2( sin( 37.0 * fi + 9.0 * tumb ), cos( 53.0 * fi + 7.0 * tumb ) );
        vec2  d = rot2( tumb * ( 0.5 + h2 ) + fi ) * ( q - c );
        float sd;
        if ( kind < 0.6 )
        { // a glass piece: a soft polygon of 3..6 sides
            float m = 3.0 + floor( 4.0 * h2 );
            float a = atan( d.y, d.x ), seg = 6.2831853 / m;
            float ca = cos( seg * 0.5 );
            sd = length( d ) * cos( mod( a + 0.5 * seg, seg ) - 0.5 * seg ) - r * ca;
        }
        else
        {
            sd = length( d ) - r; // a bead or a bubble
        }
        float cov = 1.0 - smoothstep( -0.004, 0.004, sd );
        vec3  photo = imgLod( c * 0.9 + 0.5, 2.0 );
        vec3  glass = famCol( fh, 0.1 + 0.8 * h1 ) * ( 0.5 + 1.1 * luma( photo ) ) * ( 0.7 + 0.6 * fract( h2 * 5.1 ) );
        if ( kind > 0.85 )
        { // an oil bubble: only its rim, iridescent within the family
            float rim = exp( -pow( sd / 0.006, 2.0 ) );
            light += famLight( fh, fract( h1 + 4.0 * length( d ) ), 0.4 ) * rim * 0.8;
            cover = max( cover, rim * 0.5 );
        }
        else
        {
            float edge = exp( -pow( sd / 0.003, 2.0 ) ); // the bevelled edge catches the light
            light = mix( light, light * 0.4 + glass, cov * 0.7 ) + famLight( fh, h1, 0.6 ) * edge * 0.45;
            cover = max( cover, cov );
        }
    }
    return vec4( light, cover );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float S = 0.38 + 0.3 * clamp( sizeP, 0.0, 1.0 ); // the triangle's side on screen
    float cnt = 14.0 + 14.0 * clamp( pieceP, 0.0, 1.0 );
    float tumb = 0.05 * sceneTime + 0.3 * audioAdvance;
    float turn = 0.7
                 * ( max( audioSectionPrev, 0.0 )
                     + smoothstep( 0.0, 6.0, audioSectionAge )
                           * ( max( audioSectionId, 0.0 ) - max( audioSectionPrev, 0.0 ) ) );
    float n, e;
    vec2  q = triFold( p / S, n, e );
    vec4  cell = objectCell( q, tumb, turn, cnt, fh );
    // the cell's back: frosted glass lit by the photo
    vec3 back = famCol( fh, 0.5 ) * ( 0.12 + 0.25 * luma( imgLod( q * 0.7 + 0.5, 4.0 ) ) );
    vec3 col = mix( back, cell.rgb, cell.a );
    // every bounce costs a tenth of the light; the seams where the mirrors meet are a fine dark line
    col *= pow( 0.9, n ) * smoothstep( 0.0, 0.006, e );
    finish( famExpose( col, 1.25, 1.00, 0.03, fh ) );
}
