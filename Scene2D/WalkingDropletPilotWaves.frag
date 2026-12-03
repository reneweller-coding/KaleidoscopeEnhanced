#version 330 core
/*****************************************************************************\
 *                              WalkingDropletPilotWaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WALKING DROPLET PILOT WAVES: walking droplets: an oil drop that bounces on a vibrating liquid follows its own
 *  wave (the double-slit pattern on a large scale); the picture shows droplet paths over wave fields, and the wave
 *  acts back on the path.
 *
 *  Five drops run on slow looping paths; each leaves a ring wave at every earlier place (sixteen past places), the
 *  waves decay with age, and the photo under the water is bent by the sum.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the vibration strength: the waves' amplitude
 *    audioHarmAdvance -> the wavelength glides (integrated)
 *
 *  Knobs: sizeP (the size of the drops), hueP.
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

/**  The slow looping path of a walking droplet.
 *
 * @param k  The droplet's number. (in)
 * @param t  The time. (in)
 *
 * @return
 *   The droplet's position.
 **/
vec2 dpath( float k, float t )
{
    vec2 h = hash22( vec2( k, 9.0 ) );
    return vec2( 0.55 * sin( 0.4 * t * ( 0.6 + h.x ) + 6.28 * h.y ) + 0.12 * sin( 1.3 * t + 3.0 * h.x ),
                 0.32 * sin( 0.33 * t * ( 0.6 + h.y ) + 6.28 * h.x ) + 0.08 * cos( 1.1 * t + 3.0 * h.y ) )
           * vec2( 1.4, 1.0 );
}
/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float lam = 0.07 + 0.03 * sin( 0.04 * audioHarmAdvance + 0.02 * sceneTime );
    float kw = 6.2831853 / lam;
    float amp = 0.4 + 0.9 * clamp( audioSwell, 0.0, 1.0 );
    float t = sceneTime;
    vec2  grad = vec2( 0.0 );
    float hgt = 0.0;
    float drops = 0.0;
    float rad = 0.012 + 0.012 * clamp( sizeP, 0.0, 1.0 );
    for ( int k = 0; k < 5; ++k )
    {
        float fk = float( k );
        for ( int m = 0; m < 14; ++m )
        {
            float age = float( m ) * 0.45;
            vec2  c = dpath( fk, t - age );
            vec2  d = p - c;
            float r = length( d ) + 1e-3;
            float w = exp( -0.22 * float( m ) ) * amp / ( r * 3.0 + 0.5 );
            float ph = kw * r - 2.0 * age;
            hgt += w * cos( ph );
            grad += w * ( -sin( ph ) * kw ) * d / r;
        }
        vec2 d0 = p - dpath( fk, t );
        drops += exp( -dot( d0, d0 ) / ( rad * rad ) );
    }
    vec2 uv = p * 0.85 + 0.5 + grad * 0.0006;
    vec3 c = imgLod( uv, 0.5 );
    c *= 0.8 + 0.25 * hgt;
    vec3 col = c * 1.1 + vec3( 1.0, 0.95, 0.85 ) * pow( max( 0.0, 1.0 - length( grad ) * 0.004 ), 8.0 ) * 0.0;
    col += vec3( 1.0, 0.9, 0.7 ) * drops * 0.9;
    finish( col );
}
