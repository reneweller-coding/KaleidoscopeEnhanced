#version 330 core
/*****************************************************************************\
 *                              TextureBubbleColumn.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE BUBBLE COLUMN: columns of rising bubbles in a dark aquarium -- streams of bubbles of every size well up
 *  from below in wavering columns, big ones wobbling and flattening as they rise, small ones racing in tight
 *  spirals, each bubble a little mirror with a bright rim and a highlight, catching and bending the coloured light
 *  of the photograph behind the glass.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the bubbles rise (integrated, jump-free)
 *    audioSpread     -> the columns spread into plumes
 *    audioKick       -> the rims flash (light)
 *    audioMode       -> the water: blue in minor, green-gold in major
 *    audioHigh       -> the small bubbles sparkle (light)
 *    audioSwell      -> the light behind (slow)
 *
 *  Knobs: columnP (column spacing), sizeP (bubble size), lensP (lens effect), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float columnP; ///< Column knob: column spacing, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float lensP;   ///< Lens knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec3  water_c = mix( vec3( 0.1, 0.25, 0.5 ), vec3( 0.2, 0.45, 0.3 ), mode );
    vec2  uv = p * 0.5 + 0.5;
    vec3  behind = imgLod( uv, 3.0 );
    vec3  col = mix( water_c * 0.15, behind * water_c * 1.5, 0.3 + 0.4 * swell );
    float T = 0.25 * sceneTime + 1.5 * audioAdvance;
    float cw = 0.25 + 0.3 * clamp( columnP, 0.0, 1.0 );
    float plume = 0.02 + 0.08 * clamp( audioSpread, 0.0, 1.0 );
    float pxs = 1.5 / resolution.y;
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L ); // bubble size class: 0 big .. 2 small
        float R = ( 0.035 - 0.009 * fl ) * ( 0.7 + 0.6 * clamp( sizeP, 0.0, 1.0 ) );
        float spacing = R * 3.2;
        float col_i = floor( p.x / cw + fl * 0.33 );
        for ( int k = -1; k <= 1; ++k )
        {
            float ci = col_i + float( k );
            float h = hash11( ci * 1.37 + fl * 5.0 );
            if ( h > 0.7 )
                continue;
            float cx = ( ci + 0.5 - fl * 0.33 ) * cw + 0.08 * sin( p.y * 2.0 + h * 6.28 + T * 0.3 );
            float speed = ( 1.0 + 0.8 * fl ) * ( 0.7 + 0.6 * h );
            float y = p.y + T * speed * 0.3;
            float bi = floor( y / spacing );
            for ( int m = -1; m <= 1; ++m )
            {
                float b = bi + float( m );
                float hb = hash21( vec2( b, ci + fl * 17.0 ) );
                if ( hb > 0.75 )
                    continue;
                float wob = plume * ( hb - 0.5 ) * 2.0 + ( 0.01 + 0.02 * fl ) * sin( b * 1.7 + T * ( 3.0 + fl * 3.0 ) );
                vec2  c = vec2( cx + wob, ( b + 0.5 ) * spacing - T * speed * 0.3 );
                vec2  d = p - c;
                float rb = R * ( 0.7 + 0.6 * hash21( vec2( ci, b ) + 3.0 ) );
                // Big bubbles flatten and wobble.
                d.y *= 1.0 + ( 0.25 - 0.1 * fl ) * ( 0.5 + 0.5 * sin( T * 4.0 + b ) );
                float r = length( d ) / rb;
                if ( r > 1.3 )
                    continue;
                float inside = smoothstep( 1.0 + pxs / rb, 1.0 - pxs / rb, r );
                // Lens: the photo behind, flipped and squeezed.
                vec3  lens_c = imgLod( uv - d * ( 2.0 + 4.0 * clamp( lensP, 0.0, 1.0 ) ), 2.0 ) * water_c * 1.8;
                float rim = smoothstep( 0.75, 1.0, r ) * inside;
                float hl = smoothstep( 0.35, 0.1, length( d / rb - vec2( -0.35, 0.35 ) ) );
                vec3  bc = mix( lens_c * 0.6, mix( water_c, vec3( 1.0 ), 0.6 ), rim * ( 0.7 + 0.8 * kick ) )
                           + vec3( 1.0 ) * hl * ( 0.6 + hi * step( 1.5, fl ) * 1.0 );
                col = mix( col, bc, inside );
            }
        }
    }
    col = mix( col, col * glowColour( behind, p, hueP * 0.159 ) * 1.3, 0.06 );
    finish( col );
}
