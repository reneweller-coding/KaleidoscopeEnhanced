#version 330 core
/*****************************************************************************\
 *                              FischingerOpticalPoem.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FISCHINGER OPTICAL POEM: after Oskar Fischinger's "An Optical Poem": circles, discs and bars fill a deep space
 *  in rows and swarms -- they approach out of the depth, circle each other and fall into order exactly with the
 *  music, then scatter again.
 *
 *  Three groups of twenty-four shapes each move between a scattered swarm and an ordered figure (a row, a ring, a
 *  spiral), the blend following the phrase; every shape has a depth, so the near ones are large and soft and the
 *  far ones small and sharp.  The shapes' colours are shades of one colour family from the photo, one of them a
 *  pale near-white, as in the film.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos     -> the groups fall into order toward a phrase's middle and scatter toward its end (smooth)
 *    audioSectionId/Age -> every new section gives each group another figure (row, ring or spiral; over six
 *    seconds)
 *    audioBass/Mid/High -> each group's light follows its band
 *    audioAdvance       -> the swarms drift and the figures turn (integrated)
 *
 *  Knobs: sizeP (the shapes' size), depthP (how deep the space is), hueP.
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
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioBass;        ///< Bass band level (60-150 Hz), 0..1.
uniform float audioMid;         ///< Mid band level (500-2000 Hz), 0..1.
uniform float audioHigh;        ///< High band level (above 6 kHz), 0..1.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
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

/**  A shape's ordered place in a figure.
 *
 * @param fig  0 a row, 1 a ring, 2 a spiral. (in)
 * @param i    The shape's number in its group, 0..23. (in)
 * @param g    The group. (in)
 * @param t    The figure's turn. (in)
 *
 * @return
 *   The place (xy) and the depth (z).
 **/
vec3 figurePlace( float fig, float i, float g, float t )
{
    float u = i / 23.0;
    if ( fig < 0.5 )
        return vec3( -0.85 + 1.7 * u, 0.32 * ( g - 1.0 ), 1.0 + 0.4 * g );
    if ( fig < 1.5 )
    {
        float a = 6.2831853 * u + t * ( g - 1.0 + 0.5 );
        return vec3( 0.38 * cos( a ), 0.38 * sin( a ) * 0.9, 1.0 + 0.6 * g + 0.2 * sin( a ) );
    }
    float a = 12.566 * u + t;
    return vec3( ( 0.08 + 0.4 * u ) * cos( a ), ( 0.08 + 0.4 * u ) * sin( a ), 0.8 + 1.5 * u + 0.3 * g );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float size = 0.03 + 0.03 * clamp( sizeP, 0.0, 1.0 );
    float deep = 1.0 + 2.0 * clamp( depthP, 0.0, 1.0 );
    float order = smoothstep( 0.1, 0.4, audioPhrasePos ) * ( 1.0 - smoothstep( 0.7, 0.95, audioPhrasePos ) );
    float m = smoothstep( 0.0, 6.0, audioSectionAge );
    float t = 0.05 * sceneTime + 0.25 * audioAdvance;
    vec3  col = famCol( fh, 0.45 ) * 0.025;
    for ( int g = 0; g < 3; ++g )
    {
        float fg = float( g );
        float fig_a = mod( max( audioSectionPrev, 0.0 ) + fg, 3.0 ),
              fig_b = mod( max( audioSectionId, 0.0 ) + fg, 3.0 );
        float band = g == 0 ? audioBass : g == 1 ? audioMid
                                                 : audioHigh;
        vec3  tint = g == 2 ? famLight( fh, 0.5, 0.85 ) : famCol( fh, 0.25 + 0.5 * fg );
        for ( int i = 0; i < 24; ++i )
        {
            float fi = float( i );
            float h1 = fract( sin( fi * 12.9898 + fg * 7.7 ) * 43758.5453 ),
                  h2 = fract( sin( fi * 78.233 + fg * 3.1 ) * 43758.5453 );
            float way = fract( h1 + h2 + 0.05 * t );
            vec3  swarm = vec3( 1.3 * ( h1 - 0.5 ) + 0.25 * sin( t * ( 0.5 + h2 ) + 6.0 * h1 ),
                                0.9 * ( h2 - 0.5 ) + 0.2 * cos( t * ( 0.4 + h1 ) + 6.0 * h2 ), 0.7 + deep * way );
            vec3  place = mix( figurePlace( fig_a, fi, fg, t ), figurePlace( fig_b, fi, fg, t ), m );
            vec3  at = mix( swarm, place, order );
            vec2  sp = at.xy / at.z;
            float r = size / at.z;
            float d;
            if ( g == 1 )
            {
                vec2 q = rot2( t + fi ) * ( p - sp ); // the bars
                d = length( max( abs( q ) - vec2( r * 2.2, r * 0.45 ), 0.0 ) );
            }
            else
            {
                d = length( p - sp ) - r; // circles and discs
                if ( g == 0 )
                    d = abs( d + 0.25 * r ) - 0.25 * r; // the first group: rings
            }
            float soft = 0.002 + 0.01 / at.z * ( at.z < 1.0 ? 2.0 : 0.3 );
            float cover = smoothstep( soft, -soft, d );
            cover *= mix( smoothstep( 0.0, 0.08, way ) * smoothstep( 1.0, 0.92, way ), 1.0, order ); // out of the depth
                                                                                                     // and back into
                                                                                                     // it, unseen
            col = mix( col, tint * ( 0.5 + 0.9 * clamp( band, 0.0, 1.0 ) ) * ( 1.2 / at.z ), cover * 0.9 );
        }
    }
    finish( famExpose( col, 2.70, 0.70, 0.03, fh ) );
}
