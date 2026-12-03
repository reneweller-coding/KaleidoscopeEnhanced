#version 330 core
/*****************************************************************************\
 *                              ExemplarInpaintFrontSpread.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EXEMPLAR INPAINT FRONT SPREAD: Criminisi's method: a hole in the picture is filled from its edge with the
 *  patches that fit the surroundings best; the picture shows a front that runs across the photo and renews it, with
 *  visible patches at the front.
 *
 *  Ahead of the front lies a pale, grey hole; behind it the photo is built from patches shifted by amounts that die
 *  out with the distance from the front.  Half a round behind it a second front takes the picture apart into its
 *  patches again and leaves the hole, so the fronts run on without an end.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the fronts run (integrated): the one that fills and, behind it, the one that takes away
 *    audioSwell   -> the width of the zone of visible patches
 *
 *  Knobs: sizeP (the size of the patches), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float asp = resolution.x / resolution.y;
    float ang = 0.4 + 0.2 * sin( 0.01 * audioAdvance + 0.015 * sceneTime );
    vec2  ax = vec2( cos( ang ), sin( ang ) );
    // Two fronts run across the picture, one behind the other, and on: the front that fills the hole, and half a
    // period behind it the front that takes the picture away again.  w is the place between two filling fronts
    // (0 = just ahead of one, 1 = just behind the next); the photo stands where w is over 0.5.  Until 03.12.2026
    // one front ran over the picture and started again ( fract( ... ) * 1.5 - 0.75 ): in the frame of its wrap the
    // whole filled picture was the grey hole again (the review bench with the scene alone for 78 s: a jump of 41
    // times its neighbourhood every 49 s; in 25 s it had not shown).
    float period = 2.2 * asp; // (two fronts are as far apart as the picture is wide: one is always in it)
    float run = 0.012 * audioAdvance + 0.02 * sceneTime;
    float w = fract( dot( p, ax ) / period - 0.5 * run );
    float in_d = min( 1.0 - w, w - 0.5 ) * period; // inside the photo: the distance to its nearer edge
    float df = min( w, 1.0 - w ) * period;         // the distance to the filling front, from either side
    float de = ( w - 0.5 ) * period;               // the distance to the front that takes away
    float S = 0.05 + 0.06 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float zone = 0.1 + 0.35 * clamp( audioSwell, 0.0, 1.0 );
    float d1 = 1e3;
    float d2 = 1e3;
    vec2  best = vec2( 0.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.4 * ( h - 0.5 ) * 2.0;
            float d = length( g - pt );
            if ( d < d1 )
            {
                d2 = d1;
                d1 = d;
                best = cj;
            }
            else if ( d < d2 )
                d2 = d;
        }
    vec2  h = hash22( best + 9.0 );
    float behind = smoothstep( 0.0, 0.03, in_d );
    float amp = exp( -max( in_d, 0.0 ) / zone );
    vec2  off = ( h - 0.5 ) * 2.0 * 0.18 * amp;
    vec3  c = imgLod( ( p + off ) * 0.85 + 0.5, 0.6 );
    float seam = ( 1.0 - smoothstep( 0.0, 0.04, d2 - d1 ) ) * amp;
    vec3  patch_ = c * ( 1.0 - 0.5 * seam );
    vec3  hole = vec3( luma( imgLod( p * 0.85 + 0.5, 3.0 ) ) ) * 0.35 + vec3( 0.12, 0.13, 0.16 );
    float line = exp( -pow( df / 0.008, 2.0 ) ) + 0.5 * exp( -pow( de / 0.008, 2.0 ) );
    finish( mix( hole, patch_, behind ) * 1.1 + vec3( 1.0, 0.9, 0.6 ) * line * 0.25 );
}
