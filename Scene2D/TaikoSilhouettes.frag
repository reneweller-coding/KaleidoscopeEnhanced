#version 330 core
/*****************************************************************************\
 *                              TaikoSilhouettes.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TAIKO SILHOUETTES: a taiko ensemble on a dark stage, backlit.
 *
 *  A row of drummers stands before the drums -- the great odaiko in the middle on its stand, smaller shime and
 *  chu-daiko to either side -- their bodies black cut-outs against a deep red backdrop, raised arms holding the
 *  bachi.  Haze hangs in the stage light.  The picture is still: the drum strikes are pure light -- every kick
 *  lights the skins and throws a flash of warm light through the haze from behind the drums, the bass warms the
 *  backdrop, and the snare catches the rim lights.
 *
 *  Audio Reactivity:
 *    audioKick   -> the drum skins flash and light the haze (light only)
 *    audioBassSlow -> the backdrop's glow (light)
 *    audioSnare  -> rim lights on the drummers (light)
 *    audioSwell  -> the haze (slow)
 *    audioLevel  -> brightness
 *
 *  Per-activation variety: drummersP (how many), hueP (backdrop colour).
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBassSlow;  ///< The low band over about a second, 0..1.
uniform float audioSnare;     ///< Snare envelope, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float drummersP; ///< Drummers knob: how many, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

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
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  A drummer from behind the drum: legs apart, torso, head with a headband, both arms raised holding sticks.
 *
 * @param q     Point relative to the drummer. (in)
 * @param s     Size. (in)
 * @param pose  Pose variant. (in)
 *
 * @return
 *   The signed distance.
 *
 * Pose varies per drummer (fixed).
 **/
