#version 330 core
/*****************************************************************************\
 *                              TextureOilSlickSheen.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE OIL SLICK SHEEN: a film of oil on a wet road at night -- rainbow interference colours swirl across the
 *  dark asphalt (the photograph as the road's texture beneath), the thin film spreading and twisting in slow
 *  eddies, thicker bands showing the richer second-order colours, the film breaking into islands where it thins; a
 *  street light glints on the wet surface.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the film swirls (integrated, jump-free)
 *    audioSpread     -> the film's thickness range
 *    audioKick       -> the glint flares (light)
 *    audioMode       -> the road: cold blue night in minor, sodium orange in major
 *    audioRoughness  -> the film breaks into islands
 *    audioSwell      -> the wet sheen (slow)
 *
 *  Knobs: swirlP, filmP (film coverage), roadP (road texture), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float swirlP; ///< Swirl knob, 0..1.
uniform float filmP;  ///< Film knob: film coverage, 0..1.
uniform float roadP;  ///< Road knob: road texture, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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

/**  Thin-film colour of a film d (three wavelengths).
 *
 * @param d  Thickness. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 filmC( float d )
{
    // Thin-film colours: three wavelengths.
    return 0.5 + 0.5 * cos( 6.2831853 * d * vec3( 1.0 / 0.65, 1.0 / 0.53, 1.0 / 0.45 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.6 + 0.5;
    vec3  road = imgK( uv, 1.0 );
    road = mix( vec3( luma( road ) ), road, 0.3 ) * ( 0.15 + 0.25 * clamp( roadP, 0.0, 1.0 ) );
    road *= 0.8 + 0.4 * valueNoise2( p * 250.0 );
    vec3 lamp_c = mix( vec3( 0.6, 0.75, 1.0 ), vec3( 1.0, 0.6, 0.25 ), mode );
    // Swirling film thickness.
    float T = 0.03 * sceneTime + 0.2 * audioAdvance;
    float sw = 0.6 + 1.2 * clamp( swirlP, 0.0, 1.0 );
    vec2  q = p * 1.5;
    vec2  w1 = vec2( fbm3( q + T ), fbm3( q - T + 5.0 ) ) - 0.5;
    vec2  w2 = vec2( fbm3( q * 1.7 + sw * w1 * 2.0 + 3.0 ), fbm3( q * 1.7 + sw * w1 * 2.0 + 8.0 ) ) - 0.5;
    float th = fbm( q + sw * w2 * 2.0 );
    float cover = smoothstep( 0.35 - 0.2 * clamp( filmP, 0.0, 1.0 ) + 0.1 * rough, 0.5,
                              th + 0.1 * ( fbm3( p * 8.0 ) - 0.5 ) * rough );
    float d = 0.3 + ( 0.6 + 1.2 * clamp( audioSpread, 0.0, 1.0 ) ) * th + hueP * 0.159 * 0.5;
    vec3  film = filmC( d );
    film = max( mix( vec3( luma( film ) ), film, 1.1 ), 0.0 );
    // The film shows as reflected light: stronger where the road reflects the lamp.
    vec2  lp = vec2( 0.5 * sin( 0.013 * sceneTime ), 0.5 );
    float refl = 0.25 + 0.75 * exp( -length( ( p - lp ) * vec2( 1.0, 0.4 ) ) * 1.2 );
    vec3  col = road + film * cover * refl * ( 0.3 + 0.3 * swell );
    // Wet sheen and the lamp's glint streak.
    float glint = exp( -abs( p.x - lp.x ) * 25.0 ) * exp( -abs( p.y - lp.y + 0.3 ) * 1.5 );
    col += lamp_c * ( glint * ( 0.3 + 1.0 * kick ) + refl * 0.05 * swell );
    finish( col );
}
