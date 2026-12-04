#version 330 core
/*****************************************************************************\
 *                              ChordColourTransitions.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHORD COLOUR TRANSITIONS: a chord diagram of colours: the hues of the photo sit on a circle, and ribbons join
 *  two hues that lie next to each other in the photo; the more often a transition occurs the broader the ribbon.
 *
 *  The photo lies dimmed behind, the ribbons are in its colours.  Eighteen pairs of places of the photo wander
 *  slowly, and so do the ribbons that belong to them.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the pairs of places wander on: a chord change carries the ribbons to new colours
 *    (integrated)
 *    sceneAdvance     -> the circle turns (integrated)
 *    audioSwell       -> the width of the ribbons
 *    audioKick        -> the ribbons and the photo behind them light up (light only)
 *
 *  Knobs: sizeP (the radius of the circle), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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

/**  The hue of a colour as a number 0..1 (the angle in the chroma plane).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue.
 **/
float hueA( vec3 c )
{
    return atan( 1.7320508 * ( c.g - c.b ), 2.0 * c.r - c.g - c.b ) / 6.2831853 + 0.5;
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float R = 0.36 + 0.12 * clamp( sizeP, 0.0, 1.0 );
    float rot = 0.015 * sceneTime + 1.0 * sceneAdvance;
    // (the samples wander at 0.4 of the music's advance and read the photo a mip coarser since 04.12.2026: at the full
    // advance a sample crossed a colour edge of the photo within a few frames, and its curve's end swept round the ring
    // -- 12 to 15 frames of a blinking tile in 22 s on the catalogue bench with the event piece)
    float wander = 0.02 * sceneTime + 0.25 * audioHarmAdvance + 0.4 * sceneAdvance;
    float kick = clamp( audioKick, 0.0, 1.0 );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * ( 0.3 + 0.12 * kick );
    float r = length( p );
    float a = atan( p.y, p.x ) - rot;
    float ringm = smoothstep( R - 0.006, R, r ) * ( 1.0 - smoothstep( R + 0.02, R + 0.026, r ) );
    float sec = fract( a / 6.2831853 * 12.0 );
    vec3  ringc = hsv2rgb( vec3( fract( a / 6.2831853 + 0.5 ), 0.7, 0.95 ) )
                  * ( 0.5 + 0.5 * smoothstep( 0.0, 0.08, sec ) * ( 1.0 - smoothstep( 0.92, 1.0, sec ) ) );
    col = mix( col, ringc, ringm );
    float sw = 0.5 + 1.2 * clamp( audioSwell, 0.0, 1.0 );
    for ( int k = 0; k < 18; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 1.3 ) );
        vec2  pa = 0.5 + 0.38 * sin( h * 6.2831853 + 2.0 * wander * ( 0.6 + h.yx ) );
        vec2  pb = pa + 0.06 * vec2( cos( 6.2831853 * h.x * 3.0 ), sin( 6.2831853 * h.y * 3.0 ) );
        vec3  ca = imgLod( pa, 3.5 );
        vec3  cb = imgLod( pb, 3.5 );
        float t1 = 6.2831853 * hueA( ca ) + rot - 3.1415927;
        float t2 = 6.2831853 * hueA( cb ) + rot - 3.1415927;
        vec2  P1 = R * vec2( cos( t1 ), sin( t1 ) );
        vec2  P2 = R * vec2( cos( t2 ), sin( t2 ) );
        vec2  C = 0.12 * ( P1 + P2 );
        float w = ( 0.006 + 0.016 * h.x + 0.012 * luma( ca ) ) * sw;
        float dmin = 1e3;
        float sbest = 0.0;
        vec2  q0 = P1;
        for ( int i = 1; i <= 12; ++i )
        {
            float s = float( i ) / 12.0;
            vec2  q1 = ( 1.0 - s ) * ( 1.0 - s ) * P1 + 2.0 * s * ( 1.0 - s ) * C + s * s * P2;
            float d = sdSeg( p, q0, q1 );
            if ( d < dmin )
            {
                dmin = d;
                sbest = s;
            }
            q0 = q1;
        }
        // (each curve as strong as its ends are coloured since 04.12.2026: the hue of a nearly grey sample is the
        // direction of a tiny vector, and as the samples wandered over the photo such an end leapt round the ring --
        // 24 frames of a blinking tile in 22 s on the bench with the event piece)
        float ch_a = length( vec2( 1.7320508 * ( ca.g - ca.b ), 2.0 * ca.r - ca.g - ca.b ) ) * 0.5;
        float ch_b = length( vec2( 1.7320508 * ( cb.g - cb.b ), 2.0 * cb.r - cb.g - cb.b ) ) * 0.5;
        float al = ( 1.0 - smoothstep( w * 0.5, w, dmin ) ) * smoothstep( 0.03, 0.12, min( ch_a, ch_b ) );
        vec3  cr = mix( ca, cb, sbest );
        cr = mix( vec3( luma( cr ) ), cr, 1.7 );
        col = mix( col, cr * ( 1.3 + 0.45 * kick ), al * 0.8 );
    }
    finish( col * 1.1 );
}
