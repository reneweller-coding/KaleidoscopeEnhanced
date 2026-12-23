#version 330 core
/*****************************************************************************\
 *                              TidalFlatChannels.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TIDAL FLAT CHANNELS: tidal creeks on a mud flat seen from the air -- a branching network of channels, wide where
 *  they drain to the sea and splitting into ever finer creeks inland, the whole net slowly shifting its course.
 *
 *  The tide comes in and goes out once a phrase: on the flood the water climbs out of the creeks and spreads over
 *  the flat in sheets, on the ebb it drains back into the branches.  The water mirrors the photo like a sky.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the tide: in and out once a phrase (continuous)
 *    audioAdvance    -> the creeks slowly shift their course (integrated)
 *    audioKick       -> the water glints (light)
 *
 *  Knobs: branchP (how finely the creeks branch), tideP (how high the flood rises), photoP (photo share), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float branchP; ///< Branching knob, 0..1.
uniform float tideP;   ///< Tide knob: how high the flood rises, 0..1.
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

/**  The flat's height: low along a branching network of creeks (ridged noise turned upside down, octave by octave
 * finer and shallower), a gentle slope toward the sea.
 *
 * @param x     The point. (in)
 * @param t     The creeks' slow shift. (in)
 * @param octs  How many octaves of branching. (in)
 *
 * @return
 *   The height.
 **/
float flatH( vec2 x, float t, float octs )
{
    float h = 0.0, a = 0.5, f = 1.2;
    vec2  q = x + 0.15 * vec2( fbm( x * 0.7 + vec2( 0.0, 0.03 * t ) ), fbm( x * 0.7 + vec2( 4.0, -0.02 * t ) ) );
    for ( int o = 0; o < 6; ++o )
    {
        if ( float( o ) >= octs )
            break;
        float n = valueNoise2( q * f + float( o ) * 3.7 + vec2( 0.01 * t, 0.0 ) );
        h += a * smoothstep( 0.0, 0.3, abs( 2.0 * n - 1.0 ) ); // narrow valleys where the noise crosses its middle
        a *= 0.55;
        f *= 2.1;
    }
    return h + 0.25 * ( x.y + 0.5 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float prog = audioPhrasePos;
    float t = 0.2 * sceneTime + 0.6 * audioAdvance;
    float octs = 3.0 + 3.0 * clamp( branchP, 0.0, 1.0 );
    float h = flatH( p, t, octs );
    float tide = 0.5 - 0.5 * cos( 6.2831853 * prog ); // in and out once a phrase
    float level = 0.46 + ( 0.18 + 0.2 * clamp( tideP, 0.0, 1.0 ) ) * tide;
    float e = 0.004;
    vec2  g = vec2( flatH( p + vec2( e, 0.0 ), t, octs ) - h, flatH( p + vec2( 0.0, e ), t, octs ) - h ) / e;
    vec3  n = normalize( vec3( -g * 0.25, 1.0 ) );
    float sun = 0.4 + 0.6 * max( dot( n, normalize( vec3( -0.4, 0.5, 0.7 ) ) ), 0.0 );
    vec3  tone = imgPalette( 0.2 + 0.03 * audioPhase );
    vec3  mud = mix( vec3( 0.32, 0.27, 0.2 ), tone * 0.6, 0.3 ) * sun * ( 0.8 + 0.3 * fbm( p * 12.0 ) );
    // the water: the photo mirrored like a sky, rippled; its depth darkens it
    float depth = level - h;
    float wet = smoothstep( -0.005, 0.01, depth );
    vec2  rip = 0.004 * vec2( sin( 40.0 * p.y + 1.3 * sceneTime ), cos( 37.0 * p.x - 1.1 * sceneTime ) );
    vec3  sky = imgLod( vec2( p.x, -p.y ) * 0.5 + 0.5 + rip, 1.0 );
    vec3  water = mix( sky * 1.2, sky * tone * 1.6, 0.3 * ( 1.0 - clamp( photoP, 0.0, 1.0 ) ) )
                  * ( 0.75 + 0.25 * exp( -depth * 6.0 ) );
    water += smoothstep( 0.92, 1.0, valueNoise2( p * 30.0 + vec2( sceneTime, 0.0 ) ) ) * 0.4
             * clamp( audioKick, 0.0, 1.0 );
    vec3 col = mix( mud, water, wet );
    col = mix( col, col * 0.7 + vec3( 0.05 ), smoothstep( 0.02, 0.0, abs( depth ) ) * 0.6 ); // the wet edge darkens the
                                                                                             // mud
    finish( col * 1.1 );
}
