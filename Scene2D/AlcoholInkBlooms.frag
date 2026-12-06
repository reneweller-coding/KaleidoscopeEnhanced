#version 330 core
/*****************************************************************************\
 *                              AlcoholInkBlooms.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ALCOHOL INK BLOOMS: alcohol ink on white synthetic paper, blooming -- drops of intensely coloured ink spread out
 *  in soft-edged pools, each pool pushing its pigment to the rim so it ends in a dark, sharp, lacy boundary, often
 *  with a thin metallic gold line along it; pools push into each other, leaving pale channels and cell-like shapes;
 *  the paper shows white where the alcohol has cleared it.
 *
 *  New blooms keep opening and spreading over the old ones.  The ink colours come from the photograph. An endless
 *  field, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the blooms spread (integrated, jump-free)
 *    audioHarmAdvance -> the blooms' clock steps on with every chord change
 *    audioSpread     -> bloom size
 *    audioRoughness  -> the rims get lacier
 *    audioHigh       -> the gold lines glint (light)
 *    audioSwell      -> ink saturation (slow)
 *
 *  Knobs: bloomsP (how many), goldP (metallic rims), paperP (how much white
 *  shows), hueP.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioHigh;        ///< High band level, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float bloomsP; ///< Blooms knob: how many, 0..1.
uniform float goldP;   ///< Gold knob: metallic rims, 0..1.
uniform float paperP;  ///< Paper knob: how much white shows, 0..1.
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
    vec2  p = screenP() * 1.6;
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    float T = 0.05 * sceneTime + 0.4 * audioAdvance + 0.04 * audioHarmAdvance;

    // Blooms on a jittered grid in "time layers": each layer is a generation
    // of drops; a drop's radius grows over its life, later ones lie on top.
    vec3  paper = vec3( 0.97, 0.96, 0.94 );
    vec3  col = paper;
    float rim_acc = 0.0, gold_acc = 0.0;
    float size = 0.55 + 0.45 * clamp( audioSpread, 0.0, 1.0 );
    float dens = 0.45 + 0.4 * clamp( bloomsP, 0.0, 1.0 );
    for ( int L = 0; L < 4; ++L )
    {
        float fl = float( L );
        // Each generation cycles: born, grows, then is covered by the next.
        float gen = floor( T + fl * 0.25 );
        float life = fract( T + fl * 0.25 );
        vec2  q = p / size + hash22( vec2( gen, fl ) ) * 11.0;
        vec2  gi = floor( q );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 id = gi + vec2( i, j );
                // A bloom is there by its lot against the knob -- over a band: the knob is modulated, and blooms whose
                // lot it crossed stood in the picture, or were gone, from one frame to the next (the calm bench over
                // Ambient, 03.12.2026: still 10 times the neighbourhood after the pigment's switch had gone).
                float there = smoothstep( -0.03, 0.03, dens - hash21( id + gen * 3.1 ) );
                if ( there <= 0.0 )
                    continue;
                vec2 c = id + 0.5 + 0.3 * ( hash22( id + gen ) - 0.5 );
                vec2 d = q - c;
                d += 0.18 * vec2( fbm3( q * 1.3 + id ), fbm3( q * 1.3 + id + 5.0 ) ) - 0.09; // organic, not circular
                float ang = atan( d.y, d.x );
                vec2  dir = vec2( cos( ang ), sin( ang ) );
                // Irregular, lacy rim (noise on the circle, seamless).
                float R = ( 0.25 + 0.5 * smoothstep( 0.0, 0.8, life ) ) * ( 0.7 + 0.35 * hash21( id + 9.0 ) );
                float lace = 0.12 * ( fbm3( dir * 2.5 + id + gen ) - 0.5 )
                             + ( 0.015 + 0.04 * rough ) * ( valueNoise2( dir * 7.0 + id ) - 0.5 );
                float r = length( d ) / R + lace;
                float inside = smoothstep( 1.0, 0.97, r );
                // Ink: pale in the middle (the alcohol pushed it out), dense at the rim.
                float dens2 = mix( 0.35, 1.0, smoothstep( 0.3, 0.97, r ) );
                vec3  ph = imgLod( id * 0.093 + gen * 0.17, 5.0 );
                // The photo's hue where the photo has one, the knob's where it is grey -- mixed as colours over a band
                // of the saturation.  Chosen by `satOf( ph ) > 0.2` the colour flipped in one frame when a photo's
                // cross-fade carried the sample across the threshold (the calm bench, 03.12.2026; TextureSpillBloom had
                // the same).
                float ho = 0.12 * hash21( id + gen ) + 0.1 * fl;
                vec3  ink = mix( hsv2rgb( vec3( fract( hueP * 0.159 + ho ), 0.85, 0.85 ) ),
                                 hsv2rgb( vec3( fract( hueOf( ph ) + ho ), 0.85, 0.85 ) ),
                                 smoothstep( 0.12, 0.28, satOf( ph ) ) );
                ink = mix( vec3( 1.0 ), ink, ( 0.55 + 0.4 * swell ) * dens2 );
                // Fade out at the end of life (covered by the next layer anyway).
                float a = inside * smoothstep( 0.0, 0.05, life ) * smoothstep( 1.0, 0.8, life ) * there;
                col = mix( col, col * ink, a );
                float rim = exp( -pow( ( r - 0.99 ) / 0.018, 2.0 ) ) * smoothstep( 0.0, 0.05, life )
                            * smoothstep( 1.0, 0.8, life ) * there;
                rim_acc = max( rim_acc, rim );
                // (the gold rim fades in with its bloom: it stood at once in the frame a generation was born)
                gold_acc = max( gold_acc, exp( -pow( ( r - 1.015 ) / 0.008, 2.0 ) ) * step( 0.5, hash21( id + 17.0 ) )
                                              * smoothstep( 0.0, 0.05, life ) * smoothstep( 1.0, 0.8, life ) * there );
            }
    }
    // Dark lacy rims, and gold lines along some of them.
    col *= 1.0 - 0.55 * rim_acc;
    vec3 gold = vec3( 1.0, 0.8, 0.35 );
    col = mix( col, gold * ( 0.8 + 0.8 * hi ), gold_acc * ( 0.3 + 0.7 * clamp( goldP, 0.0, 1.0 ) ) );
    // Paper shows more where cleared.
    col = mix( col, paper, 0.15 * clamp( paperP, 0.0, 1.0 ) );
    finish( col * 0.95 );
}
