#version 330 core
/*****************************************************************************\
 *                              HerringboneWrinkles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HERRINGBONE WRINKLES: a thin stiff skin on a soft base, compressed: it buckles into wrinkles -- straight stripes
 *  under compression in one direction, herringbone zigzags when compressed in both, a meandering labyrinth when the
 *  compression is even.
 *
 *  The skin is the photo; its folds are lit from a low sun, so every ridge throws a highlight and every valley a
 *  shadow.  The fold field drifts and turns, the zigzag swings.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the compression (slow): loud passages fold the skin deeper and pull the stripes into
 *                       zigzags
 *    audioHarmAdvance -> each change of harmony moves the skin between stripes and labyrinth (gliding)
 *    audioPhase      -> the sun turns (integrated)
 *    audioKick       -> the ridges flash (light)
 *
 *  Knobs: waveP (the wrinkle wavelength), zigP (the zigzag's amplitude), labyrinthP (the labyrinth's share), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float waveP;      ///< Wave knob.
uniform float zigP;       ///< Zig knob: the zigzag's amplitude, 0..1.
uniform float labyrinthP; ///< Labyrinth knob: the labyrinth's share, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/**  The skin's height at a point: herringbone zigzags blended with a labyrinth.
 *
 * @param x  The point (screen units). (in)
 *
 * @return
 *   The height, about -1..1.
 **/
float skin( vec2 x )
{
    float ang = 0.5 * sin( 0.013 * sceneTime ); // a slow swing (no rotation on the audio)
    vec2  q = rot2( ang ) * x;
    float k = 6.2831853 / ( 0.025 + 0.03 * clamp( waveP, 0.0, 1.0 ) );
    float comp = clamp( audioSwell, 0.0, 1.0 );
    float L = 0.22, A = ( 0.01 + 0.04 * clamp( zigP, 0.0, 1.0 ) ) * ( 0.5 + comp );
    // the zigzag: a triangle wave with rounded corners, swinging slowly
    float tri = asin( 0.97 * sin( 6.2831853 * ( q.y / L + 0.02 * sceneTime ) ) ) / 1.3;
    float herring = cos( k * ( q.x + A * tri * 4.0 ) + 0.3 * sceneTime );
    float lab = cos( k * ( q.x + 0.15 * fbm( q * 3.0 + 0.02 * sceneTime ) - 0.1 * fbm3( q.yx * 5.0 ) ) );
    float tri2 = abs( fract( audioHarmAdvance / 6.0 ) * 2.0 - 1.0 );
    float w = clamp( 0.15 + 0.7 * clamp( labyrinthP, 0.0, 1.0 ) * tri2, 0.0, 1.0 );
    return mix( herring, lab, smoothstep( 0.3, 0.7, w ) ) * ( 0.5 + 0.7 * comp );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float e = 0.0015;
    float h = skin( p );
    vec2  g = vec2( skin( p + vec2( e, 0.0 ) ) - h, skin( p + vec2( 0.0, e ) ) - h ) / e;
    vec3  n = normalize( vec3( -g * 0.012, 1.0 ) );
    float sa = 0.3 * audioPhase + 0.02 * sceneTime;
    vec3  sun = normalize( vec3( cos( sa ), sin( sa ), 0.55 ) );
    float diff = max( dot( n, sun ), 0.0 );
    float spec = pow( max( dot( reflect( -sun, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 18.0 );
    vec2  uv = p * 0.72 + 0.5 + g * 0.0004;
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( 0.3 + 0.1 * h + 0.03 * audioPhase );
    vec3  col = photo * ( 0.3 + 1.0 * diff )
                + mix( tone, vec3( 1.0 ), 0.5 ) * spec * ( 0.3 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
