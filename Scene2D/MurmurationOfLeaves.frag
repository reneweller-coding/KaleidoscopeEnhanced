#version 330 core
/*****************************************************************************\
 *                              MurmurationOfLeaves.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MURMURATION OF LEAVES: a storm of round leaves moving like a flock of starlings -- thousands of leaf discs swirl
 *  through the frame together, gathering into a great dark shape that stretches, folds, splits and pours into
 *  itself again, thinning to a few stragglers at its edges.
 *
 *  Every leaf tumbles as it flies (its disc foreshortening as it turns edge-on) and wears the photo's colour from
 *  where it flies.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flock's shape folds and pours (integrated: the music's drive)
 *    audioSwell      -> the flock gathers denser
 *    audioKick       -> the leaves catch the light (light)
 *
 *  Knobs: densityP (how many leaves), sizeP (the leaves' size), photoP (photo share), hueP.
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

uniform float densityP; ///< Density knob, 0..1.
uniform float sizeP;    ///< Size knob, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The flock's shape: a folding, drifting density (domain-warped noise), high inside the flock.
 *
 * @param x  The point. (in)
 * @param t  The shape's time. (in)
 *
 * @return
 *   The density, 0..1.
 **/
float flock( vec2 x, float t )
{
    vec2  w = vec2( fbm( x * 1.3 + vec2( 0.2 * t, -0.1 * t ) ),
                    fbm( x * 1.3 + vec2( 5.2, 1.3 ) - vec2( 0.13 * t, 0.17 * t ) ) );
    float n = fbm( x * 1.1 + 1.6 * w + vec2( 0.07 * t, 0.0 ) );
    return smoothstep( 0.42, 0.62, n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float t = 0.25 * sceneTime + 0.8 * audioAdvance;
    float sp = 0.034 - 0.012 * clamp( densityP, 0.0, 1.0 );
    float rl = sp * ( 0.4 + 0.12 * clamp( sizeP, 0.0, 1.0 ) );
    vec2  q = p - vec2( 0.05, 0.02 ) * t; // the leaves' frame drifts with the flock
    vec2  cell = floor( q / sp );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.35 + 0.5, 4.5 ) * 0.25 + tone * 0.05;
    float gather = 0.4 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 cc = cell + vec2( float( i ), float( j ) );
            vec2 h = hash22( cc );
            vec2 c = ( cc + 0.5 + 0.7 * ( h - 0.5 ) ) * sp;
            // each leaf flutters about its place
            float ph = 6.2831853 * h.x + t * ( 2.0 + 2.0 * h.y );
            c += sp * 0.35 * vec2( sin( ph ), cos( 1.3 * ph ) );
            vec2  world = c + vec2( 0.05, 0.02 ) * t;
            float dens = flock( world, t );
            float exist = smoothstep( h.y - 0.08, h.y + 0.08, dens * ( 0.8 + 0.5 * gather ) + 0.02 );
            if ( exist < 0.001 )
                continue;
            // the tumble: the disc foreshortened along its spin axis
            float spin = t * ( 1.5 + 2.0 * h.x ) + 6.2831853 * h.y;
            vec2  ax = vec2( cos( 6.2831853 * h.x ), sin( 6.2831853 * h.x ) );
            vec2  d = q - c;
            float along = dot( d, ax ), across = dot( d, vec2( -ax.y, ax.x ) );
            float squash = 0.25 + 0.75 * abs( cos( spin ) );
            float dl = length( vec2( along / squash, across ) );
            float leaf = smoothstep( rl, rl * 0.7, dl ) * exist;
            if ( leaf > 0.001 )
            {
                vec3  photo = imgLod( world * 0.55 + 0.5, 1.0 );
                float lit = 0.55 + 0.45 * cos( spin ) * cos( spin );
                vec3  cl = mix( tone * 1.2, photo * 1.4, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * lit
                           * ( 0.9 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, cl * ( 0.6 + 0.4 * smoothstep( rl, 0.0, dl ) ), leaf );
            }
        }
    finish( col * 1.35 );
}
