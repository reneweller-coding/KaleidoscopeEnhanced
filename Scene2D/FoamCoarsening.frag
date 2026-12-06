#version 330 core
/*****************************************************************************\
 *                              FoamCoarsening.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FOAM COARSENING: a sheet of soap foam in close-up -- polygonal bubbles packed together, their thin walls glowing
 *  with interference colours, thick bright Plateau borders where three walls meet, each bubble a lens showing the
 *  photograph behind; the foam slowly shifts, small bubbles shrink and big ones grow, walls slide and the pattern
 *  rearranges; a second, fainter layer of foam lies behind.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the foam shifts (integrated, jump-free)
 *    audioSpread     -> bubble size spread
 *    audioKick       -> the Plateau borders flash (light)
 *    audioMode       -> wall colours: cool in minor, warm in major
 *    audioHigh       -> sparkles on the walls (light)
 *    audioSwell      -> the photo shows through (slow)
 *
 *  Knobs: bubbleP (bubble size), wallP (wall brightness), lensP (lens effect), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float bubbleP; ///< Bubble knob: bubble size, 0..1.
uniform float wallP;   ///< Wall knob: wall brightness, 0..1.
uniform float lensP;   ///< Lens knob, 0..1.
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
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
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

/**  Power-diagram-ish Voronoi: each site has a weight (bubble size).
 *
 * @param x       The point. (in)
 * @param T       Time of the coarsening. (in)
 * @param spread  Spread of the bubble sizes. (in)
 * @param cid     Receives the nearest site's cell. (out)
 * @param toC     Receives the offset to the nearest site. (out)
 *
 * @return
 *   Distances to the nearest, second and third site (xyz).
 **/
vec3 foam( vec2 x, float T, float spread, out vec2 cid, out vec2 toC )
{
    vec2  i = floor( x ), f = fract( x );
    float d1 = 9.0, d2 = 9.0, d3 = 9.0;
    cid = i;
    toC = vec2( 0.0 );
    for ( int y = -1; y <= 1; ++y )
        for ( int xx = -1; xx <= 1; ++xx )
        {
            vec2  o = vec2( xx, y );
            vec2  h = hash22( i + o );
            vec2  c = o + 0.5
                      + 0.35
                            * vec2( sin( T * ( 0.3 + h.x * 0.3 ) + h.y * 6.28 ),
                                    cos( T * ( 0.25 + h.y * 0.3 ) + h.x * 6.28 ) );
            float wgt = spread * 0.12 * sin( T * 0.2 + h.x * 6.28 ); // size breathes
            float d = length( f - c ) - wgt;
            if ( d < d1 )
            {
                d3 = d2;
                d2 = d1;
                d1 = d;
                cid = i + o;
                toC = f - c;
            }
            else if ( d < d2 )
            {
                d3 = d2;
                d2 = d;
            }
            else if ( d < d3 )
                d3 = d;
        }
    return vec3( d2 - d1, d3 - d1, d2 ); // wall distance, junction distance
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 0.15 * sceneTime + 1.0 * audioAdvance;
    float spread = 0.3 + 0.7 * clamp( audioSpread, 0.0, 1.0 );
    float S = 3.5 + 4.0 * ( 1.0 - clamp( bubbleP, 0.0, 1.0 ) );
    vec2  cid, toC;
    vec3  F = foam( p * S, T, spread, cid, toC );
    float px = fwidth( p.x * S ) + 1e-4;
    // Wall: thin film at the bisector; Plateau border thickening at junctions.
    float wall = exp( -F.x / ( px * 1.5 + 0.012 ) );
    // Plateau borders: where the third site is as close as the first two.
    float junction = exp( -F.y / 0.05 ) * exp( -F.x / 0.03 );
    // Bubble lens: the photo seen through, magnified toward the bubble centre.
    float lens_k = 0.3 + 0.6 * clamp( lensP, 0.0, 1.0 );
    vec2  uv = p * 0.6 + 0.5 - toC / S * lens_k * 0.6 + vec2( 0.003, 0.002 ) * sceneTime;
    vec3  ph = imgLod( uv, 1.0 ) * ( 0.25 + 0.5 * swell );
    vec3  col = ph * ( 0.7 + 0.3 * smoothstep( 0.0, 0.3, F.x ) );
    // Wall colour: thin-film tint that varies along the walls.
    float film = fbm3( p * 2.5 + T * 0.1 ) * 1.2; // by place, so both sides of a wall agree
    vec3  fc = hsv2rgb( vec3( fract( film + hueP * 0.159 + mix( 0.5, 0.05, mode ) ), 0.6, 1.0 ) );
    float wb = 0.5 + 0.8 * clamp( wallP, 0.0, 1.0 );
    col += fc * wall * wb * 0.8;
    col += vec3( 1.0, 0.98, 0.95 ) * junction * ( 0.25 + 0.8 * kick ) * wb;
    // A faint back layer.
    vec2 cid2, to_c2;
    vec3 F2 = foam( p * S * 1.7 + 11.0, T * 0.8, spread, cid2, to_c2 );
    col += fc * exp( -F2.x / 0.02 ) * 0.12 * wb;
    // Sparkles on the walls: round glints.
    vec2  sg = p * 90.0;
    vec2  si = floor( sg ), sf = fract( sg );
    float spk = smoothstep( 0.3, 0.0, length( sf - 0.25 - 0.5 * hash22( si ) ) ) * step( 0.93, hash21( si + 3.0 ) );
    float tw = pow( max( 0.0, sin( sceneTime * 2.0 + hash21( si ) * 30.0 ) ), 8.0 );
    col += vec3( 1.0 ) * spk * tw * wall * ( 0.3 + 1.5 * hi );
    finish( col );
}
