#version 330 core
/*****************************************************************************\
 *                              ParallelCoordinateBundles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PARALLEL COORDINATE BUNDLES: parallel coordinates: every pixel is drawn as a line through vertical axes (red,
 *  green, blue, brightness, saturation); the photo becomes a bundle of curves that winds through the arrangement of
 *  the axes.
 *
 *  Forty-eight places of the photo wander slowly through it, so the bundle changes its shape but keeps its density
 *  where the photo has its main colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the axes sway against each other (integrated)
 *    audioSwell       -> the thickness of the lines
 *
 *  Knobs: sizeP (the spacing of the axes), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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
    float asp = resolution.x / resolution.y;
    vec3  col = imgLod( p * 0.85 + 0.5, 2.5 ) * 0.18;
    float sp = ( 0.3 + 0.2 * clamp( sizeP, 0.0, 1.0 ) ) * asp / 2.2;
    float lw = 0.004 + 0.004 * clamp( audioSwell, 0.0, 1.0 );
    float axx[5];
    for ( int a = 0; a < 5; ++a )
        axx[a] = ( float( a ) - 2.0 ) * sp * 1.55 + 0.02 * sin( 0.2 * audioHarmAdvance + 1.3 * float( a ) );
    for ( int a = 0; a < 5; ++a )
    {
        float d = abs( p.x - axx[a] );
        col += vec3( 0.5 ) * ( 1.0 - smoothstep( 0.0, 0.003, d ) ) * 0.35 * smoothstep( 0.5, 0.4, abs( p.y ) );
    }
    for ( int k = 0; k < 48; ++k )
    {
        float fk = float( k );
        vec2  h = hash22( vec2( fk, 7.3 ) );
        vec2  pp = 0.5 + 0.4 * sin( h * 6.2831853 + 0.06 * sceneTime * ( 0.5 + h.yx ) );
        vec3  c = mix( richOf( pp, 6.0 ), imgPalette( h.x ), 0.35 ); // broad: the lines' places are its colours, and
                                                                     // fine ones shook them
        float mx = max( c.r, max( c.g, c.b ) );
        float mn = min( c.r, min( c.g, c.b ) );
        float at[5];
        at[0] = c.r;
        at[1] = c.g;
        at[2] = c.b;
        at[3] = luma( c );
        at[4] = ( mx - mn ) / max( mx, 1e-3 );
        vec2  q0 = vec2( axx[0], ( at[0] - 0.5 ) * 0.8 );
        float dm = 1e3;
        for ( int a = 1; a < 5; ++a )
        {
            vec2 q1 = vec2( axx[a], ( at[a] - 0.5 ) * 0.8 );
            dm = min( dm, sdSeg( p, q0, q1 ) );
            q0 = q1;
        }
        float al = 1.0 - smoothstep( lw * 0.5, lw * 1.5, dm );
        col += c * al * 0.55 * 1.4;
    }
    finish( col );
}
