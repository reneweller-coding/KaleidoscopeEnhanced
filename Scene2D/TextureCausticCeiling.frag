#version 330 core
/*****************************************************************************\
 *                              TextureCausticCeiling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CAUSTIC CEILING: sunlight through moving water, cast onto a pale surface -- the bright, sharp,
 *  ever-changing net of caustic lines that dances on the bottom of a pool, but the water's surface is shaped by the
 *  photograph: its relief becomes the waves, so the net takes the photo's structure (tight cells over fine grain,
 *  long lines along veins and ridges), and the light carries the photo's colours, split into rainbow fringes at the
 *  brightest lines.
 *
 *  The waves travel continuously; the net is endless and mirrors without seams.
 *
 *  The caustic is computed properly: each point of the water surface
 *  refracts the light by the surface slope; the brightness where the rays
 *  land is the inverse of the area they spread over (the Jacobian).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the waves travel (integrated, jump-free)
 *    audioSpread     -> the depth of the water (focus): lines sharpen or soften
 *    audioRoughness  -> choppy small waves on top
 *    audioMode       -> the light warms in major
 *    audioHigh       -> sparkle on the brightest lines (light)
 *    audioSwell      -> sun strength (slow)
 *
 *  Knobs: waveP (share of photo relief vs. free waves), scaleP, fringeP
 *  (colour fringes), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float waveP;   ///< Wave knob.
uniform float scaleP;  ///< Scale knob.
uniform float fringeP; ///< Fringe knob: colour fringes, 0..1.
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
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
}

/** @{ */
float gT, gW, gRough; ///< gT: The chain's (or scene's) time this frame; gW: Strength of the photo's influence on the
                      ///< waves this frame, 0..1; gRough: The music's roughness this frame, 0..1.
/** @} */

/**  Water surface: a sum of smooth travelling plane waves, with its slope and curvature computed analytically (finite
 * differences of finite differences drown the caustic in float noise).
 *
 * @param q  The point. (in)
 * @param g  Receives the slope. (out)
 * @param H  Receives the Hessian (xx, yy, xy). (out)
 *
 * The photo shapes the water through the waves' strength and direction, read at a very soft mip. Returns slope (xy) and
 * the Hessian (xx, yy, xy) packed in a mat3-ish way.
 **/
void waves( vec2 q, out vec2 g, out vec3 H )
{
    vec2  uv = q * 0.12 + 0.5 + vec2( gT * 0.006, gT * 0.004 );
    vec3  ph = imgLod( uv, 7.5 );
    float amp = mix( 1.0, 0.4 + 1.4 * luma( ph ), gW ) * 0.9;
    float rot = gW * 2.0 * ( ph.r - ph.b );
    g = vec2( 0.0 );
    H = vec3( 0.0 );
    for ( int k = 0; k < 7; ++k )
    {
        float fk = float( k );
        float a = fk * 2.39996 + rot;
        vec2  d = vec2( cos( a ), sin( a ) );
        float f = 1.3 + 0.55 * fk;
        float ph0 = dot( q, d ) * f + gT * ( 0.7 + 0.15 * fk ) + fk * 1.7;
        float A = amp / ( f * f );
        g += A * cos( ph0 ) * f * d;
        H += -A * sin( ph0 ) * f * f * vec3( d.x * d.x, d.y * d.y, d.x * d.y );
    }
    // small chop on top (roughness)
    vec2  d1 = vec2( 5.3, 3.1 ), d2 = vec2( -2.7, 6.1 );
    float c1 = 0.012 * gRough;
    float s1 = sin( dot( q, d1 ) + gT * 2.0 ), s2 = sin( dot( q, d2 ) - gT * 1.7 );
    g += c1 * ( cos( dot( q, d1 ) + gT * 2.0 ) * d1 * s2 + s1 * cos( dot( q, d2 ) - gT * 1.7 ) * d2 );
}

/**  Caustic brightness: rays land at q - depth*grad(h); the area element of that map is det(I - depth*Hessian).
 *
 * @param q      The point. (in)
 * @param depth  Depth of the water. (in)
 *
 * @return
 *   The caustic brightness.
 **/
float causticAt( vec2 q, float depth )
{
    vec2 g;
    vec3 H;
    waves( q, g, H );
    float jxx = 1.0 - depth * H.x, jyy = 1.0 - depth * H.y, jxy = -depth * H.z;
    float det = abs( jxx * jyy - jxy * jxy );
    return 1.0 / ( det + 0.015 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    gT = sceneTime * 0.35 + 2.5 * audioAdvance;
    gW = 0.35 + 0.6 * clamp( waveP, 0.0, 1.0 );
    gRough = clamp( audioRoughness, 0.0, 1.0 );
    float sc = 3.5 + 3.0 * clamp( scaleP, 0.0, 1.0 );
    vec2  q = p * sc;
    float depth = 0.9 + 0.8 * clamp( audioSpread, 0.0, 1.0 );

    // Dispersion: each colour channel focuses at a slightly different depth.
    float fr = 0.03 * clamp( fringeP, 0.0, 1.0 ) + 0.01;
    float cr = causticAt( q, depth * ( 1.0 - fr ) );
    float cg = causticAt( q, depth );
    float cb = causticAt( q, depth * ( 1.0 + fr ) );
    vec3  c = vec3( cr, cg, cb );
    // Light colour: the photo's colour where it lands, warmer in major.
    vec3 ph = imgLod( q * 0.15 + 0.5 + vec2( gT * 0.006, gT * 0.004 ), 5.0 );
    vec3 light_c = mix( vec3( 0.85, 0.95, 1.05 ), vec3( 1.1, 0.97, 0.8 ), clamp( audioMode, 0.0, 1.0 ) );
    light_c *= mix( vec3( 1.0 ), glowColour( ph, q * 0.3, hueP * 0.159 ) * 1.3, 0.45 );
    // The floor: pale tiles tinted by water, the caustic on top.
    // The floor is the photo itself, under water (tinted, the ripples bend it).
    vec2 g0;
    vec3 H0;
    waves( q, g0, H0 );
    vec3 bottom = imgLod( q * 0.15 + 0.5 - g0 * 0.02, 1.5 );
    vec3 floor_c = mix( vec3( 0.1, 0.18, 0.24 ), bottom * vec3( 0.55, 0.75, 0.85 ), 0.6 );
    vec3 col = floor_c * ( 0.7 + 0.03 * cg ) + light_c * c * 0.09 * ( 0.7 + 0.6 * swell );
    col += vec3( 1.0 ) * smoothstep( 12.0, 30.0, cg ) * ( 0.1 + 0.5 * hi );
    finish( col );
}
