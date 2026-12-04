#version 330 core
/*****************************************************************************\
 *                              LumiaWilfred.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LUMIA WILFRED: soft folded veils of light drift on a dark screen, as in Thomas Wilfred's Lumia: sheets of light
 *  turning in space so that where they fold over and are seen edge on they gather into bright creases, and where
 *  they face the eye they are faint and wide; the veils fold with the melody and glow brighter as the music swells.
 *
 *  A veil is a ribbon across the screen whose middle line and width wander slowly; within it the sheet is a surface
 *  of two slow waves, and it shines by how steeply it stands -- seen edge on it gathers its light into long
 *  creases; the waves' phase is a slow drift plus the melody's mean pitch over the last seconds, so the folds move
 *  with the tune.  Three veils in shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody[96] -> the veils fold with the melody (its mean over the last seconds)
 *    audioSwell      -> the veils' glow
 *    audioAdvance    -> the veils drift (integrated)
 *
 *  Knobs: veilP (the veils' width), foldP (how often they fold), hueP.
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
uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (lets a scrolling trace move
                                ///< smoothly).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float veilP; ///< Veil knob: the veils' width, 0..1.
uniform float foldP; ///< Fold knob, 0..1.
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

/**  The melody's recent mean pitch, every sample weighted by a window over its age so that samples enter and leave
 * without a jump.
 *
 * @param hi  The ring's next write index. (in)
 * @param ph  The progress toward the next sample (0..1). (in)
 *
 * @return
 *   The mean (0.5 where no melody sounded).
 **/
float melodyMean( int hi, float ph )
{
    float s = 0.0, n = 0.0;
    for ( int k = 0; k < 96; ++k )
    {
        float m = audioMelody[( hi + 95 - k ) % 96];
        float w = sin( 3.14159265 * clamp( ( float( k ) + ph ) / 96.0, 0.0, 1.0 ) ) * step( 0.001, m );
        s += w * m;
        n += w;
    }
    // (eased in with the weight of the notes heard: switched at a weight of 0.01 the mean went from 0.5 to the first
    // note after a pause in one frame -- 04.12.2026)
    return mix( 0.5, s / max( n, 1e-4 ), smoothstep( 0.0, 0.5, n ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    int   hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float mel = melodyMean( hi, clamp( audioMelodyPhase, 0.0, 1.0 ) );
    float run = 0.05 * sceneTime + 0.2 * audioAdvance;
    float wv = 0.18 + 0.15 * clamp( veilP, 0.0, 1.0 );
    float nfold = 1.5 + 2.0 * clamp( foldP, 0.0, 1.0 );
    float glow = 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.4 ) * 0.015;
    for ( int k = 0; k < 3; ++k )
    {
        float fk = float( k );
        float x = p.x;
        float mid = 0.25 * sin( 0.9 * x + run * ( 0.7 + 0.2 * fk ) + 2.1 * fk ) + 0.12 * sin( 2.3 * x - run * 0.5 + fk )
                    + ( fk - 1.0 ) * 0.18;
        float w = wv * ( 0.8 + 0.4 * sin( 1.7 * x + run + 3.0 * fk ) );
        float v = ( p.y - mid ) / w;
        float mask = exp( -v * v * 1.2 );
        // the veil's surface: where it stands steep it is seen edge on and gathers its light into creases
        float ph = run * ( 0.5 + 0.15 * fk ) + 6.0 * ( mel - 0.5 ) + 1.3 * fk;
        float a1 = 2.0 * nfold, b1 = 0.8 * nfold, a2 = 1.3 * nfold, b2 = 1.7 * nfold;
        float c1 = cos( a1 * p.x + b1 * p.y + ph ), c2 = cos( a2 * p.x - b2 * p.y - 0.7 * ph + 1.9 * fk );
        vec2  g = ( 2.0 / a1 ) * c1 * vec2( a1, b1 ) + ( 1.5 / a2 ) * c2 * vec2( a2, -b2 );
        float steep = dot( g, g );
        float crease = pow( steep / ( 1.0 + steep ), 6.0 );
        vec3  c = famLight( fh, 0.25 + 0.25 * fk, 0.25 + 0.35 * crease );
        col += c * mask * ( 0.05 + 0.85 * crease ) * glow;
    }
    finish( col );
}
