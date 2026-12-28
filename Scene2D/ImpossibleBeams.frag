#version 330 core
/*****************************************************************************\
 *                              ImpossibleBeams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  IMPOSSIBLE BEAMS: a scaffold that cannot be.
 *
 *  Square beams lie in the three directions of the isometric plane, and at every crossing the same rule holds: the
 *  first passes before the second, the second before the third, and the third before the first.  Each triangle of
 *  the net is therefore one of those figures whose every corner is right and whose whole is wrong, and there is no
 *  end of them.  All beams slide lengthwise, each line at a pace and in a sense of its own; three tones by the way
 *  a face looks keep them solid.  Through the openings the next net is seen, and the next.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance  -> the beams slide (integrated)
 *    audioBassSlow -> the beams grow thicker, until the triangles between them close
 *    audioSwell    -> how far the nets lie behind each other
 *
 *  Knobs: sizeP (the net's size), blockP (how long a beam's blocks are), pairP (two colours to a direction, or
 *  one), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1: geometry may follow it (rule V7d).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float blockP; ///< Block knob: how long a beam's blocks are.
uniform float pairP;  ///< Pair knob: two colours to a direction, or one.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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

/**  The hue the scene's flat colours are built on: one rolled for each appearance, pulled toward the hue of the
 * picture's mean by no more than a ninth of the circle.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * The pull goes by the sine of the way between the two hues: nothing when they are the same or opposite, so it never
 * flips.  famHue() beside a mirror world works the same way about the hue knob; here the hue is the appearance's own
 * and the harmony moves it only a little, since every colour of the frame hangs on it.
 **/
float steadyHue()
{
    vec3  a = textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, b = textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb;
    float own = 6.2831853 * fract( 7.3 * sizeP ) + 0.35 * sin( hueP );
    float pull = interpolation * smoothstep( 0.03, 0.3, satOf( a ) ) * sin( 6.2831853 * hueOf( a ) - own )
                 + ( 1.0 - interpolation ) * smoothstep( 0.03, 0.3, satOf( b ) ) * sin( 6.2831853 * hueOf( b ) - own );
    return fract( ( own + 0.7 * pull ) / 6.2831853 + 2.0 );
}

/**  A net of beams in three directions.
 *
 * @param q      The place, in steps of the net. (in)
 * @param wide   Half a beam's breadth; at most a sixth, or three would meet. (in)
 * @param slide  How far the beams have slid. (in)
 * @param block  How long a beam's blocks are. (in)
 * @param h      The family's hue. (in)
 * @param salt   Which net. (in)
 * @param px     A pixel, in steps of the net. (in)
 * @param edge   How far the nearest beam is; below zero on it. (out)
 *
 * @return
 *   The colour of the uppermost beam there.
 **/
