#version 330 core
/*****************************************************************************\
 *                              TextureStainedGlassField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE STAINED GLASS FIELD: an endless wall of stained glass lit from behind -- the photograph is cut into
 *  glass pieces of irregular, slightly curved shapes, each piece a single deep jewel colour taken from the photo at
 *  that place, joined by dark lead cames; the light behind the glass moves slowly, so pieces brighten and dim in
 *  drifting waves, and the glass itself has ripples and seeds that make the light sparkle.
 *
 *  The pieces recut themselves slowly (the leading wanders).  Endless and mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the light behind drifts (integrated, jump-free)
 *    audioSpread     -> piece size (wide spectrum = smaller pieces)
 *    audioRoughness  -> the glass ripples more
 *    audioMode       -> the light warms in major
 *    audioBass       -> the light's strength (light)
 *    audioHigh       -> seeds in the glass sparkle (light)
 *
 *  Knobs: sizeP (piece size), leadP (lead width), saturateP (colour depth), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.

uniform float sizeP;     ///< Size knob, 0..1.
uniform float leadP;     ///< Lead knob: lead width, 0..1.
uniform float saturateP; ///< Saturate knob: colour depth, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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
    float bass = clamp( audioBass, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float sc = ( 4.0 + 5.0 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.8 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  q = p * sc;
    q += 0.25 * vec2( fbm3( q * 0.3 + 0.01 * sceneTime ), fbm3( q * 0.3 + 5.0 - 0.01 * sceneTime ) ); // curved pieces
    // Voronoi pieces: nearest and second-nearest centres.
    vec2  gi = floor( q ), gf = fract( q );
    float f1 = 9.0, f2 = 9.0;
    vec2  id = vec2( 0.0 ), c1 = vec2( 0.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  o = vec2( i, j );
            vec2  c = o + 0.5 + 0.4 * sin( 0.03 * sceneTime + 6.28 * hash22( gi + o ) );
            float d = length( gf - c );
            if ( d < f1 )
            {
                f2 = f1;
                f1 = d;
                id = gi + o;
                c1 = c;
            }
            else if ( d < f2 )
                f2 = d;
        }
    float border = f2 - f1;
    // The piece's colour: the photo at the piece's centre, made into deep glass.
    vec2 cuv = ( gi + c1 ) / sc * 0.7 + 0.5;
    vec3 ph = imgLod( cuv, 4.0 );
    // The photo's hue where the photo has one, the knob's where it is grey -- mixed as colours over a band of
    // the saturation.  Chosen by `satOf( ph ) > 0.2` the colour flipped in one frame when a photo's cross-fade
    // carried the sample across the threshold (the calm bench, 03.12.2026; TextureSpillBloom had the same).
    float ho = 0.3 * ( hash21( id + 4.0 ) - 0.5 );
    vec2  sv = vec2( 0.75 + 0.2 * clamp( saturateP, 0.0, 1.0 ), 1.0 );
    vec3  glass = mix( hsv2rgb( vec3( fract( hueP * 0.159 + hash21( id ) * 0.6 + ho ), sv ) ),
                       hsv2rgb( vec3( fract( hueOf( ph ) + ho ), sv ) ), smoothstep( 0.08, 0.22, satOf( ph ) ) );
    glass = mix( glass, glass * glass, 0.5 * clamp( saturateP, 0.0, 1.0 ) );
    glass *= 0.6 + 0.6 * luma( ph );
    // Backlight: drifting brightness waves, warm or cool.
    float light = 0.45 + 0.55 * fbm3( p * 1.2 + vec2( 0.06 * sceneTime + 0.6 * audioAdvance, 0.0 ) );
    vec3  light_c = mix( vec3( 0.9, 0.95, 1.1 ), vec3( 1.15, 1.0, 0.8 ), clamp( audioMode, 0.0, 1.0 ) )
                    * ( 0.7 + 0.6 * bass );
    // Glass texture: ripples and seeds.
    float ripple = 0.85 + 0.15 * valueNoise2( q * ( 4.0 + 4.0 * rough ) + id );
    vec2  sq = q * 9.0, si = floor( sq );
    float seed = step( 0.93, hash21( si ) ) * smoothstep( 0.3, 0.0, length( fract( sq ) - 0.5 ) );
    vec3  col = glass * light_c * light * ripple * 1.5;
    col += vec3( 1.0 ) * seed * light * ( 0.2 + 0.9 * hi );
    // Lead cames: dark, slightly rounded, a faint highlight.
    float lw = 0.04 + 0.06 * clamp( leadP, 0.0, 1.0 );
    float px = sc / resolution.y * 1.5;
    float lead = smoothstep( lw + px, lw - px, border );
    vec3  lead_c = vec3( 0.04, 0.04, 0.045 ) + vec3( 0.12 ) * smoothstep( lw, 0.0, abs( border - lw * 0.5 ) ) * 0.3;
    col = mix( col, lead_c, lead );
    // Glow bleeding past the lead into the room.
    col += glass * light_c * light * 0.08;
    finish( col );
}
