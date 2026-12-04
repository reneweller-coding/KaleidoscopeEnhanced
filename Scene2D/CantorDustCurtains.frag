#version 330 core
/*****************************************************************************\
 *                              CantorDustCurtains.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CANTOR DUST CURTAINS: curtains of light made of Cantor dust -- of every band the middle part is taken out, of
 *  what remains again, down to fine threads -- several layers of them, each at its own scale and slant, sliding
 *  against each other; where they cross, moire patterns of light come and go.
 *
 *  A point's distance to the dust is found by following its digits: as long as it falls into a kept part the part
 *  is stretched to the whole; where it falls into a gap, the distance to the gap's edge is the answer.  One colour
 *  family from the photo, a shade per layer.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the share taken out of every band glides with the chord changes: the threads part or close
 *    audioAdvance     -> the layers slide against each other (integrated): the moire runs
 *    audioSwell       -> the curtains' veils brighten
 *
 *  Knobs: layerP (how many layers), threadP (the threads' fineness), hueP.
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

uniform float layerP;  ///< Layer knob, 0..1.
uniform float threadP; ///< Thread knob: the threads' fineness, 0..1.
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

/**  The distance to the Cantor dust in one period (taking out the middle share g of every band), in the same units.
 *
 * @param x  The coordinate (periodic, period 1). (in)
 * @param g  The share taken out. (in)
 * @param L  How many levels. (in)
 *
 * @return
 *   The distance to the nearest kept part of level L (0 inside).
 **/
float cantorDist( float x, float g, int L )
{
    x = fract( x );
    float s = 1.0, k = 0.5 * ( 1.0 - g );
    for ( int i = 0; i < 8; ++i )
    {
        if ( i >= L )
            break;
        if ( x < k )
        {
            x /= k;
        }
        else if ( x > 1.0 - k )
        {
            x = ( x - ( 1.0 - k ) ) / k;
        }
        else
        {
            return min( x - k, 1.0 - k - x ) * s;
        }
        s *= k;
    }
    return 0.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float h = max( audioHarmAdvance, 0.0 );
    float g = 0.33 + 0.12 * sin( 0.8 * h ) + 0.05 * sin( 0.37 * h + 1.0 );
    float layers = 3.0 + 3.0 * clamp( layerP, 0.0, 1.0 );
    int   L = 3 + int( 2.0 * clamp( threadP, 0.0, 1.0 ) + 0.5 );
    float veil = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float slide = 0.03 * audioAdvance + 0.004 * sceneTime;
    vec3  col = vec3( 0.0 );
    for ( int i = 0; i < 6; ++i )
    {
        float on = clamp( layers - float( i ), 0.0, 1.0 );
        if ( on <= 0.0 )
            break;
        float fi = float( i );
        float per = 1.6 * pow( 0.78, fi ); // the layer's period on screen
        float slant = 0.18 * sin( 1.7 * fi + 0.3 ) + 0.04 * sin( 0.02 * sceneTime + fi );
        vec2  q = rot2( slant ) * p;
        float x = q.x / per + slide * ( fi - 2.5 ) + 0.37 * fi;
        float d = cantorDist( x, g, L ) * per;
        float px = 1.0 / resolution.y;
        float thread = exp( -pow( d / ( 1.6 * px ), 2.0 ) );
        float halo = exp( -d / ( 40.0 * px ) ) * 0.18;
        // the curtain hangs: brighter low, fading up, with a slow fold of light along it
        float hang = 0.55 + 0.45 * sin( 2.3 * q.y + 0.6 * fi + 0.05 * sceneTime );
        col += famLight( fh, fi / 5.0, 0.3 * thread ) * ( thread + halo ) * hang * veil * on * 0.4;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
