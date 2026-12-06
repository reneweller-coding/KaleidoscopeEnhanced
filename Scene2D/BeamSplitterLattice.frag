#version 330 core
/*****************************************************************************\
 *                              BeamSplitterLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BEAM SPLITTER LATTICE: a lattice of half-silvered plates set at forty-five degrees; a beam of light enters and
 *  is split at every plate -- half goes straight on, half turns -- so it branches into a glowing tree that keeps
 *  overlapping itself into a diamond of light.
 *
 *  The intensity on a segment is the chance of a random walk reaching it: after i straight and j turned passes, C(i +
 *  j, j) / 2^(i + j), evaluated through log-gamma (Stirling), so the light concentrates along the diamond's
 *  middle and thins toward its sides.  The plates' tilt shears the lattice. One colour family from the photo; each
 *  source its own shade.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the plates tilt with the chord changes: the lattice shears, the tree leans
 *    audioOnset       -> a second beam enters from the other side and fades
 *    audioAdvance     -> light pulses run along the beams (integrated)
 *
 *  Knobs: cellP (the lattice's mesh), spreadP (how far the tree spreads before it fades), hueP.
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
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP;   ///< Cell size knob, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The logarithm of n!
 *
 * @param n  The number. (in)
 *
 * @return
 *   log(n!).
 *
 * (Stirling with the first correction, exact enough from 0).
 **/
float logFact( float n )
{
    n = max( n, 0.0 ) + 1.0;
    return ( n - 0.5 ) * log( n ) - n + 0.9189385 + 1.0 / ( 12.0 * n );
}

/**  The light of a beam entering at the lattice point (0, 0) heading +x: on the segment around lattice point (i, j).
 *
 * @param i  Straight passes. (in)
 * @param j  Turned passes. (in)
 *
 * @return
 *   The share of the light there.
 **/
float walkShare( float i, float j )
{
    if ( i < 0.0 || j < 0.0 )
        return 0.0;
    float n = i + j;
    return exp( logFact( n ) - logFact( i ) - logFact( j ) - n * 0.6931472 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float S = 0.05 + 0.04 * clamp( cellP, 0.0, 1.0 );
    float shear = 0.25 * sin( 0.7 * h ) + 0.1 * sin( 0.31 * h + 1.0 );
    float run = 0.6 * audioAdvance + 0.04 * sceneTime;
    float spread = 0.6 + 0.8 * clamp( spreadP, 0.0, 1.0 );
    // lattice coordinates: the beam enters at the left edge's middle, heading right; turned beams head up
    mat2 lat = mat2( 1.0, 0.0, shear, 1.0 );
    vec2 g = inverse( lat ) * ( p - vec2( -0.85, -0.42 ) ) / S;
    vec3 col = famCol( fh, 0.5 ) * 0.02;
    for ( int src = 0; src < 2; ++src )
    {
        vec2 q = src == 0 ? g : vec2( g.x, -( g.y - ( 0.84 / S ) ) ); // the second beam enters from the top, heading
                                                                      // down
        // The second source shines with the slow swell and a little of the onset: on the onset alone its whole
        // interference lattice came and went with every note (23 jumps in 43 s on the catalogue bench, 03.12.2026).
        float amp = src == 0 ? 1.0 : 0.3 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) + 0.3 * clamp( audioOnset, 0.0, 1.0 );
        if ( amp < 0.01 )
            continue;
        vec2 c = floor( q + 0.5 );
        vec2 f = q - c;
        // horizontal segments (straight beams) and vertical segments (turned beams) through the lattice points
        float d_h = abs( f.y ), d_v = abs( f.x );
        float sh_h = walkShare( c.x, c.y ), sh_v = walkShare( c.x, c.y );
        float w = 0.06;
        float g_h = exp( -pow( d_h / w, 2.0 ) ) * sh_h, g_v = exp( -pow( d_v / w, 2.0 ) ) * sh_v;
        float pulse = 0.7 + 0.3 * sin( 6.2831853 * ( 0.15 * ( q.x + q.y ) - run ) );
        float fade = exp( -( c.x + c.y ) / ( 40.0 * spread ) );
        float light = ( g_h + g_v ) * sqrt( c.x + c.y + 1.0 ) * pulse * fade * 2.5; // the diamond's middle stays bright
        // the plates: thin diagonal glints at the lattice points
        float plate = exp( -pow( abs( f.x - f.y ) / 0.03, 2.0 ) ) * step( length( f ), 0.3 )
                      * ( sh_h > 0.002 ? 0.25 : 0.0 );
        col += famLight( fh, src == 0 ? 0.3 : 0.7, 0.4 * min( light, 1.0 ) ) * ( light + plate ) * amp;
    }
    finish( famExpose( col, 4.90, 0.90, 0.03, fh ) );
}
