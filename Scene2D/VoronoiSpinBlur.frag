#version 330 core
/*****************************************************************************\
 *                              VoronoiSpinBlur.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VORONOI SPIN BLUR: the surface divided into cells, in each one the photo smeared by a turn about the cell's own
 *  centre: fields of whirls of photo that interlock at the cell borders.
 *
 *  Nothing is drawn: every pixel integrates the photo over a path in time (a turn about the centre of the pixel's
 *  Voronoi cell), so the picture is a long exposure of the photo in its own colours, over the whole frame.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the exposure lengthens as the music swells
 *    audioPhase      -> the cells' turns: each cell's picture swings round its pivot with the music (integrated)
 *
 *  Knobs: lengthP (the base length of the exposure), reachP (the path's reach or the pivot's wandering), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float lengthP; ///< Length knob: the base length of the exposure, 0..1.
uniform float reachP;  ///< Reach knob: the path's reach or the pivot's wandering, 0..1.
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

/**  The path of the exposure: a turn about the Voronoi cell's centre.
 *
 * @param p  The pixel's place. (in)
 * @param u  The point on the path, -0.5..0.5. (in)
 * @param t  The clock. (in)
 *
 * @return
 *   The place to read.
 **/
vec2 expPath( vec2 p, float u, float t )
{
    float L = ( 0.45 + 0.9 * clamp( lengthP, 0.0, 1.0 ) ) * ( 0.5 + 0.9 * clamp( audioSwell, 0.0, 1.0 ) );
    float R = 0.1 + 0.6 * clamp( reachP, 0.0, 1.0 );
    vec2  q = p * ( 3.0 + 3.0 * R / 0.7 );
    vec2  g = floor( q );
    float best = 9.0;
    vec2  c = vec2( 0.0 );
    vec2  cid = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
    {
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cg = g + vec2( float( i ), float( j ) );
            vec2  pt = cg + 0.15 + 0.7 * hash22( cg );
            float d = dot( q - pt, q - pt );
            if ( d < best )
            {
                best = d;
                c = pt;
                cid = cg;
            }
        }
    }
    c /= ( 3.0 + 3.0 * R / 0.7 );
    return c + rot2( 1.4 * L * u + 0.8 * sin( 0.6 * t + 6.2831853 * hash21( cid + 3.7 ) ) ) * ( p - c );
}

// ---- the photo as a long exposure ----
/**  The exposure: sixteen dithered readings of the photo along the path of expPath(), averaged (a long exposure),
 * lightened (the brightest and most colourful places leave sharp trails) or weighted with a comet's tail.
 *
 * @param p     The pixel's place. (in)
 * @param t     The clock. (in)
 * @param mode  0 mean, 1 lighten stack, 2 comet (the weights fall off along the path). (in)
 * @param lodk  How much coarser the reads get toward the ends of the path (mip levels). (in)
 *
 * @return
 *   The colour.
 **/
vec3 expAccum( vec2 p, float t, int mode, float lodk )
{
    vec3  sum = vec3( 0.0 );
    vec3  mx = vec3( 0.0 );
    float best = -1.0;
    float ws = 0.0;
    float jit = hash21( gl_FragCoord.xy ) - 0.5;
    for ( int i = 0; i < 16; ++i )
    {
        float u = ( float( i ) + jit ) / 15.0 - 0.5;
        vec3  c = imgLod( expPath( p, u, t ) * 0.8 + 0.5, 0.5 + lodk * abs( u ) );
        float w = mode == 2 ? exp( -3.0 * ( u + 0.5 ) ) : 1.0;
        sum += w * c;
        ws += w;
        float score = luma( c ) * ( 0.3 + 2.0 * satOf( c ) );
        if ( score > best )
        {
            best = score;
            mx = c;
        }
    }
    vec3 mean = sum / ws;
    return mode == 1 ? mix( mean * 0.55, mx * 1.1, 0.85 ) : ( mode == 2 ? mean * 1.3 : mean );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = sceneTime * 0.1 + 2.0 * audioPhase;
    finish( expAccum( p, t, 0, 1.5 ) * 1.05 );
}
