#version 330 core
/*****************************************************************************\
 *                              VolumetricShaftsAbstract.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VOLUMETRIC SHAFTS ABSTRACT: shafts of light piercing a field of floating shapes, with no room and no floor -- a
 *  light behind the frame shines through the gaps between dark forms (cut from the photo's darker masses), and the
 *  haze makes every ray visible: fans of beams radiating from the light, broken by the shapes' shadows.
 *
 *  The light wanders, so the beams swing round.  The beams carry the photo's colours.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the light wanders (integrated)
 *    audioSwell      -> the haze's density (more beams in loud passages)
 *    audioKick       -> the beams flash (light)
 *
 *  Knobs: shapesP (how much of the field the shapes take), lengthP (how far the beams reach), photoP (photo share),
 *  hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float shapesP; ///< Shapes knob: how much of the field the shapes take, 0..1.
uniform float lengthP; ///< Length knob: how far the beams reach, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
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

/**  How much a point lets the light through: open between the floating shapes (the photo's darker masses, drifting).
 *
 * @param x  The screen point. (in)
 *
 * @return
 *   The transmission, 0..1.
 **/
float open( vec2 x )
{
    vec2  uv = x * 0.6 + 0.5 + 0.01 * sceneTime * vec2( 1.0, 0.3 );
    float l = luma( imgLod( uv, 3.0 ) ) + 0.25 * ( fbm3( x * 3.0 + 0.05 * sceneTime ) - 0.5 );
    float th = 0.35 + 0.25 * clamp( shapesP, 0.0, 1.0 );
    return smoothstep( th - 0.02, th + 0.02, l );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.03 * audioPhase + 0.02 * sceneTime;
    vec2  light = vec2( 0.5 * sin( t ), 0.25 * cos( 0.7 * t ) + 0.1 );
    // march from the pixel toward the light, gathering the open stretches (the light reaching the haze here)
    vec2  dir = light - p;
    float len = ( 0.3 + 0.7 * clamp( lengthP, 0.0, 1.0 ) );
    float acc = 0.0, w = 0.0;
    for ( int i = 0; i < 32; ++i )
    {
        float s = ( float( i ) + 0.5 ) / 32.0;
        vec2  x = p + dir * s * len;
        float o = open( x );
        float decay = exp( -s * 1.2 );
        acc += o * decay;
        w += decay;
    }
    float shaft = acc / w;
    float haze = 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    float here = open( p );
    vec2  uv = p * 0.7 + 0.5;
    vec3  photo = imgLod( uv, 0.6 );
    vec3  tone = imgPalette( 0.1 + 0.03 * audioPhase );
    vec3  beam = mix( tone * 1.3, photo * 1.5, 0.35 + 0.5 * clamp( photoP, 0.0, 1.0 ) );
    float glow = exp( -length( p - light ) * 3.0 );
    // the haze: dark where the shapes hide the light, beams where the gaps line up with it
    vec3 col = photo * ( 0.06 + 0.25 * here )
               + beam * pow( shaft, 3.0 ) * haze * 1.6 * ( 0.8 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    col += mix( tone, vec3( 1.0 ), 0.7 ) * glow * 0.5;
    finish( col );
}