float drummer( vec2 q, float s, float pose )
{
    q /= s;
    float d = 1e9;
    // Hakama: wide pleated trousers, a trapezoid flaring to the floor.
    float hw = mix( 0.34, 0.2, clamp( q.y / 0.5, 0.0, 1.0 ) );
    d = min( d, max( abs( q.x ) - hw, abs( q.y - 0.25 ) - 0.25 ) );
    // Torso: broad shoulders tapering to the waist.
    float tw = mix( 0.17, 0.24, clamp( ( q.y - 0.5 ) / 0.4, 0.0, 1.0 ) );
    d = min( d, max( abs( q.x ) - tw, abs( q.y - 0.72 ) - 0.22 ) - 0.02 );
    // Hachimaki tails fluttering from the back of the head.
    d = min( d, sdSeg( q, vec2( 0.1, 1.08 ), vec2( 0.2, 1.02 + 0.04 * pose ) ) - 0.02 );
    d = min( d, length( q - vec2( 0.0, 1.06 ) ) - 0.11 );                // head
    d = min( d, sdSeg( q, vec2( 0.0, 0.9 ), vec2( 0.0, 1.0 ) ) - 0.06 ); // neck
    // Arms: one high, one out; sticks continuing from the hands.
    vec2 sh1 = vec2( -0.2, 0.9 ), sh2 = vec2( 0.2, 0.9 );
    vec2 h1 = sh1 + vec2( -0.25 - 0.1 * pose, 0.45 + 0.1 * pose );
    vec2 h2 = sh2 + vec2( 0.4, 0.15 - 0.3 * pose );
    d = min( d, sdSeg( q, sh1, h1 ) - 0.06 );
    d = min( d, sdSeg( q, sh2, h2 ) - 0.06 );
    d = min( d, sdSeg( q, h1, h1 + normalize( h1 - sh1 ) * 0.4 ) - 0.022 ); // bachi
    d = min( d, sdSeg( q, h2, h2 + normalize( h2 - sh2 ) * 0.4 ) - 0.022 );
    return d * s;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float bass = clamp( audioBassSlow, 0.0, 1.0 );
    float snare = clamp( audioSnare, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float T = sceneTime + sceneAdvance * 0.4;
    int   n_d = 3 + int( clamp( drummersP, 0.0, 1.0 ) * 2.99 );

    // Backdrop: deep red cloth with a warm glow behind the drums.
    vec3 back = mix( vec3( 0.55, 0.05, 0.04 ), imgPalette( 0.02 + hueP * 0.159 ) * 0.8, 0.2 );
    vec3 col = back * ( 0.25 + 0.35 * exp( -dot( p - vec2( 0.0, -0.1 ), p - vec2( 0.0, -0.1 ) ) * 2.0 ) )
               * ( 0.85 + 0.3 * bass );
    col *= 0.85 + 0.15 * sin( p.x * 60.0 + fbm( p * 4.0 ) * 3.0 ); // folds of the cloth
    // Kick: a burst of warm light from behind the drums through the haze.
    float burst = exp( -dot( p - vec2( 0.0, -0.25 ), p - vec2( 0.0, -0.25 ) ) * 3.0 );
    // (04.12.2026: the drums at 40 % of what this part shows without them -- the values of 03.12.2026 were 40 % of
    // the old ones, still six times the skins' own light; a jump on the catalogue bench with the event piece)
    col += vec3( 1.0, 0.6, 0.3 ) * burst * kick * 0.1;

    float stage = -0.3;
    // Drummers standing behind the drums, spread across the stage.
    float figs = 1e9;
    for ( int k = 0; k < 5; ++k )
    {
        if ( k >= n_d )
            break;
        float fk = float( k );
        float x = ( fk - float( n_d - 1 ) * 0.5 ) * ( aspect * 0.8 / float( n_d ) );
        float s = ( k == n_d / 2 ) ? 0.4 : 0.33;
        figs = min( figs, drummer( p - vec2( x, stage ), s, hash11( fk * 3.7 ) ) );
    }
    float fig = smoothstep( 0.003, -0.003, figs );
    // Rim light on the silhouettes with the snare.
    float rim = smoothstep( 0.012, 0.0, abs( figs ) ) * step( figs, 0.0 );
    col = mix( col, vec3( 0.01, 0.005, 0.005 ), fig );
    col += vec3( 1.0, 0.7, 0.45 ) * rim * ( 0.3 + 0.12 * snare );

    // Drums in front: the big odaiko in the middle on its stand, smaller
    // drums to the sides.  Skins face us, lit on the kick.
    for ( int k = 0; k < 5; ++k )
    {
        if ( k >= n_d )
            break;
        float fk = float( k );
        float x = ( fk - float( n_d - 1 ) * 0.5 ) * ( aspect * 0.8 / float( n_d ) );
        bool  big = ( k == n_d / 2 );
        float r = big ? 0.15 : 0.085;
        vec2  dc = vec2( x, stage + ( big ? 0.16 : 0.1 ) );
        vec2  dq = ( p - dc ) / r;
        float body = length( dq * vec2( 1.0, 1.0 ) ) - 1.0;
        // Stand: two slanted legs.
        float legs = min( sdSeg( p, dc + vec2( -r * 0.6, -r * 0.6 ), vec2( x - r * 0.9, stage - 0.06 ) ),
                          sdSeg( p, dc + vec2( r * 0.6, -r * 0.6 ), vec2( x + r * 0.9, stage - 0.06 ) ) )
                     - 0.008;
        col = mix( col, vec3( 0.02, 0.01, 0.005 ), smoothstep( 0.003, 0.0, legs ) );
        if ( body < 0.05 )
        {
            float skin = smoothstep( 0.02, -0.02, body + 0.12 );
            // (04.12.2026: the drums at 40 % of what this part shows without them -- the values of 03.12.2026 were 40 %
            // of the old ones, still six times the skins' own light; a jump on the catalogue bench with the event
            // piece)
            vec3  sc = vec3( 0.85, 0.75, 0.55 ) * ( 0.35 + 0.14 * kick * ( big ? 1.0 : 0.7 ) )
                       * ( 0.7 + 0.3 * ( 1.0 - length( dq ) ) );
            vec3  rim_c = vec3( 0.25, 0.1, 0.05 ); // the wooden shell edge / tacks
            float tacks = step( 0.8, fract( atan( dq.y, dq.x ) / 6.2831853 * 32.0 ) )
                          * smoothstep( 0.02, 0.0, abs( body + 0.06 ) );
            vec3  dcol = mix( rim_c * 0.4, sc, skin ) + vec3( 0.8, 0.7, 0.4 ) * tacks * 0.3;
            col = mix( col, dcol, smoothstep( 0.02, -0.01, body ) );
        }
    }
    // Stage floor: dark, catching the glow.
    if ( p.y < stage - 0.06 )
    {
        float d = stage - 0.06 - p.y;
        col = vec3( 0.03, 0.015, 0.01 ) + vec3( 1.0, 0.5, 0.25 ) * ( 0.12 + 0.05 * kick ) * exp( -d * 8.0 );
    }
    // Haze in the light, drifting.
    float haze = fbm( p * 2.5 + vec2( T * 0.02, T * 0.01 ) );
    col += vec3( 1.0, 0.55, 0.3 ) * haze * ( 0.04 + 0.1 * swell + 0.04 * kick * burst );
    // Two top-light beams slanting down through the haze.
    for ( int b = 0; b < 2; ++b )
    {
        float sx = ( b == 0 ) ? -0.5 : 0.5;
        float bx = p.x - sx - ( p.y - 0.5 ) * ( b == 0 ? -0.35 : 0.35 );
        float beam = exp( -bx * bx * 30.0 ) * smoothstep( -0.5, 0.5, p.y );
        col += vec3( 1.0, 0.8, 0.6 ) * beam * ( 0.05 + 0.08 * swell ) * ( 0.6 + 0.8 * haze );
    }

    col *= 0.9 + 0.2 * audioLevel;
    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
