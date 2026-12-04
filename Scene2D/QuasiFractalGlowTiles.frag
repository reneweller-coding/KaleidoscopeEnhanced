#version 330 core
/*****************************************************************************\
 *                              QuasiFractalGlowTiles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  QUASI FRACTAL GLOW TILES: a self-similar zoom into a Penrose tiling -- Robinson triangles split again and again
 *  by the golden ratio -- of which only the edges of the splitting glow, every level in its own shade, the coarse
 *  levels fading out as they grow past the frame and the fine ones fading in as they come into view.
 *
 *  The point finds its triangle level by level (the child it lies in, Preshing's split rules); around the centre
 *  the pattern repeats itself after four splits, larger by phi^4, so the zoom wraps without a seam.  One colour
 *  family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the zoom (integrated): a level deeper every few seconds of drive
 *    audioOnset   -> one level of the splitting flares
 *    audioSwell   -> the edges' glow widens
 *
 *  Knobs: lineP (the edges' width), depthP (how many levels show at once), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float lineP;  ///< Line knob: the edges' width, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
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

/**  How far inside a triangle a point is: the smallest of its three barycentric coordinates.
 *
 * @param p  The point. (in)
 * @param a  A corner. (in)
 * @param b  A corner. (in)
 * @param c  A corner. (in)
 *
 * @return
 *   Positive inside, negative outside.
 **/
float inside3( vec2 p, vec2 a, vec2 b, vec2 c )
{
    vec2  v0 = b - a, v1 = c - a, v2 = p - a;
    float den = v0.x * v1.y - v1.x * v0.y;
    float v = ( v2.x * v1.y - v1.x * v2.y ) / den;
    float w = ( v0.x * v2.y - v2.x * v0.y ) / den;
    return min( min( v, w ), 1.0 - v - w );
}

/**  The distance to a triangle's sides.
 *
 * @param p  The point. (in)
 * @param a  A corner. (in)
 * @param b  A corner. (in)
 * @param c  A corner. (in)
 *
 * @return
 *   The distance.
 **/
float sides3( vec2 p, vec2 a, vec2 b, vec2 c )
{
    vec2  ab = b - a, bc = c - b, ca = a - c;
    float d1 = length( p - a - ab * clamp( dot( p - a, ab ) / dot( ab, ab ), 0.0, 1.0 ) );
    float d2 = length( p - b - bc * clamp( dot( p - b, bc ) / dot( bc, bc ), 0.0, 1.0 ) );
    float d3 = length( p - c - ca * clamp( dot( p - c, ca ) / dot( ca, ca ), 0.0, 1.0 ) );
    return min( d1, min( d2, d3 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float Phi = 1.6180340;
    const float Period = 6.8541020;                              // phi^4: four splits
    float       zoom_t = 0.04 * sceneTime + 0.18 * audioAdvance; // in periods
    float       u = fract( zoom_t ), cyc = floor( zoom_t );
    float       view = 1.2 * pow( Period, -u ); // the world's size of the screen height
    vec2        z = p * view;
    float       px = view / resolution.y;
    float       lw = ( 1.0 + 1.2 * clamp( lineP, 0.0, 1.0 ) ) * ( 0.9 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float       keep = 0.25 + 0.35 * clamp( depthP, 0.0, 1.0 ); // the coarsest size still shown (screen heights)
    float       flare = clamp( audioOnset, 0.0, 1.0 );
    // the sun: ten thin triangles round the centre, radius 8 (larger than any view)
    int   col = 0;
    vec2  A = vec2( 0.0 ), B = vec2( 0.0 ), C = vec2( 0.0 );
    float best_in = -1e9;
    for ( int i = 0; i < 10; ++i )
    {
        vec2 b = 8.0 * vec2( cos( float( 2 * i - 1 ) * 0.3141593 ), sin( float( 2 * i - 1 ) * 0.3141593 ) );
        vec2 c = 8.0 * vec2( cos( float( 2 * i + 1 ) * 0.3141593 ), sin( float( 2 * i + 1 ) * 0.3141593 ) );
        if ( ( i & 1 ) == 0 )
        {
            vec2 tmp = b;
            b = c;
            c = tmp;
        }
        float in_ = inside3( z, vec2( 0.0 ), b, c );
        if ( in_ > best_in )
        {
            best_in = in_;
            A = vec2( 0.0 );
            B = b;
            C = c;
        }
    }
    vec3  light = vec3( 0.0 );
    float size = 8.0;
    for ( int k = 1; k < 16; ++k )
    {
        // split the triangle and keep the child the point lies in
        vec2 a0, b0, c0, a1, b1, c1, a2, b2, c2;
        int  k0, k1, k2, n;
        if ( col == 0 )
        {
            vec2 P = A + ( B - A ) / Phi;
            a0 = C;
            b0 = P;
            c0 = B;
            k0 = 0;
            a1 = P;
            b1 = C;
            c1 = A;
            k1 = 1;
            n = 2;
        }
        else
        {
            vec2 Q = B + ( A - B ) / Phi, R = B + ( C - B ) / Phi;
            a0 = R;
            b0 = C;
            c0 = A;
            k0 = 1;
            a1 = Q;
            b1 = R;
            c1 = B;
            k1 = 1;
            a2 = R;
            b2 = Q;
            c2 = A;
            k2 = 0;
            n = 3;
        }
        float i0 = inside3( z, a0, b0, c0 ), i1 = inside3( z, a1, b1, c1 ),
              i2 = n == 3 ? inside3( z, a2, b2, c2 ) : -1e9;
        if ( i0 >= i1 && i0 >= i2 )
        {
            A = a0;
            B = b0;
            C = c0;
            col = k0;
        }
        else if ( i1 >= i2 )
        {
            A = a1;
            B = b1;
            C = c1;
            col = k1;
        }
        else
        {
            A = a2;
            B = b2;
            C = c2;
            col = k2;
        }
        size /= Phi;
        // this level's edges, faded in as they come into view and out as they grow past it
        float s = size / view;
        float wgt = smoothstep( 4.0 * px / view, 30.0 * px / view, s ) * ( 1.0 - smoothstep( keep, 2.5 * keep, s ) );
        if ( wgt <= 0.0 && s < 4.0 * px / view )
            break;
        float d = sides3( z, A, B, C );
        float g = exp( -pow( d / ( px * lw ), 2.0 ) ) + 0.1 * exp( -d / ( px * lw * 8.0 ) );
        float lvl = float( k ) + 4.0 * cyc; // the level's lasting number (the zoom wraps by 4)
        float fl = 1.0 + 2.0 * flare * step( 0.75, fract( lvl * 0.25 ) );
        light += famLight( fh, fract( 0.137 * lvl ), 0.3 * g ) * g * wgt * fl * 0.55;
    }
    light += famCol( fh, 0.5 ) * 0.012;
    finish( light );
}
