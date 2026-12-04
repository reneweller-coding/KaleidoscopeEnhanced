#version 330 core
/*****************************************************************************\
 *                              PascalResidueCarpet.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PASCAL RESIDUE CARPET: Pascal's triangle modulo n -- the Sierpinski triangle at n = 2, and at the other primes
 *  carpets of triangles with ever finer holes: the photo carries the residues as colour (the zero residue stays
 *  dark, the others are the photo's colour at the cell, lighter the larger the residue), the pattern mirrored
 *  through the picture so that triangles stand in every orientation.
 *
 *  The modulus glides through 2, 3, 5 and 7 with the chords of the music (crossing over, never a jump), the depth
 *  of the rows follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the modulus glides through 2, 3, 5, 7 (crossing over)
 *    audioSwell      -> the carpet's light
 *
 *  Knobs: sizeP (the size of the carpet), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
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

/**  Pascal's triangle modulo a prime, by Lucas's theorem.
 *
 * @param r  The row. (in)
 * @param k  The place in the row. (in)
 * @param p  The prime, 2, 3, 5 or 7. (in)
 *
 * @return
 *   The residue, 0..p-1.
 **/
int pascalMod( int r, int k, int p )
{
    int res = 1;
    for ( int i = 0; i < 8; ++i )
    {
        if ( r == 0 && k == 0 )
            break;
        int rd = r % p, kd = k % p;
        if ( kd > rd )
            return 0;
        int b = 1;
        for ( int j = 1; j <= 6; ++j )
        {
            if ( j > kd )
                break;
            b = b * ( rd - j + 1 ) / j;
        }
        res = ( res * ( b % p ) ) % p;
        r /= p;
        k /= p;
    }
    return res;
}
/**  The carpet for one modulus.
 *
 * @param p   The pixel. (in)
 * @param pr  The modulus. (in)
 * @param nr  The rows (a power of the modulus is neat). (in)
 *
 * @return
 *   The colour.
 **/
vec3 pascalCarpet( vec2 p, int pr, float nr )
{
    float X = 1.0 - abs( fract( p.x * 0.5 + 0.5 ) * 2.0 - 1.0 );
    float Y = 1.0 - abs( fract( -p.y * 0.5 + 0.25 ) * 2.0 - 1.0 );
    ivec2 cell = ivec2( min( vec2( X, Y ) * nr, vec2( nr - 1.0 ) ) );
    int   res = pascalMod( cell.y, cell.x, pr );
    vec3  c = imgLod( ( vec2( cell ) + 0.5 ) / nr * 0.8 + 0.5, 1.2 );
    float v = res == 0 ? 0.0 : 0.45 + 0.65 * float( res ) / float( pr - 1 );
    return c * ( 0.08 + v * 1.15 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kp = 3.0 * ( 0.5 + 0.5 * sin( 0.45 * audioHarmAdvance - 1.0 ) ) * 0.999;
    int   k0 = int( floor( kp ) );
    int   pa = k0 == 0 ? 2 : ( k0 == 1 ? 3 : 5 );
    int   pb = k0 == 0 ? 3 : ( k0 == 1 ? 5 : 7 );
    float na = pa == 2 ? 64.0 : ( pa == 3 ? 81.0 : 125.0 );
    float nb = pb == 3 ? 81.0 : ( pb == 5 ? 125.0 : 49.0 );
    float sz = 0.3 + 0.5 * clamp( sizeP, 0.0, 1.0 );
    vec2  q = p / sz;
    // A fixed depth of rows: scaled by the swell, every pixel's cell was another one wherever the scale moved, and
    // the residues -- a fractal of cells -- flickered across the carpet (four jumps on the catalogue bench with the
    // event piece, 04.12.2026).  The swell lights the carpet instead.
    float d = 0.75;
    float lift = 0.85 + 0.3 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = mix( pascalCarpet( q, pa, na * d ), pascalCarpet( q, pb, nb * d ), smoothstep( 0.0, 1.0, fract( kp ) ) )
                * lift;
    finish( col );
}
