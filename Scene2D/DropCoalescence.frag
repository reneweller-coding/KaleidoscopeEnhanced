#version 330 core
/*****************************************************************************\
 *                              DropCoalescence.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DROP COALESCENCE: coloured liquid drops seen from above in a dark dish -- glossy blobs of ink-coloured liquid
 *  wander, touch, and flow into each other with a soft neck, their colours mixing where they merge, then pull apart
 *  again; each drop is a small lens showing the photograph magnified and bent inside it, with a bright meniscus
 *  highlight and a darker rim.
 *
 *  The drops' colours come from the photo beneath them. Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drops wander (integrated, jump-free)
 *    audioSpread     -> drop size: more merging when the music is wide
 *    audioRoughness  -> a haze of tiny satellite droplets
 *    audioKick       -> the highlights flare (light)
 *    audioMode       -> the dish: cool in minor, warm in major
 *    audioSwell      -> the photo glows through the dish (slow)
 *
 *  Knobs: countP (drop scale), mergeP (how readily they merge), lensP (lens strength), hueP.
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

uniform float countP; ///< Count knob: drop scale, 0..1.
uniform float mergeP; ///< Merge knob: how readily they merge, 0..1.
uniform float lensP;  ///< Lens knob, 0..1.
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
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}

/**  Metaball field of one drop layer: value, gradient and colour-weighted sum.
 *
 * @param q     The point (cell units). (in)
 * @param T     Time of the drops' motion. (in)
 * @param rad   Radius of the drops. (in)
 * @param seed  Seed of the layer. (in)
 * @param F     The field value; the layer's share is added. (in,out)
 * @param G     The field gradient; the layer's share is added. (in,out)
 * @param C     The colour sum; the layer's share is added. (in,out)
 * @param W     The weight sum; the layer's share is added. (in,out)
 **/
void dropField( vec2 q, float T, float rad, float seed, inout float F, inout vec2 G, inout vec3 C, inout float W )
{
    vec2 gi = floor( q );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h1 = hash21( id + seed ), h2 = hash21( id + seed + 3.1 ), h3 = hash21( id + seed + 7.7 );
            vec2  c = id + 0.5
                      + 0.42
                            * vec2( sin( T * ( 0.6 + 0.5 * h1 ) + h2 * 6.28 ),
                                    cos( T * ( 0.5 + 0.5 * h2 ) + h3 * 6.28 ) );
            float r = rad * ( 0.55 + 0.45 * sin( T * 0.3 + h1 * 6.28 ) * 0.5 + 0.45 * h3 );
            vec2  d = q - c;
            float e = exp( -dot( d, d ) / ( r * r ) * 2.5 );
            F += e;
            G += e * ( -5.0 * d / ( r * r ) );
            vec2 cuv = c / 7.0 * 0.8 + 0.5;
            vec3 pc = glowColour( imgLod( cuv, 4.0 ), c * 0.1, hueP * 0.159 + seed * 0.07 );
            vec3 fc = hsv2rgb( vec3( fract( hueP * 0.159 + h2 * 0.6 + 0.02 * T ), 0.8, 1.0 ) );
            C += e * mix( pc, fc, 0.25 + 0.5 * step( 0.5, h1 ) );
            W += e;
        }
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float S = 3.5 + 3.5 * clamp( countP, 0.0, 1.0 );
    vec2  q = p * S + vec2( 0.05, 0.03 ) * sceneTime;
    float T = 0.25 * sceneTime + 1.5 * audioAdvance;
    float rad = 0.55 + 0.15 * clamp( audioSpread, 0.0, 1.0 );
    float F = 0.0, W = 0.0;
    vec2  G = vec2( 0.0 );
    vec3  C = vec3( 0.0 );
    dropField( q, T, rad, 0.0, F, G, C, W );
    // Satellite droplets: a second, finer layer that joins the same field.
    float sat = 0.25 + 0.75 * clamp( audioRoughness, 0.0, 1.0 );
    float F2 = 0.0, W2 = 0.0;
    vec2  G2 = vec2( 0.0 );
    vec3  C2 = vec3( 0.0 );
    dropField( q * 3.0 + 11.0, T * 1.3, 0.3, 5.0, F2, G2, C2, W2 );
    // Satellites keep clear of the big drops (no warts on their domes).
    float away = 1.0 - smoothstep( 0.15, 0.4, F );
    float ks = 0.9 * sat * away;
    F += F2 * ks;
    G += G2 * 3.0 * ks;
    C += C2 * ks;
    W += W2 * ks;
    vec3  drop_c = C / max( W, 1e-4 );
    float th = 0.5 - 0.18 * clamp( mergeP, 0.0, 1.0 );
    float aa = length( G ) * S / resolution.y * 1.5 + 1e-3;
    float inside = smoothstep( th - aa, th + aa, F );
    float h = smoothstep( th, th + 0.9, F ); // dome height
    vec2  uv = p * 0.8 + 0.5 + vec2( 0.004, 0.003 ) * sceneTime;
    // The dish: the photo, dark and slightly blurred.
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3 dish = imgLod( uv, 2.5 ) * ( 0.07 + 0.1 * swell ) * mix( vec3( 0.7, 0.85, 1.1 ), vec3( 1.1, 0.9, 0.7 ), mode );
    // Inside: the photo magnified by the lens, tinted by the drop's colour.
    vec2 n2 = -G / ( 1.0 + length( G ) * 0.15 ) * 0.08 * ( 0.4 + 0.8 * clamp( lensP, 0.0, 1.0 ) );
    vec3 seen = imgLod( uv + n2 / S * 4.0, 0.6 );
    vec3 dcol = mix( drop_c, drop_c * ( 0.35 + 1.3 * luma( seen ) ) + seen * 0.25, 0.7 );
    dcol *= 0.6 + 0.6 * h;
    // Darker rim where the surface is steep, bright meniscus highlight.
    vec3  nrm = normalize( vec3( -G * 0.2, 1.0 ) );
    float rim = 1.0 - nrm.z;
    dcol *= 1.0 - 0.6 * smoothstep( 0.1, 0.6, rim );
    float spec = pow( max( dot( nrm, normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0 ), 40.0 ) * 1.3;
    float spec2 = pow( max( dot( nrm, normalize( vec3( 0.5, -0.3, 0.8 ) ) ), 0.0 ), 200.0 );
    vec3  col = mix( dish, dcol, inside );
    col += inside * ( spec * ( 0.5 + 0.9 * kick ) + spec2 * 0.4 ) * vec3( 1.0, 0.98, 0.95 );
    // A faint shadow ring around each drop on the dish.
    col *= 1.0 - ( 1.0 - inside ) * 0.5 * smoothstep( th * 0.4, th, F );
    finish( col );
}
