#version 330 core
/*****************************************************************************\
 *                              BegoneDullCareFilmPaint.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEGONE DULL CARE FILM PAINT: after Norman McLaren: paint put straight onto the film strip -- washes, dabs and
 *  scratches -- running down through the picture; unlike the original's frame-by-frame flicker everything here
 *  flows: the strip runs continuously, so dabs and scratches slide past instead of jumping.
 *
 *  The washes are bands of warped noise in two or three colours of the photo, the dabs round blots, the scratches
 *  thin bright lines scraped through the paint; a faint row of sprocket holes runs at each side.  Colours from the
 *  photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the strip runs (integrated: faster with the music's drive)
 *    audioOnset     -> fresh dabs glow up
 *    audioRoughness -> more scratches
 *
 *  Knobs: washP (how much the washes swirl), dabP (how many dabs), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float washP; ///< Wash knob: how much the washes swirl, 0..1.
uniform float dabP;  ///< Dab knob: how many dabs, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A paint colour: one of three tones of the photo, calmed toward the colour family.
 *
 * @param k   Which tone, 0..1. (in)
 * @param fh  The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 paint( float k, float fh )
{
    vec3  c = imgLod( vec2( 0.2 + 0.6 * k, 0.35 + 0.3 * fract( k * 3.7 ) ), 5.5 );
    float l = luma( c );
    return mix( c * 1.4, famCol( fh, 0.1 + 0.8 * k ) * ( 0.5 + 0.9 * l ), 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float run = 0.08 * sceneTime + 0.35 * audioAdvance;
    vec2  q = vec2( p.x, p.y + run );
    // the washes: bands of warped noise, each its own tone
    float swirl = 0.3 + 0.7 * clamp( washP, 0.0, 1.0 );
    vec2  w = q * vec2( 1.6, 2.4 );
    w += swirl * vec2( fbm( w + 1.3 ), fbm( w.yx - 2.1 ) );
    float n1 = fbm( w ), n2 = fbm( w * 1.3 + 5.0 );
    vec3  col = paint( 0.15, fh ) * smoothstep( 0.45, 0.6, n1 ) * 0.9;
    col = mix( col, paint( 0.55, fh ), smoothstep( 0.5, 0.62, n2 ) * 0.8 );
    // the dabs: round blots on a lattice, each with a darker rim where the paint pooled
    vec2  g = q * vec2( 5.0, 5.0 );
    vec2  gid = floor( g );
    float hg = fract( sin( dot( gid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    if ( hg < 0.15 + 0.35 * clamp( dabP, 0.0, 1.0 ) )
    {
        vec2  c = gid + 0.5 + 0.3 * ( vec2( fract( hg * 7.3 ), fract( hg * 3.1 ) ) - 0.5 );
        float r = length( ( g - c ) * vec2( 1.0, 1.0 + 0.4 * fract( hg * 5.1 ) ) )
                  / ( 0.17 + 0.17 * fract( hg * 9.3 ) );
        float dab = smoothstep( 1.0, 0.85, r );
        vec3  dc = paint( fract( hg * 2.7 ), fh )
                   * ( 1.1 + 0.8 * clamp( audioOnset, 0.0, 1.0 ) * step( 0.6, fract( hg * 13.0 ) ) );
        col = mix( col, dc, dab );
        col *= 1.0 - 0.4 * exp( -pow( ( r - 0.95 ) / 0.06, 2.0 ) );
    }
    // the scratches: thin bright lines scraped through, running with the strip, slightly wavering
    float sc = 0.0;
    for ( int i = 0; i < 6; ++i )
    {
        float fi = float( i );
        float x = -0.85 + 1.7 * fract( 0.618 * fi + 0.37 ) + 0.02 * sin( q.y * ( 3.0 + fi ) + fi );
        float on = step( fi, 1.0 + 5.0 * clamp( audioRoughness, 0.0, 1.0 ) );
        float len = smoothstep( 0.0, 0.15, fract( q.y * 0.3 + 0.17 * fi ) )
                    * smoothstep( 1.0, 0.7, fract( q.y * 0.3 + 0.17 * fi ) );
        sc += exp( -pow( ( p.x - x ) / 0.0025, 2.0 ) ) * len * on;
    }
    col += famLight( fh, 0.5, 0.9 ) * sc * 0.8;
    // the sprocket holes at the sides
    vec2 sh = vec2( abs( p.x ) - 0.84, fract( q.y * 4.0 ) - 0.5 );
    col += famCol( fh, 0.5 ) * 0.08 * smoothstep( 0.03, 0.02, max( abs( sh.x ), abs( sh.y ) * 0.35 ) );
    finish( col );
}
