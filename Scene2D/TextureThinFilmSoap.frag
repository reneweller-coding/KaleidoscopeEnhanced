#version 330 core
/*****************************************************************************\
 *                              TextureThinFilmSoap.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE THIN FILM SOAP: a vast soap film seen against the dark -- its thickness paints it in interference
 *  colours: bands of magenta, gold, green and blue, thinning toward black at the top where the film drains, while
 *  Marangoni swirls stir the colours into curling eddies and plumes; the photograph shows faintly as a reflection
 *  in the film, a soft window highlight glides over it.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the swirls turn and the film drains (integrated)
 *    audioSpread     -> the film's thickness range (more colour orders)
 *    audioRoughness  -> the turbulence
 *    audioKick       -> the highlight flares (light)
 *    audioMode       -> the light: cool in minor, warm in major
 *    audioSwell      -> the reflection of the photo (slow)
 *
 *  Knobs: swirlP, bandP (drainage banding), reflectP, hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float swirlP;   ///< Swirl knob, 0..1.
uniform float bandP;    ///< Band knob, 0..1.
uniform float reflectP; ///< Reflect knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  Interference colour of a film of optical thickness d (nm), 7 wavelengths.
 *
 * @param d  Optical thickness (nm). (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 filmColour( float d )
{
    vec3 c = vec3( 0.0 ), ws = vec3( 0.0 );
    for ( int i = 0; i < 7; ++i )
    {
        float lam = 400.0 + 50.0 * float( i );
        float x = ( lam - 400.0 ) / 300.0;
        vec3  w = clamp( vec3( 1.5 - abs( x - 1.0 ) * 2.8, 1.5 - abs( x - 0.55 ) * 3.2, 1.5 - abs( x - 0.12 ) * 3.2 ),
                         0.0, 1.0 );
        float I = 0.5 - 0.5 * cos( 12.566 * 1.33 * d / lam );
        c += w * I;
        ws += w;
    }
    return c / ws * 1.2; // each channel normalised: white at the mean
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.03 * sceneTime + 0.2 * audioAdvance;
    // Swirls: a curl-like warp from two noise fields.
    float sw = 0.4 + 0.8 * clamp( swirlP, 0.0, 1.0 );
    vec2  q = p * 1.4;
    vec2  w1 = vec2( fbm3( q + vec2( 0.0, T ) ), fbm3( q + vec2( 5.2, -T ) ) ) - 0.5;
    vec2  q2 = q + sw * rot2( 1.5707963 ) * w1 * 1.5;
    vec2  w2 = vec2( fbm3( q2 * 1.7 + vec2( T * 1.3, 2.0 ) ), fbm3( q2 * 1.7 + vec2( 8.0, -T ) ) ) - 0.5;
    vec2  q3 = q2 + sw * rot2( -1.2 ) * w2 * ( 1.2 + 1.0 * rough );
    // Thickness: drains toward the top (in a mirrored, endless way: a slow
    // wave in y), plus the stirred structure.
    float band = 0.5 + 0.5 * sin( p.y * ( 1.5 + 2.0 * clamp( bandP, 0.0, 1.0 ) ) + T * 2.0 );
    float range = 450.0 + 500.0 * clamp( audioSpread, 0.0, 1.0 );
    float stir = fbm( q3 * 1.3 + vec2( 0.0, T * 0.5 ) );
    float d = 40.0 + range * ( 0.1 + 0.35 * band + 0.9 * stir * stir );
    vec3  film = filmColour( d );
    // Black film where it is thinnest.
    film *= smoothstep( 20.0, 160.0, d );
    float mode = clamp( audioMode, 0.0, 1.0 );
    film *= mix( vec3( 0.9, 0.97, 1.1 ), vec3( 1.1, 0.98, 0.9 ), mode );
    film = max( mix( vec3( luma( film ) ), film, 1.5 ), 0.0 );                 // vivid like real soap
    film = mix( film, film.gbr, 0.5 - 0.5 * cos( hueP * 0.159 * 6.2831853 ) ); // hue knob rotates the palette
    // The film against the dark, lit unevenly.
    float light_f = 0.35 + 0.45 * smoothstep( -0.2, 0.8, fbm3( p * 0.7 + 3.0 ) );
    // Reflection of the photo, bent by the film's surface.
    vec2 uv = p * 0.6 + 0.5 + 0.03 * w2;
    vec3 refl = imgLod( uv, 2.0 );
    vec3 col = film * light_f * ( 0.7 + 0.5 * luma( refl ) )
               + refl * 0.08 * clamp( reflectP, 0.0, 1.0 ) * ( 0.3 + swell );
    // A soft window highlight gliding over the film.
    vec2  hc = vec2( 0.5 * sin( 0.03 * sceneTime ), 0.25 * cos( 0.021 * sceneTime ) );
    vec2  hd = abs( p - hc + 0.05 * w1 ) - vec2( 0.16, 0.1 );
    float win = smoothstep( 0.12, -0.02, max( hd.x, hd.y ) );
    col += film * win * ( 0.35 + 0.8 * kick );
    finish( col );
}
