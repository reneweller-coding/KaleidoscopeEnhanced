#version 330 core
/*****************************************************************************\
 *                              PointillistDots.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POINTILLIST DOTS: the photograph repainted as a pointillist canvas in the manner of Seurat and Signac --
 *  thousands of small round dabs of pure colour set side by side, each dab picking its hue from the photo but split
 *  into complementary pure pigments that the eye mixes, the dabs slightly overlapping, varied in size, set in the
 *  direction of the forms; the dabs are continually repainted: one by one they fade and new ones appear, so the
 *  canvas shimmers like air in summer light.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the repainting (integrated, jump-free)
 *    audioSpread     -> dab size (wide spectrum = smaller dabs)
 *    audioMode       -> the palette: cooler in minor, warmer in major
 *    audioSwell      -> saturation of the pure colours (slow)
 *    audioHigh       -> brighter white dabs of light (light)
 *    audioRoughness  -> the dabs scatter more
 *
 *  Knobs: sizeP (dab size), splitP (colour splitting), zoomP (how close), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;      ///< High band level (above 6 kHz), 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float splitP; ///< Split knob: colour splitting, 0..1.
uniform float zoomP;  ///< Zoom knob, 0..1.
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
/**  What a pattern is drawn on: k = 0 the paper of one colour, 1 the paper's light on the photo's picture.
 *
 * @param p      The place, as screenP() gives it. (in)
 * @param paper  The paper's colour. (in)
 * @param k      How much of the picture it shows, 0..1. (in)
 *
 * @return
 *   The ground's colour.
 **/
vec3 groundOf( vec2 p, vec3 paper, float k )
{
    vec3  g = mix( richOf( p * 0.62 + 0.5, 3.6 ), richOf( p * 0.62 + 0.5, 1.5 ), 0.25 );
    float l = max( luma( g ), 0.004 );
    return mix( paper, luma( paper ) * g / l * ( 0.35 + 0.85 * l / ( 0.3 + l ) ), k );
}
/**  Gradient of the photo's luma at a mip level (per UV unit).
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The luma gradient per UV unit.
 **/
vec2 texGrad( vec2 uv, float lod )
{
    float e = exp2( lod ) / 1024.0;
    return vec2( luma( imgLod( uv + vec2( e, 0.0 ), lod ) ) - luma( imgLod( uv - vec2( e, 0.0 ), lod ) ),
                 luma( imgLod( uv + vec2( 0.0, e ), lod ) ) - luma( imgLod( uv - vec2( 0.0, e ), lod ) ) )
           / ( 2.0 * e );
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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float zoom = 0.6 + 0.6 * clamp( zoomP, 0.0, 1.0 );
    vec2  uv0 = p * zoom + 0.5 + vec2( 0.004, 0.003 ) * sceneTime;
    float ds = ( 0.026 + 0.018 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.2 - 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    vec3  canvas = vec3( 0.92, 0.9, 0.84 );
    canvas = groundOf( p, canvas, 0.9 );
    vec3  col = canvas * 0.9;
    float rep = 0.15 * sceneTime + 1.5 * audioAdvance;
    // Two staggered layers of dabs so they overlap and fill the canvas.
    for ( int L = 0; L < 2; ++L )
    {
        float fl = float( L );
        vec2  g = p / ds + fl * vec2( 0.5, 0.37 );
        vec2  gi = floor( g );
        for ( int j = -1; j <= 1; ++j )
            for ( int i = -1; i <= 1; ++i )
            {
                vec2 id = gi + vec2( i, j );
                // Each dab is repainted now and then (a new generation, fading in).
                float h = hash21( id + fl * 13.0 );
                float life = fract( rep * ( 0.3 + 0.4 * h ) + h );
                float gen = floor( rep * ( 0.3 + 0.4 * h ) + h );
                vec2  c = id + 0.5 + ( 0.3 + 0.2 * clamp( audioRoughness, 0.0, 1.0 ) ) * ( hash22( id + gen ) - 0.5 );
                vec2  cp = ( c - fl * vec2( 0.5, 0.37 ) ) * ds;
                vec3  ph = richOf( cp * zoom + 0.5 + vec2( 0.004, 0.003 ) * sceneTime, 3.0 );
                // Split the photo colour into pure pigments: the dab takes the
                // hue, pushed to full saturation, or its complement / white, so
                // the average matches the photo but the dabs are pure.
                float hh = hueOf( ph );
                float sat = satOf( ph );
                float pick = hash21( id + gen * 3.0 + 5.0 );
                float split = 0.12 + 0.22 * clamp( splitP, 0.0, 1.0 );
                float hue = fract( hh + ( pick < split * 0.5 ? 0.5 : pick < split ? 0.08
                                                                                  : 0.0 )
                                   + 0.04 * ( clamp( audioMode, 0.0, 1.0 ) - 0.5 ) );
                if ( sat < 0.04 )
                    hue = fract( hueP * 0.159 + 0.2 * valueNoise2( cp * 3.0 ) + ( pick < split * 0.5 ? 0.5 : 0.0 ) );
                vec3 dab = hsv2rgb( vec3( hue, 0.5 + 0.35 * swell, 0.12 + 0.95 * luma( ph ) ) );
                if ( pick > 0.93 )
                    dab = mix( dab, vec3( 1.0, 0.98, 0.9 ), 0.5 + 0.4 * hi ); // flecks of light
                // Dab shape: round, slightly elongated along the forms.
                vec2  gdir = normalize( texGrad( cp * zoom + 0.5, 4.0 ) + 1e-4 );
                vec2  d = ( g - c );
                float along = dot( d, gdir ), across = dot( d, vec2( -gdir.y, gdir.x ) );
                float r = length( vec2( along * 0.8, across * 1.2 ) );
                float rad = 0.48 + 0.12 * hash21( id + 9.0 );
                float a = smoothstep( rad, rad * 0.75, r ) * smoothstep( 0.0, 0.15, life )
                          * smoothstep( 1.0, 0.8, life );
                col = mix( col, dab, a * 0.9 );
            }
    }
    finish( col );
}
