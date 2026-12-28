#version 330 core
/*****************************************************************************\
 *                              CuticleWaxCrystalPlates.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CUTICLE WAX CRYSTAL PLATES: wax crystals on leaves: plates and tubes cover the surface and scatter the light
 *  (the lotus effect); the photo lies underneath, and the plates tilt slightly with a wandering light source.
 *
 *  Two layers of small oval plates with random orientation and tilt, each flashing as the light passes its normal,
 *  over the photo that shows through the gaps.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the light source wanders (integrated)
 *    audioSpread  -> the size of the plates (smoothed)
 *
 *  Knobs: sizeP (the size of the plates), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).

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
    vec3  base = richOf( p * 0.85 + 0.5, 0.6 );
    vec3  col = base * 0.55;
    float la = 0.04 * audioAdvance + 0.05 * sceneTime;
    vec3  L = normalize( vec3( 0.7 * cos( la ), 0.5 * sin( 1.3 * la ), 0.55 ) );
    for ( int layer = 0; layer < 2; ++layer )
    {
        float S = ( 0.065 + 0.035 * clamp( sizeP, 0.0, 1.0 ) + 0.01 * clamp( audioSpread, 0.0, 1.0 ) )
                  * ( layer == 0 ? 1.0 : 1.45 );
        vec2  off = vec2( 0.37 * float( layer ), 0.21 * float( layer ) );
        vec2  g = p / S + off;
        vec2  gi = floor( g );
        for ( int dy = -1; dy <= 1; ++dy )
            for ( int dx = -1; dx <= 1; ++dx )
            {
                vec2  cj = gi + vec2( float( dx ), float( dy ) );
                vec2  h = hash22( cj + float( layer ) * 13.0 );
                vec2  cen = cj + 0.5 + 0.35 * ( h - 0.5 ) * 2.0;
                float ang = 6.2831853 * h.y;
                vec2  q = rot2( ang ) * ( g - cen );
                float e = ( q.x / 0.62 ) * ( q.x / 0.62 ) + ( q.y / 0.34 ) * ( q.y / 0.34 );
                if ( e < 1.0 )
                {
                    vec3  n = normalize( vec3( 0.55 * ( h - 0.5 ) * 2.0, 1.0 - 0.5 * e ) );
                    float spec = pow( max( dot( reflect( -L, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 14.0 );
                    float dif = 0.5 + 0.5 * max( dot( n, L ), 0.0 );
                    vec3  pc = mix( base, vec3( 0.9, 0.95, 0.9 ), 0.12 ) * dif + spec * 0.6;
                    float rim = smoothstep( 1.0, 0.8, e );
                    col = mix( col, pc, rim * 0.75 );
                }
            }
    }
    finish( col * 1.15 );
}
