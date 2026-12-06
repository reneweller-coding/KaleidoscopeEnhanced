#version 330 core
/*****************************************************************************\
 *                              TextureLavaCracks.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE LAVA CRACKS: the photograph as a cooling lava crust -- its dark lines and hollows split open and glow
 *  white-yellow-orange with the molten rock beneath, while the plates between them are the photo itself, darkened
 *  and cooling, with a thin red rim where they meet the heat.
 *
 *  The heat flows slowly through the network of cracks like a pulse through veins, the crust drifts and the cracks
 *  widen and close in slow waves. An endless field, mirroring without seams; every photo gives its own crack
 *  network (the veins of marble, the joints of basalt, the mesh of crackle glaze ...).
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> how far the cracks open (slow)
 *    audioSpread     -> which lines open: wide spectrum opens the fine ones too
 *    audioRoughness  -> the crust's edges boil (fine stetig ripple)
 *    audioMode       -> the glow's temperature: deep red in minor, yellow-white in major
 *    audioAdvance    -> the heat pulse running through the veins (integrated)
 *    audioBass       -> the glow's brightness (light)
 *    audioHigh       -> sparks rising from the hottest cracks (light)
 *
 *  Knobs: scaleP (how close), crustP (how much crust vs. open lava),
 *  flowP (the pattern of the heat pulse), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.

uniform float scaleP; ///< Scale knob.
uniform float crustP; ///< Crust knob: how much crust vs. open lava, 0..1.
uniform float flowP;  ///< Flow knob: the pattern of the heat pulse, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float bass = clamp( audioBass, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );

    float sc = 0.6 + 0.9 * clamp( scaleP, 0.0, 1.0 );
    vec2  uv = p * sc + vec2( -0.008, 0.011 ) * sceneTime + 0.5;
    uv += 0.006 * rough
          * vec2( fbm3( uv * 40.0 + sceneTime * 0.3 ) - 0.5, fbm3( uv * 40.0 + 7.0 - sceneTime * 0.3 ) - 0.5 );

    // Where the photo is dark (relative to its surroundings) the crust splits.
    float fine = clamp( audioSpread, 0.0, 1.0 );
    float h_local = luma( imgLod( uv, 1.5 - 0.8 * fine ) );
    float h_wide = luma( imgLod( uv, 5.0 ) );
    float valley = h_wide - h_local; // > 0 in dark lines and hollows
    float open = mix( 0.05, 0.13, swell ) + 0.08 * clamp( crustP, 0.0, 1.0 );
    // The cracks breathe in slow waves across the field.
    float breath = 0.5 + 0.5 * sin( dot( uv, vec2( 2.3, 1.7 ) ) + fbm3( uv * 2.0 ) * 3.0 - 0.15 * sceneTime );
    open *= 0.7 + 0.6 * breath;
    float lava = smoothstep( open * 0.55, open, valley );
    float rim = smoothstep( open * 0.05, open * 0.5, valley ) - lava;

    // Heat pulse flowing through the network (integrated phase, never snapping).
    float fw = mix( 2.0, 7.0, clamp( flowP, 0.0, 1.0 ) );
    float pulse = 0.6 + 0.4 * sin( fw * fbm3( uv * 1.5 + 3.0 ) * 6.0 - 1.5 * audioAdvance - 0.25 * sceneTime );

    // Lava colour: blackbody-ish ramp, temperature from the mode and the pulse.
    float temp = clamp(
        ( 0.45 + 0.4 * clamp( audioMode, 0.0, 1.0 ) ) * pulse * ( 0.8 + 0.4 * bass ) * ( 0.6 + 0.5 * lava ), 0.0, 1.2 );
    vec3 hot = mix( vec3( 0.6, 0.05, 0.0 ), vec3( 1.0, 0.45, 0.05 ), smoothstep( 0.1, 0.5, temp ) );
    hot = mix( hot, vec3( 1.0, 0.92, 0.6 ), smoothstep( 0.5, 1.0, temp ) );
    hot = mix( hot, hot * imgPalette( 0.05 + hueP * 0.159 ) * 1.6, 0.12 );

    // The crust: the photo itself, cooled and dark, a faint heat glow from below.
    vec3 crust = img( mirrorUV( uv ) ) * 0.22 + imgLod( uv, 4.0 ) * 0.06;
    crust *= 0.6 + 0.4 * ( 1.0 - lava );
    vec3 col = crust + vec3( 0.25, 0.04, 0.0 ) * smoothstep( -0.02, 0.06, valley ) * 0.6;
    col += vec3( 0.9, 0.2, 0.02 ) * rim * 0.9 * pulse;
    col = mix( col, hot * 2.0, lava );
    // Sparks: round points rising above the hottest cracks.
    vec2  g = uv * 70.0 + vec2( 0.0, -sceneTime * 1.5 ), gi = floor( g ), gf = fract( g );
    vec2  gc = 0.25 + 0.5 * hash22( gi );
    float spark = smoothstep( 0.12, 0.0, length( gf - gc ) ) * step( 0.93, hash21( gi + 3.0 ) );
    col += vec3( 1.0, 0.7, 0.3 ) * spark * lava * ( 0.3 + 1.2 * hi );
    finish( col );
}
