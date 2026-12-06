#version 330 core
/*****************************************************************************\
 *                              DissonanceRoughnessTerrain.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  DISSONANCE ROUGHNESS TERRAIN: the music's roughness as a landscape under the photo -- smooth, consonant sound
 *  lays out gentle rolling hills, rough, dissonant sound throws up jagged crags and ridges, the fine octaves of the
 *  land rising and sinking with the roughness (smoothed on the state pass).
 *
 *  The photo lies draped over the land, lit low from the side so every ridge shows; the eye glides over it.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioRoughness  -> the land's jaggedness (smoothed on the state pass)
 *    audioAdvance    -> the eye glides on (integrated: the music's drive)
 *
 *  Knobs: heightP (the land's height), sunP (how low the light stands), photoP (photo share), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.

uniform float heightP; ///< Height knob, 0..1.
uniform float sunP;    ///< Sun knob: how low the light stands, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


float gRough = 0.3; ///< the smoothed roughness

/**  The state pass: the roughness smoothed over about two seconds.
 *
 * @return
 *   The smoothed roughness, 0, 0, 1.
 **/
vec4 stateStep()
{
    float v = clamp( audioRoughness, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( v, 0.0, 0.0, 1.0 );
    return vec4( mix( texelFetch( texState, ivec2( 0, 0 ), 0 ).r, v, 0.01 ), 0.0, 0.0, 1.0 );
}

/**  The land's height: broad hills always, finer octaves growing with the roughness, ridged when it is rough.
 *
 * @param x  The ground point. (in)
 *
 * @return
 *   The height.
 **/
float land( vec2 x )
{
    float h = 0.0, a = 0.5, f = 0.6;
    for ( int o = 0; o < 6; ++o )
    {
        float n = valueNoise2( x * f + float( o ) * 7.3 );
        float ridged = 1.0 - abs( 2.0 * n - 1.0 );
        float w = o < 2 ? 1.0 : gRough * ( 1.2 - 0.1 * float( o ) );
        h += a * w * mix( n, ridged * ridged, gRough );
        a *= 0.5;
        f *= 2.03;
    }
    return h;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    gRough = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    float H = 0.6 + 0.6 * clamp( heightP, 0.0, 1.0 );
    float s = 0.3 * sceneTime + 1.0 * audioAdvance;
    vec3  ro = vec3( 0.2 * sin( 0.03 * sceneTime ), 1.25 * H + 0.4, s );
    vec3  fw = normalize( vec3( 0.15 * sin( 0.02 * sceneTime ), -0.42, 1.0 ) );
    vec3  rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), fw ) ), up = cross( fw, rt );
    vec3  rd = normalize( fw * 1.3 + rt * p.x + up * p.y );
    float t = 0.05;
    bool  hit = false;
    float h_prev = 0.0, t_prev = 0.0;
    for ( int i = 0; i < 90; ++i )
    {
        vec3  x = ro + rd * t;
        float hh = land( x.xz ) * H;
        if ( x.y < hh )
        {
            // refine between the last step above and this one below
            float a = t_prev, b = t;
            for ( int k = 0; k < 5; ++k )
            {
                float m = 0.5 * ( a + b );
                vec3  xm = ro + rd * m;
                if ( xm.y < land( xm.xz ) * H )
                    b = m;
                else
                    a = m;
            }
            t = 0.5 * ( a + b );
            hit = true;
            break;
        }
        t_prev = t;
        t += max( 0.02, 0.4 * ( x.y - hh ) ) * ( 1.0 + 0.02 * t );
        if ( t > 14.0 )
            break;
    }
    vec3 tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3 sky = imgLod( p * 0.3 + vec2( 0.5, 0.7 ), 4.5 ) * 0.35 + tone * 0.08;
    vec3 col = sky;
    if ( hit )
    {
        vec3  x = ro + rd * t;
        float e = 0.01;
        float h0 = land( x.xz ) * H;
        vec3  n = normalize( vec3( -( land( x.xz + vec2( e, 0.0 ) ) * H - h0 ) / e, 1.0,
                                   -( land( x.xz + vec2( 0.0, e ) ) * H - h0 ) / e ) );
        float sun_a = 0.35 + 0.45 * ( 1.0 - clamp( sunP, 0.0, 1.0 ) );
        vec3  sun_d = normalize( vec3( cos( 0.02 * sceneTime ), sun_a, sin( 0.02 * sceneTime ) * 0.5 + 0.3 ) );
        float diff = 0.15 + 1.0 * max( dot( n, sun_d ), 0.0 );
        vec3  photo = imgLod( mirrorUV( x.xz * 0.12 ), 0.5 );
        vec3  c = mix( tone * 1.2, photo * 1.35, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * diff;
        col = mix( sky, c, exp( -0.12 * max( t - 2.0, 0.0 ) ) );
    }
    finish( col );
}
