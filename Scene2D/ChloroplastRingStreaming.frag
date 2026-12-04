#version 330 core
/*****************************************************************************\
 *                              ChloroplastRingStreaming.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHLOROPLAST RING STREAMING: chloroplasts streaming round in cells: hundreds of green discs in the cell walls
 *  circle with the plasma flow; the photo colours the discs, and the flow changes between the cells.
 *
 *  Every cell is a polygon of the field with ten discs on an orbit round the middle; the direction and the speed of
 *  the orbit change from cell to cell, and the discs are lit like beads.
 *
 *  Audio Reactivity (structure, not only light):
 *    sceneAdvance -> the streaming: the music carries it (integrated; without music it creeps)
 *    audioKick    -> the chloroplasts light up (light only)
 *    audioSwell   -> the discs swing on along their orbits, each cell by its own share (bounded)
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float sizeP; ///< Size knob, 0..1.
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
    float S = 0.2 + 0.14 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g + 0.0 );
    vec2  f = fract( g ) - 0.5;
    float h = hash21( gi );
    float dirv = h < 0.5 ? 1.0 : -1.0;
    // Each cell its own pace; the swell swings the discs on by up to a twelfth of a turn.  (The swell was a factor
    // of the pace: the music set the pace of a clock that only grows, so every change of it moved the picture by the
    // clock times the change -- a whole new picture within a frame minutes into the scene (03.12.2026).)
    float spd = 0.3 + 0.49 * hash21( gi + 5.0 );
    float t = ( ( 0.02 * sceneTime + 0.5 * sceneAdvance ) * spd
                + 0.08 * hash21( gi + 9.0 ) * clamp( audioSwell, 0.0, 1.0 ) )
              * dirv;
    vec3  bg = imgLod( p * 0.85 + 0.5, 1.2 ) * 0.3;
    float wall = smoothstep( 0.0, 0.05, min( min( f.x + 0.5, 0.5 - f.x ), min( f.y + 0.5, 0.5 - f.y ) ) );
    vec3  col = bg * ( 0.5 + 0.5 * wall ) + vec3( 0.02, 0.05, 0.02 );
    for ( int k = 0; k < 10; ++k )
    {
        float fk = float( k );
        float a = 6.2831853 * fk / 10.0 + 6.2831853 * t;
        float rr = 0.3 + 0.05 * sin( 2.0 * a + 3.0 * fk );
        vec2  c = rr * vec2( cos( a ), sin( a ) );
        float d = length( f - c );
        float R = 0.085;
        float disc = 1.0 - smoothstep( R * 0.8, R, d );
        vec2  lp = ( f - c ) / R;
        float lit = 0.6
                    + 0.5
                          * clamp( dot( normalize( vec3( lp, sqrt( max( 1.0 - dot( lp, lp ), 0.0 ) ) ) ),
                                        normalize( vec3( -0.4, 0.5, 0.8 ) ) ),
                                   0.0, 1.0 );
        vec3  pc = imgLod( ( gi * S + c * S ) * 0.85 + 0.5, 1.2 );
        pc = mix( vec3( luma( pc ) ), pc, 1.3 ) * vec3( 0.8, 1.15, 0.75 );
        col = mix( col, pc * lit * ( 1.3 + 0.4 * clamp( audioKick, 0.0, 1.0 ) ), disc );
    }
    finish( col * ( 0.35 + 0.65 * wall ) * 1.1 );
}
