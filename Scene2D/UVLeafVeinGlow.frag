#version 330 core
/*****************************************************************************\
 *                              UVLeafVeinGlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  UV LEAF VEIN GLOW: a leaf under ultraviolet light, filling the picture: the chlorophyll in its tissue glows red,
 *  and the vein network -- midrib, slanting side veins, the fine net between them and, as the phrase goes on, the
 *  finest net of all -- carries pulses of light outward from the leaf's base in time with the music.
 *
 *  The side veins are slanted lines leaving the midrib; the net is the borders of a jittered Voronoi pattern at two
 *  scales; the pulses run with the distance from the base along midrib and side vein.  The red is pulled a little
 *  toward the photo's hue.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the pulses run out along the veins (integrated: with the music's drive)
 *    audioPhrasePos -> the finest net grows in over each phrase and fades again
 *    audioSwell     -> the tissue's glow
 *
 *  Knobs: veinP (the side veins' spacing), netP (the net's size), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float veinP; ///< Vein knob: the side veins' spacing, 0..1.
uniform float netP;  ///< Net knob: the net's size, 0..1.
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
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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

/**  The borders of a jittered Voronoi pattern: how close a place lies to the nearest border.
 *
 * @param x  The place (in cells). (in)
 *
 * @return
 *   The gap between the nearest and the second nearest site.
 **/
float netGap( vec2 x )
{
    vec2  gi = floor( x );
    float d1 = 9.0, d2 = 9.0;
    for ( int k = 0; k < 9; ++k )
    {
        vec2  cell = gi + vec2( float( k % 3 ) - 1.0, float( k / 3 ) - 1.0 );
        float dd = length( x - cell - 0.15 - 0.7 * hash22( cell ) );
        if ( dd < d1 )
        {
            d2 = d1;
            d1 = dd;
        }
        else if ( dd < d2 )
            d2 = dd;
    }
    return d2 - d1;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float sp = 0.12 + 0.08 * clamp( veinP, 0.0, 1.0 );
    float net = 0.045 + 0.03 * clamp( netP, 0.0, 1.0 );
    float run = 0.3 * sceneTime + 1.2 * audioAdvance;
    float grow = 0.5 - 0.5 * cos( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    float rh = fract( 0.2 * ( fract( fh + 0.5 ) - 0.5 ) + 1.0 ); // red, pulled a little toward the photo's hue
    vec2  q = rot2( 0.45 ) * p + vec2( 0.9, 0.0 );               // the leaf's base lies off the left edge
    float v = q.y - 0.08 * sin( 1.2 * q.x );                     // across the gently curved midrib
    float av = abs( v );
    // the side veins: slanted lines leaving the midrib
    float s = q.x - av * 1.1;
    float ks = floor( s / sp + 0.5 );
    float d_side = abs( s - ks * sp ) * 0.67;
    float side = exp( -pow( d_side / ( 0.0025 + 0.004 * exp( -av * 4.0 ) ), 2.0 ) ) * smoothstep( 0.05, 0.0, -s );
    float mid = exp( -pow( av / 0.006, 2.0 ) );
    float n3 = exp( -pow( netGap( q / net ) / 0.06, 2.0 ) );
    float n4 = exp( -pow( netGap( q / ( net * 0.38 ) + 7.0 ) / 0.08, 2.0 ) ) * grow;
    // the pulses: running out from the base along the midrib and then along the side veins
    float path = q.x + av * 1.3;
    float pulse = 0.35 + 0.65 * pow( 0.5 + 0.5 * cos( 6.2831853 * ( path * 2.5 - 0.3 * run ) ), 3.0 );
    float veins = max( max( mid, side ), max( 0.6 * n3, 0.4 * n4 ) );
    vec3  red = hsv2rgb( vec3( rh, 0.85, 1.0 ) );
    float tissue = ( 0.25 + 0.35 * fbm( 6.0 * q ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = red * tissue * ( 1.0 - 0.6 * veins );
    col += mix( red, vec3( 1.0, 0.85, 0.8 ), 0.4 ) * veins * pulse * 0.9;
    finish( col );
}