vec3 netAt( vec2 q, float wide, float slide, float block, float h, float salt, float px, out float edge )
{
    vec3 col = vec3( 0.0 ), dist;
    vec3 paint[3];
    for ( int k = 0; k < 3; ++k )
    {
        float a = 2.0943951 * float( k ) + 0.5235988;
        vec2  n = vec2( cos( a ), sin( a ) ), t = vec2( -n.y, n.x );
        float x = dot( q, n ), line = floor( x ), d = x - line - 0.5; // the three sums of lines never meet in a point
        float who = hash21( vec2( line, float( k ) + 7.0 * salt ) + 0.5 );
        float e = dot( q, t ) + ( mod( line + float( k ), 2.0 ) < 0.5 ? 1.0 : -1.0 ) * slide * ( 0.6 + 0.8 * who )
                  + 5.0 * who;
        float s = ( e - abs( d ) * 0.5773503 ) / block, b = floor( s ), f = s - b; // the blocks' ends follow the other
                                                                                   // two directions
        dist[k] = abs( d ) - wide;
        int tone_a = ( k + 1 ) % 3, tone_b = ( k + 2 ) % 3; // which way its two faces look: one of three for the whole
                                                            // net
        float light_a = tone_a == 0 ? 1.12 : tone_a == 1 ? 0.68
                                                         : 0.36,
              light_b = tone_b == 0 ? 1.12 : tone_b == 1 ? 0.68
                                                         : 0.36;
        float light = mix( light_a, light_b, smoothstep( -px, px, d ) );
        float other = mod( b, 2.0 ) < 0.5 ? 0.0 : 1.0, id = b + 11.0 * float( k ) + 3.0 * line;
        float turn = k == 0 ? 0.0 : k == 1 ? 0.5
                                           : 0.1;
        vec3  p1 = hsv2rgb( vec3( fract( h + turn ), 0.82, 1.0 ) );
        vec3  p2 = mix( vec3( 1.0, 0.95, 0.86 ), hsv2rgb( vec3( fract( h + turn + 0.05 ), 0.6, 1.0 ) ),
                        0.35 + 0.5 * step( 0.5, pairP ) );
        vec3  photo = richOf( vec2( hash11( id * 0.37 + 0.2 ), hash11( id * 0.71 + 4.0 ) )
                                  + vec2( 0.36 * f * block, 0.8 * d + 0.15 ),
                              2.1 );
        vec3  c = mix( photo, mix( p1, p2, other ) * ( 0.66 + 0.5 * min( luma( photo ), 2.0 ) ), 0.8 ) * light;
        float cut = min( f, 1.0 - f ) * block;
        c *= 0.3 + 0.7 * smoothstep( 0.004, 0.004 + 2.5 * px, cut );
        c *= 1.0 + 0.35 * exp( -abs( d ) / ( 1.6 * px + 0.004 ) ); // the front edge catches the light
        c *= 0.55 + 0.45 * smoothstep( 0.0, 2.0 * px, -dist[k] );
        paint[k] = c;
    }
    edge = min( dist.x, min( dist.y, dist.z ) );
    // at most two of them are here: 0 before 1, 1 before 2, 2 before 0
    for ( int k = 0; k < 3; ++k )
    {
        int   o = ( k + 2 ) % 3; // the one that passes before this one
        float in1 = smoothstep( px, -px, dist[k] ), hidden = smoothstep( px, -px, dist[o] );
        float shade = 1.0 - 0.72 * exp( -max( dist[o], 0.0 ) / ( 0.32 * wide ) );
        col += paint[k] * shade * in1 * ( 1.0 - hidden );
    }
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float size = 0.44 + 0.2 * clamp( sizeP, 0.0, 1.0 ), px = 1.0 / resolution.y, fh = steadyHue();
    float wide = 0.115 + 0.048 * clamp( audioBassSlow, 0.0, 1.0 ), block = 0.45 + 0.5 * clamp( blockP, 0.0, 1.0 );
    float slide = 0.16 * sceneTime + 0.34 * audioAdvance;
    vec2  drift = vec2( 0.034, 0.021 ) * sceneTime;
    vec2  back = vec2( 0.03, -0.05 ) * ( 0.6 + 1.4 * clamp( audioSwell, 0.0, 1.0 ) );
    float edge, s1 = size, s2 = 0.74 * size, s3 = 0.55 * size;
    vec3  photo = richOf( 0.5 + 0.4 * p + 0.3 * drift, 3.0 );
    vec3  col = hsv2rgb( vec3( fract( fh + 0.5 ), 0.7, 0.5 ) ) * ( 0.5 + 0.6 * min( luma( photo ), 2.0 ) );
    vec3  c = netAt( ( p + 2.0 * back + 0.5 * drift ) / s3 + 31.3, 0.15, 0.6 * slide, block, fract( fh + 0.5 ), 2.0,
                     px / s3, edge );
    col = mix( col, c * 0.62, smoothstep( px / s3, -px / s3, edge ) );
    vec2 q2 = ( p + back + 0.72 * drift ) / s2 + 17.7, q1 = ( p + drift ) / s1;
    c = netAt( q2, wide, 0.8 * slide, block, fract( fh + 0.08 ), 1.0, px / s2, edge );
    col *= 1.0 - 0.6 * exp( -max( edge, 0.0 ) * 9.0 );
    col = mix( col, c * 0.86, smoothstep( px / s2, -px / s2, edge ) );
    c = netAt( q1, wide, slide, block, fh, 0.0, px / s1, edge );
    col *= 1.0 - 0.65 * exp( -max( edge, 0.0 ) * 8.0 );
    col = mix( col, c, smoothstep( px / s1, -px / s1, edge ) );
    finish( col );
}
