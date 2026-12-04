#version 330 core
/*****************************************************************************\
 *                              CoralPolypField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CORAL POLYP FIELD: a carpet of coral polyps seen from above, every one a little crown of tentacles round a mouth
 *  -- breathing open and shut, the carpet opening wide when the music swells and pulling in when it falls quiet,
 *  waves of opening running across it so neighbours never move quite together.
 *
 *  The tentacles are translucent, lit at their tips; the photo colours each polyp.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell      -> the polyps open (smoothed on the state pass)
 *    audioAdvance    -> the waves of opening run across the carpet (integrated)
 *    audioKick       -> the tentacle tips glow (light)
 *
 *  Knobs: tentaclesP (tentacles per polyp), sizeP (the polyps' size), photoP (photo share), hueP.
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

uniform float tentaclesP; ///< Tentacles knob: tentacles per polyp, 0..1.
uniform float sizeP;      ///< Size knob, 0..1.
uniform float photoP;     ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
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


/**  The state pass: the swell smoothed over about a second.
 *
 * @return
 *   The smoothed swell, 0, 0, 1.
 **/
vec4 stateStep()
{
    float v = clamp( audioSwell, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( v, 0.0, 0.0, 1.0 );
    return vec4( mix( texelFetch( texState, ivec2( 0, 0 ), 0 ).r, v, 0.02 ), 0.0, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float sw = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    float S = 0.09 + 0.05 * clamp( sizeP, 0.0, 1.0 );
    float nt = floor( 8.0 + 6.0 * clamp( tentaclesP, 0.0, 1.0 ) );
    float tw = 0.3 * sceneTime + 1.0 * audioAdvance;
    vec2  a = vec2( 1.0, 1.7320508 ) * S;
    vec3  tone = imgPalette( 0.45 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.4 + 0.5, 4.0 ) * 0.18;
    float best = 0.0;
    for ( int k = 0; k < 2; ++k )
    {
        vec2 off = k == 0 ? vec2( 0.0 ) : 0.5 * a;
        vec2 qq = mod( p - off, a ) - 0.5 * a; // the two interleaved lattices of a hexagonal carpet
        {
            vec2  id = floor( ( p - off ) / a );
            float h = hash21( id + float( k ) * 17.0 );
            // the opening: the carpet's breath plus a wave running across it
            float wave = 0.5 + 0.5 * sin( tw * 1.3 - dot( id, vec2( 0.9, 0.6 ) ) * 0.8 + 6.2831853 * h * 0.3 );
            float open = clamp( 0.15 + 0.6 * sw + 0.35 * wave - 0.2, 0.05, 1.0 );
            float r = length( qq ) / S, ang = atan( qq.y, qq.x ) + 6.2831853 * h;
            float tl = 0.35 + 0.6 * open; // the tentacles' reach
            float sec = 6.2831853 / nt;
            float am = mod( ang, sec ) - 0.5 * sec;
            float across = abs( am ) * r;
            float width = 0.09 * ( 1.0 - smoothstep( 0.0, tl, r - 0.1 ) ) + 0.02;
            float tent = ( 1.0 - smoothstep( width * 0.6, width, across ) ) * ( 1.0 - smoothstep( tl, tl + 0.02, r ) )
                         * smoothstep( 0.05, 0.07, r );
            float mouth = 1.0 - smoothstep( 0.1, 0.13, r );
            float m = max( tent, mouth * 0.9 );
            if ( m > best )
            {
                best = m;
                vec3  photo = imgLod( ( p - qq ) * 0.5 + 0.5, 1.5 );
                vec3  cp = mix( imgPalette( h + 0.03 * audioPhase ) * 1.2, photo * 1.5,
                                0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
                float tip = smoothstep( tl * 0.6, tl, r ) * tent;
                vec3  c = cp * ( 0.5 + 0.5 * r / max( tl, 0.01 ) ) * ( mouth > 0.5 ? 0.5 : 1.0 );
                c += mix( cp, vec3( 1.0 ), 0.6 ) * tip * ( 0.2 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, c, m );
            }
        }
    }
    finish( col * 1.3 );
}
