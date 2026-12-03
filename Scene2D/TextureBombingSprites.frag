#version 330 core
/*****************************************************************************\
 *                              TextureBombingSprites.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE BOMBING SPRITES: texture bombing: copies of a cut-out scattered at random over a surface, with rotation
 *  and scaling; the photo is broken into hundreds of patches of itself that overlap.
 *
 *  Two layers of round sprites on a jittered net, each showing the photo from a window of its own turned and
 *  scaled, edges soft; the order of overlapping follows a random number.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpread  -> the number of sprites (the size of the net) (smoothed)
 *    audioAdvance -> the sprites turn (integrated)
 *
 *  Knobs: sizeP (the size of the sprites), hueP.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = ( 0.12 + 0.1 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.3 * clamp( audioSpread, 0.0, 1.0 ) );
    vec3  col = imgLod( p * 0.85 + 0.5, 2.0 ) * 0.35;
    float rot = 0.02 * audioAdvance + 0.03 * sceneTime;
    for ( int layer = 0; layer < 2; ++layer )
    {
        float fl = float( layer );
        vec2  g = p / S + 0.37 * fl;
        vec2  gi = floor( g );
        float best_z = -1.0;
        vec3  best_c = vec3( 0.0 );
        float best_a = 0.0;
        for ( int dy = -1; dy <= 1; ++dy )
            for ( int dx = -1; dx <= 1; ++dx )
            {
                vec2  cj = gi + vec2( float( dx ), float( dy ) );
                vec2  h = hash22( cj + fl * 5.0 );
                vec2  pt = cj + 0.5 + 0.45 * ( h - 0.5 ) * 2.0;
                float R = 0.55 + 0.25 * h.x;
                vec2  d = g - pt;
                float r = length( d ) / R;
                if ( r < 1.0 )
                {
                    float z = hash21( cj + fl * 9.0 + 2.0 );
                    if ( z > best_z )
                    {
                        float sc = 0.7 + 0.8 * h.y;
                        float an = 6.2831853 * h.x + ( h.y - 0.5 ) * 2.0 * rot * 3.0;
                        vec2  src = ( h - 0.5 ) * 0.6;
                        vec2  uv = src + rot2( an ) * d * S / sc;
                        vec3  c = imgLod( uv * 0.85 + 0.5, 0.8 );
                        best_z = z;
                        best_c = c;
                        best_a = 1.0 - smoothstep( 0.82, 1.0, r );
                    }
                }
            }
        col = mix( col, best_c * 1.05, best_a * step( 0.0, best_z ) );
    }
    finish( col );
}
