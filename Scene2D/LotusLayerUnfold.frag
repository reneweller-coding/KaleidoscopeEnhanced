#version 330 core
/*****************************************************************************\
 *                              LotusLayerUnfold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LOTUS LAYER UNFOLD: a mandala that unfolds like a lotus flower: five layers of petals, each with its own number
 *  of petals, open one after another from the outside in over each phrase and close again, their edges glowing; the
 *  petal count changes with the chords.
 *
 *  A petal is the region in its sector whose half-width swells from the base to the middle and closes at the tip
 *  (sin(pi r / R)^0.7); a layer's tip radius grows as it opens; the layers lie over one another, the outer ones
 *  behind.  The petals are shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos   -> the layers open one after another over each phrase and close again
 *    audioHarmAdvance -> the number of petals changes with the chords (cross-faded)
 *    audioAdvance     -> the layers turn slowly, each its own way (integrated)
 *    audioSwell       -> the edges' glow
 *
 *  Knobs: sizeP (the flower's size), petalP (the base number of petals), hueP.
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
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float petalP; ///< Petal knob: the base number of petals, 0..1.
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

/**  The whole lotus for one base petal count.
 *
 * @param p      The place on screen. (in)
 * @param nb     The base petal count. (in)
 * @param clock  The phrase's clock, 0 closed .. 1 open. (in)
 * @param turn   The layers' turning. (in)
 * @param size   The flower's size. (in)
 * @param glow   The edges' glow. (in)
 * @param fh     The colour family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 lotus( vec2 p, float nb, float clock, float turn, float size, float glow, float fh )
{
    float r = length( p ), a0 = atan( p.y, p.x );
    vec3  col = famCol( fh, 0.45 ) * 0.02 + tone( imgLod( p * 0.4 + 0.5, 5.0 ), fh ) * 0.06;
    for ( int k = 0; k < 5; ++k )
    { // the outer layers first (behind)
        float fk = float( k );
        float n = nb + 2.0 * fk;
        float open = smoothstep( 0.1 * fk, 0.1 * fk + 0.5, clock );
        float R = size * ( 1.25 - 0.2 * fk ) * ( 0.3 + 0.7 * open );
        float sec = 6.2831853 / n;
        float a = mod( a0 + turn * ( mod( fk, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.5 + 0.2 * fk ) + 0.5 * sec * fk, sec )
                  - 0.5 * sec;
        float x = r / R;
        if ( x >= 1.0 )
            continue;
        float w = 0.48 * sec * pow( max( sin( 3.14159265 * x ), 0.0 ), 0.7 );
        float d = ( w - abs( a ) ) * r; // how far inside the petal's edge
        float inside = smoothstep( 0.0, 0.004, d );
        vec3  pc = mix( famCol( fh, 0.2 + 0.15 * fk ), tone( imgLod( p * 0.6 + 0.5, 2.0 ), fh ), 0.35 )
                   * ( 0.25 + 0.6 * x );
        pc += famLight( fh, 0.6, 0.7 ) * exp( -pow( d / 0.004, 2.0 ) ) * glow;
        pc += famLight( fh, 0.5, 0.5 ) * exp( -pow( abs( a ) * r / 0.002, 2.0 ) ) * 0.12 * inside; // the petal's midrib
        col = mix( col, pc, inside * 0.92 );
    }
    col += famLight( fh, 0.7, 0.8 ) * exp( -r * r / 0.003 ) * 0.8; // the seed pod
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float size = 0.65 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    float n0 = 5.0 + floor( 3.0 * clamp( petalP, 0.0, 1.0 ) );
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float n_a = n0 + mod( hk, 3.0 ), n_b = n0 + mod( hk + 1.0, 3.0 );
    float clock = 0.5 - 0.5 * cos( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    float turn = 0.01 * sceneTime + 0.04 * audioAdvance;
    float glow = 0.4 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = ( 1.0 - hm ) * lotus( p, n_a, clock, turn, size, glow, fh )
                + hm * lotus( p, n_b, clock, turn, size, glow, fh );
    finish( col );
}
