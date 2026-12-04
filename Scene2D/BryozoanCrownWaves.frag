#version 330 core
/*****************************************************************************\
 *                              BryozoanCrownWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BRYOZOAN CROWN WAVES: a colony of moss animals seen from above: a brick-laid lattice of small boxes, and from
 *  the opening of each a crown of glowing tentacles unfolds and is pulled back in -- in waves that roll across the
 *  colony with the music's rhythm, so whole bands of crowns open while others are gone into their boxes.
 *
 *  Each box is a rounded rectangle with glowing walls and a small round opening; its crown is a ring of thin
 *  tentacles reaching out to a length set by the wave, tipped with brighter points; neighbouring crowns overlap.
 *  The light is shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the waves of opening roll across the colony (integrated: with the music's rhythm and drive)
 *    audioSwell   -> the tentacles' glow
 *
 *  Knobs: boxP (the boxes' size), tentacleP (how many tentacles a crown has), hueP.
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

uniform float boxP;      ///< Box knob: the boxes' size, 0..1.
uniform float tentacleP; ///< Tentacle knob: how many tentacles a crown has, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float W = 0.11 + 0.05 * clamp( boxP, 0.0, 1.0 );
    float H = W * 0.62;
    float nt = floor( 10.0 + 6.0 * clamp( tentacleP, 0.0, 1.0 ) );
    float run = 0.3 * sceneTime + 1.2 * audioAdvance;
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.45 ) * 0.015;
    float row0 = floor( p.y / H );
    for ( int k = 0; k < 9; ++k )
    {
        float row = row0 + float( k / 3 ) - 1.0;
        float shift = mod( row, 2.0 ) < 0.5 ? 0.0 : 0.5;
        float ci = floor( p.x / W - shift ) + float( k % 3 ) - 1.0;
        vec2  ctr = vec2( ( ci + 0.5 + shift ) * W, ( row + 0.5 ) * H );
        float hz = hash21( vec2( ci, row ) );
        vec2  d = p - ctr;
        // the box: rounded walls round the cell (each box draws its own; they meet in the shared walls)
        if ( k == 4 || ( abs( d.x ) < 0.5 * W && abs( d.y ) < 0.5 * H ) )
        {
            vec2  e = abs( d ) - vec2( 0.5 * W, 0.5 * H ) + 0.012;
            float box = length( max( e, 0.0 ) ) + min( max( e.x, e.y ), 0.0 ) - 0.012;
            col += famCol( fh, 0.35 + 0.3 * hz ) * exp( -pow( box / 0.0025, 2.0 ) ) * 0.35;
        }
        // the crown: opening and closing in a wave across the colony
        vec2  orf = ctr + vec2( 0.0, 0.1 * H );
        float open = smoothstep( 0.15, 0.85, 0.5 + 0.5 * sin( dot( ctr, vec2( 5.0, 3.0 ) ) - run + 0.6 * hz ) );
        vec2  dd = p - orf;
        float r = length( dd ), an = atan( dd.y, dd.x );
        float lc = open * 0.85 * W;
        col += famCol( fh, 0.5 ) * exp( -pow( ( r - 0.012 ) / 0.003, 2.0 ) ) * 0.3; // the opening
        if ( lc > 0.003 && r < lc + 0.01 )
        {
            float ta = ( fract( an / 6.2831853 * nt + hz ) - 0.5 ) * 6.2831853 / nt * r;
            float tent = exp( -pow( ta / 0.0018, 2.0 ) ) * smoothstep( lc, lc * 0.85, r )
                         * smoothstep( 0.008, 0.02, r );
            float tip = exp( -( ta * ta + ( r - lc ) * ( r - lc ) ) / 0.00002 );
            col += famLight( fh, 0.4 + 0.3 * hz, 0.5 ) * ( tent * 0.7 + tip * 1.2 ) * glow * open;
        }
    }
    finish( col );
}
