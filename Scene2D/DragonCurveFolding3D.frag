#version 330 core
/*****************************************************************************\
 *                              DragonCurveFolding3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DRAGON CURVE FOLDING 3D: four Heighway dragons round one point, the paper-folding curve folded again and again,
 *  drawn as glowing bands in several layers -- the curve of a coarse fold underneath, finer folds above it -- that
 *  fold up and open out again as the music goes.
 *
 *  The dragon is the attractor of z -> A z and z -> 1 - B z with A = r e^(i a), B = r e^(-i a), r = 1 / (2 cos a);
 *  a point's distance to the n-fold curve is found by unfolding it back n times (all branches for the first three,
 *  then the nearer one).  The fold angle a = 45 degrees is the classic dragon.  One colour family from the photo, a
 *  shade per layer.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> each phrase folds the curve once more and back (gliding: the light of the two fold counts is
 *                      cross-faded)
 *    audioChromaHue -> the key sets the fold angle round 45 degrees
 *    audioAdvance   -> the figure turns (integrated)
 *    audioSwell     -> the bands widen
 *
 *  Knobs: foldP (the base number of folds), bandP (the bands' width), hueP.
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

uniform float foldP; ///< Fold knob, 0..1.
uniform float bandP; ///< Band knob, 0..1.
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

/**  The complex product.
 *
 * @param a  One factor. (in)
 * @param b  The other. (in)
 *
 * @return
 *   a b.
 **/
vec2 cmulD( vec2 a, vec2 b )
{
    return vec2( a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x );
}

/**  The distance to a segment from 0 to 1 on the real axis.
 *
 * @param w  The point. (in)
 *
 * @return
 *   The distance.
 **/
float unitSeg( vec2 w )
{
    return length( vec2( w.x - clamp( w.x, 0.0, 1.0 ), w.y ) );
}

/**  The distance to the n-fold paper-folding curve from 0 to 1.
 *
 * @param z   The point. (in)
 * @param n   How many folds (at most 14). (in)
 * @param iA  1 / A. (in)
 * @param iB  1 / B. (in)
 * @param r   |A| = |B|. (in)
 *
 * @return
 *   The distance.
 **/
float dragonDist( vec2 z, int n, vec2 iA, vec2 iB, float r )
{
    const vec2 C = vec2( 0.45, 0.12 ); // about the attractor's middle
    float      best = 1e9;
    for ( int leaf = 0; leaf < 8; ++leaf )
    {
        vec2  w = z;
        float s = 1.0;
        for ( int k = 0; k < 14; ++k )
        {
            if ( k >= n )
                break;
            vec2 w1 = cmulD( w, iA ), w2 = cmulD( vec2( 1.0, 0.0 ) - w, iB );
            bool second = k < 3 ? ( ( leaf >> k ) & 1 ) == 1 : dot( w2 - C, w2 - C ) < dot( w1 - C, w1 - C );
            w = second ? w2 : w1;
            s *= r;
        }
        best = min( best, unitSeg( w ) * s );
    }
    return best;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float ang = 0.7854 + 0.14 * sin( audioChromaHue );
    float r = 0.5 / cos( ang );
    vec2  A = r * vec2( cos( ang ), sin( ang ) ), B = r * vec2( cos( ang ), -sin( ang ) );
    vec2  iA = vec2( A.x, -A.y ) / ( r * r ), iB = vec2( B.x, -B.y ) / ( r * r );
    float folds = 7.0 + 3.0 * clamp( foldP, 0.0, 1.0 ) + 1.0 * sin( 6.2831853 * audioPhrasePos );
    float fk = floor( folds ), fm = smoothstep( 0.2, 0.8, folds - fk );
    float band = ( 1.0 + 1.2 * clamp( bandP, 0.0, 1.0 ) ) * ( 0.9 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float turn = 0.02 * sceneTime + 0.1 * audioAdvance;
    vec2  z0 = rot2( turn ) * p * ( 0.95 + 0.15 * sin( 0.03 * sceneTime ) );
    float px = 1.0 / resolution.y;
    vec3  col = vec3( 0.0 );
    for ( int q = 0; q < 4; ++q )
    {
        vec2  z = rot2( 1.5707963 * float( q ) ) * z0;
        float d_a = dragonDist( z, int( fk ), iA, iB, r ), d_b = dragonDist( z, int( fk ) + 1, iA, iB, r );
        // The coarse curve keeps the fold count of the activation, and the glow follows the two fine curves by
        // their weights.  Both took the count as it stood ( int( fk ) - 3, min( d_a, d_b ) ): where the phrase
        // carried the count over a whole number, the wide coarse lines stood on another curve in one frame (10 to
        // 14 times the neighbourhood on every recheck of the catalogue bench, 03.12.2026).
        float d_coarse = dragonDist( z, int( 7.0 + 3.0 * clamp( foldP, 0.0, 1.0 ) ) - 3, iA, iB, r );
        float g_a = exp( -pow( d_a / ( px * band ), 2.0 ) ), g_b = exp( -pow( d_b / ( px * band * 0.8 ), 2.0 ) );
        float g_c = exp( -pow( d_coarse / ( px * band * 4.0 ), 2.0 ) );
        float sh = 0.15 + 0.2 * float( q );
        col += famLight( fh, sh, 0.3 ) * ( ( 1.0 - fm ) * g_a + fm * g_b ) * 0.8 + famCol( fh, sh + 0.3 ) * g_c * 0.25;
        col += famCol( fh, sh ) * 0.05 * mix( exp( -d_a / ( px * 20.0 ) ), exp( -d_b / ( px * 20.0 ) ), fm );
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
