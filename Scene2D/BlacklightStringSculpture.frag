#version 330 core
/*****************************************************************************\
 *                              BlacklightStringSculpture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BLACKLIGHT STRING SCULPTURE: string art under black light: taut threads spanned between two moving rails form
 *  curved surfaces of glowing lines -- hyperbolic sheets and twisted bands -- several of them in depth, re-spanning
 *  themselves as the rails twist.
 *
 *  Each sheet is up to forty-eight threads from anchors spread round a lower rail to the anchors of an upper rail
 *  turned against it (the twist makes the hyperboloid's waist), projected in perspective, the threads fluorescing
 *  in shades of one colour family against the dark; nearer sheets brighter.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the rails' twist and tilt wander with the chord changes: the sheets re-span
 *    audioAdvance     -> the sculpture turns slowly (integrated)
 *    audioSwell       -> the threads' fluorescence
 *
 *  Knobs: threadP (how many threads per sheet), sheetP (how many sheets), hueP.  Distinct from StringArtChords,
 *  which
 *  is a flat chord picture.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float threadP; ///< Thread knob: how many threads per sheet, 0..1.
uniform float sheetP;  ///< Sheet knob: how many sheets, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A point of an anchor rail: an ellipse at its own height, tilted, its anchors spread round it.
 *
 * @param s     The rail parameter (0..1). (in)
 * @param top   1 for the upper rail, -1 for the lower. (in)
 * @param seed  The sheet's own shape. (in)
 * @param h     The harmony's wander. (in)
 *
 * @return
 *   The 3D point.
 **/
vec3 anchor( float s, float top, float seed, float h )
{
    float t = 6.2831853 * s + top * ( 1.2 + 0.6 * sin( 0.5 * h + seed ) ); // the twist between the rails
    vec3  a = vec3( 0.85 * cos( t ), 0.55 * top, 0.6 * sin( t ) );
    a.yz = rot2( 0.3 * sin( seed + 0.2 * h ) ) * a.yz;
    return a;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float threads = floor( 24.0 + 24.0 * clamp( threadP, 0.0, 1.0 ) );
    float sheets = 2.0 + 2.0 * clamp( sheetP, 0.0, 1.0 );
    float turn = 0.03 * sceneTime + 0.12 * audioAdvance;
    float glow_k = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.4 ) * 0.015;
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        float on = clamp( sheets - fk, 0.0, 1.0 );
        if ( on <= 0.0 )
            break;
        float best = 1e9;
        for ( int i = 0; i < 48; ++i )
        {
            if ( float( i ) >= threads )
                break;
            float s = ( float( i ) + 0.5 ) / threads;
            vec3  A = anchor( s, -1.0, 1.7 * fk, h ), B = anchor( s, 1.0, 1.7 * fk, h );
            A.xz = rot2( turn + fk ) * A.xz;
            B.xz = rot2( turn + fk ) * B.xz;
            vec2  off = 0.35 * vec2( sin( 1.9 * fk ), cos( 2.7 * fk ) );
            vec2  a = A.xy / ( 1.6 + A.z ) + off, b = B.xy / ( 1.6 + B.z ) + off;
            vec2  e = b - a;
            float t = clamp( dot( p - a, e ) / dot( e, e ), 0.0, 1.0 );
            best = min( best, length( p - a - e * t ) );
        }
        float g = exp( -pow( best / 0.0028, 2.0 ) ) + 0.25 * exp( -best / 0.012 );
        col += famLight( fh, fk / 3.0, 0.15 ) * g * glow_k * on * ( 1.0 - 0.15 * fk );
    }
    finish( col );
}
