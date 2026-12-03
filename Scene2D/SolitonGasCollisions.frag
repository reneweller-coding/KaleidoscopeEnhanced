#version 330 core
/*****************************************************************************\
 *                              SolitonGasCollisions.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOLITON GAS COLLISIONS: a gas of line solitons on shallow water (the Kadomtsev-Petviashvili picture) -- long,
 *  steep ridges that run in many directions, pass through each other unharmed, and where they cross, rise into a
 *  taller stem and are shifted a little: the web of crossing waves seen on flat beaches.
 *
 *  The water refracts the photo below it; the crests shine.  Every soliton lives a while, fades and is reborn
 *  running another way.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the solitons' height (and so their speed: higher ones run faster)
 *    audioPhase      -> the palette turns (integrated)
 *    audioKick       -> the crossings flash (light)
 *
 *  Knobs: countP (how many solitons), widthP (their width), depthP (how strongly the water refracts), hueP.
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

uniform float countP; ///< Count knob: how many solitons, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The water's height: a sum of sech^2 ridges, each with its own direction, height and speed, the crossings raised
 * (a cheap stand-in for the KP interaction: the product of two ridges adds to their sum).
 *
 * @param x  The point. (in)
 *
 * @return
 *   The height.
 **/
float water( vec2 x )
{
    int   n = 4 + int( 6.0 * clamp( countP, 0.0, 1.0 ) );
    float w = 0.02 + 0.03 * clamp( widthP, 0.0, 1.0 );
    float sum = 0.0, prod = 0.0, prev = 0.0;
    for ( int i = 0; i < 10; ++i )
    {
        if ( i >= n )
            break;
        float fi = float( i );
        // every soliton lives for a while, then fades and is reborn in a new direction
        float life = 24.0 + 10.0 * hash11( fi * 1.7 );
        float t = sceneTime + life * hash11( fi * 3.1 );
        float gen = floor( t / life ), age = fract( t / life );
        float a = 6.2831853 * hash11( fi * 5.3 + gen * 1.1 );
        vec2  dir = vec2( cos( a ), sin( a ) );
        float A = ( 0.5 + 0.5 * hash11( fi * 7.7 + gen ) ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
        float speed = 0.04 + 0.08 * A;
        float off = ( hash11( fi * 9.1 + gen ) - 0.5 ) * 2.0;
        float s = ( dot( x, dir ) - off - speed * age * life + 1.0 ) / w;
        float r = A / pow( cosh( clamp( s, -20.0, 20.0 ) ), 2.0 ) * sin( 3.14159265 * age );
        sum += r;
        prod += r * prev;
        prev = max( prev, r );
    }
    return sum + 1.5 * prod;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float h = water( p );
    float e = 0.003;
    vec2  g = vec2( water( p + vec2( e, 0.0 ) ) - h, water( p + vec2( 0.0, e ) ) - h ) / e;
    vec2  uv = p * 0.75 + 0.5 + g * ( 0.002 + 0.006 * clamp( depthP, 0.0, 1.0 ) );
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( 0.4 + 0.2 * h + 0.03 * audioPhase );
    vec3  n = normalize( vec3( -g * 0.02, 1.0 ) );
    float spec = pow( max( dot( reflect( -normalize( vec3( 0.3, 0.5, 1.0 ) ), n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ),
                      30.0 );
    // the crests glow, the crossings blaze
    vec3 col = photo * ( 0.7 + 0.3 * h ) + mix( tone, vec3( 1.0 ), 0.5 ) * smoothstep( 0.15, 0.9, h ) * 0.45
               + mix( tone, vec3( 1.0 ), 0.6 )
                     * ( spec * 0.5 + smoothstep( 1.2, 2.0, h ) * 0.4 * ( 0.5 + clamp( audioKick, 0.0, 1.0 ) ) );
    finish( col );
}
