#version 330 core
/*****************************************************************************\
 *                              TextureBokehStreams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE BOKEH STREAMS: rivers of out-of-focus lights -- like city traffic seen through a defocused lens at
 *  night, streams of soft glowing discs flow along gently curving lanes across the view, near ones large and faint,
 *  far ones small and bright, each disc with the faint ring and cat's-eye shape of a real lens; the colours come
 *  from the photograph (warm red tail lights, white headlights, its own hues).
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the streams flow (integrated, jump-free)
 *    audioSpread     -> the defocus (disc size)
 *    audioKick       -> the discs brighten (light)
 *    audioMode       -> palette: cool city in minor, warm traffic in major
 *    audioHigh       -> sparkles on the near discs (light)
 *    audioSwell      -> haze (slow)
 *
 *  Knobs: laneP (lane count), densityP (lights per lane), curveP (lane curvature), hueP.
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

uniform float laneP;    ///< Lane knob: lane count, 0..1.
uniform float densityP; ///< Density knob, 0..1.
uniform float curveP;   ///< Curve knob: lane curvature, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 0.15 * sceneTime + 1.0 * audioAdvance;
    vec3  col = vec3( 0.01, 0.012, 0.02 ) + imgLod( p * 0.5 + 0.5, 5.0 ) * 0.03 * ( 0.5 + swell );
    float defocus = 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 );
    float curv = 0.1 + 0.3 * clamp( curveP, 0.0, 1.0 );
    for ( int L = 0; L < 3; ++L )
    {
        float fl = float( L ); // 0 near .. 2 far
        float depth = 1.0 + fl * 0.8;
        float n_l = 3.0 + 3.0 * clamp( laneP, 0.0, 1.0 );
        // Lane coordinate: y bent by a slow curve.
        float y = p.y * depth + curv * sin( p.x * 1.2 * depth + fl * 2.0 + 0.05 * sceneTime );
        float lane = floor( y * n_l / 2.0 + 0.5 );
        float ly = y - lane * 2.0 / n_l;
        float dir = mod( lane, 2.0 ) < 0.5 ? 1.0 : -1.0;
        float speed = ( 0.6 + 0.4 * hash11( lane + fl * 7.0 ) ) * dir;
        float x = p.x * depth + T * speed * ( 1.2 - 0.3 * fl );
        float cell = 0.35 - 0.15 * clamp( densityP, 0.0, 1.0 );
        float ci = floor( x / cell );
        float R = ( 0.05 + 0.05 / depth ) * defocus;
        for ( int k = -1; k <= 1; ++k )
        {
            float c = ci + float( k );
            float h = hash21( vec2( c, lane + fl * 13.0 ) );
            if ( h > 0.7 )
                continue;
            vec2 ctr = vec2( ( c + 0.5 + 0.3 * ( hash21( vec2( lane, c ) + 2.0 ) - 0.5 ) ) * cell, 0.0 );
            vec2 d = vec2( x, ly * 1.0 ) - ctr - vec2( 0.0, ( hash21( vec2( c, lane ) + 5.0 ) - 0.5 ) * 0.3 / n_l );
            // Cat's-eye: discs toward the edge of the frame are clipped by a second circle.
            vec2  cat = p * 0.25;
            float dd = max( length( d ), length( d + cat * R * 4.0 ) * 0.95 );
            float disc = smoothstep( R, R * 0.9, dd );
            float ring = smoothstep( R * 0.8, R, dd ) * disc;
            vec3  pc = glowColour( imgLod( vec2( hash21( vec2( c, lane ) ), hash21( vec2( lane, c + 3.0 ) ) ), 3.0 ),
                                   vec2( c, lane ), hueP * 0.159 );
            vec3  traffic = dir > 0.0 ? vec3( 1.0, 0.25, 0.1 ) : vec3( 1.0, 0.95, 0.85 );
            vec3  lc = mix( mix( pc, vec3( 0.5, 0.7, 1.0 ) * luma( pc ) * 2.0, 0.4 ), mix( pc, traffic, 0.6 ), mode );
            float I = ( 0.25 + 0.35 * fl ) * ( 1.0 + 0.8 * kick )
                      * ( 0.7 + 0.3 * sin( sceneTime * ( 0.5 + h ) + h * 6.28 ) );
            col += lc * ( disc * 0.6 + ring * 0.5 ) * I;
            col += vec3( 1.0 ) * ring * hi * 0.3 * step( fl, 0.5 );
        }
    }
    col = mix( col, vec3( 0.08, 0.09, 0.12 ), 0.15 * swell );
    finish( col );
}
