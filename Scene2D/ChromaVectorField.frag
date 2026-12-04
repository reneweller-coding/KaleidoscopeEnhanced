#version 330 core
/*****************************************************************************\
 *                              ChromaVectorField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHROMA VECTOR FIELD: the twelve pitch classes as twelve springs of a flow that carries the photo -- they sit
 *  round a circle in the order of fifths, each pouring out as strongly as its note sounds and swirling a little, so
 *  the photo streams away from the notes being played and gathers where the silent ones sit.
 *
 *  The circle repeats across the frame, mirrored, so the whole picture flows; the photo is carried in two phases
 *  that take over from each other unseen.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioChroma     -> each pitch class's spring (twelve, smoothed on the state pass)
 *    audioPhase      -> the circle turns (integrated)
 *    audioKick       -> the springs flash (light)
 *
 *  Knobs: strengthP (the springs' strength), swirlP (how much they swirl), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChroma[12]; ///< Pitch-class energies (12 values).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float strengthP; ///< Strength knob: the springs' strength, 0..1.
uniform float swirlP;    ///< Swirl knob, 0..1.
uniform float photoP;    ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;      ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 12 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  The state pass: each pitch class smoothed over about a second, so the flow does not flicker.
 *
 * @return
 *   The smoothed chroma value, 0, 0, 1.
 **/
vec4 stateStep()
{
    int   i = int( gl_FragCoord.x );
    float c = clamp( audioChroma[i], 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( c, 0.0, 0.0, 1.0 );
    return vec4( mix( texelFetch( texState, ivec2( i, 0 ), 0 ).r, c, 0.02 ), 0.0, 0.0, 1.0 );
}

/**  The flow of the twelve springs at a point (one cell of the mirrored repetition).
 *
 * @param x    The point. (in)
 * @param str  The springs' strength. (in)
 * @param sw   The swirl. (in)
 * @param rot  The circle's turn. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 chromaFlow( vec2 x, float str, float sw, float rot )
{
    vec2 q = abs( mod( x + 0.5, 2.0 ) - 1.0 ) - 0.5; // mirrored cells, a circle in each
    vec2 u = vec2( 0.0 );
    for ( int i = 0; i < 12; ++i )
    {
        float a = 6.2831853 * float( ( i * 7 ) % 12 ) / 12.0 + rot; // the circle of fifths
        vec2  c = 0.32 * vec2( cos( a ), sin( a ) );
        vec2  d = q - c;
        float r2 = dot( d, d ) + 0.004;
        float s = texelFetch( texState, ivec2( i, 0 ), 0 ).r - 0.35; // sounding notes pour out, silent ones draw in
        u += s * ( d + sw * vec2( -d.y, d.x ) ) / r2;
    }
    return u * str * 0.012;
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
    float str = 0.6 + 1.2 * clamp( strengthP, 0.0, 1.0 );
    float sw = 0.2 + 0.8 * clamp( swirlP, 0.0, 1.0 );
    float rot = 0.02 * audioPhase;
    vec2  x = p * 1.4;
    float T = 0.12 * sceneTime;
    vec3  col = vec3( 0.0 );
    for ( int ph = 0; ph < 2; ++ph )
    {
        float f = fract( T + 0.5 * float( ph ) );
        float w = 1.0 - abs( 2.0 * f - 1.0 );
        vec2  y = x;
        for ( int s = 0; s < 6; ++s )
            y -= chromaFlow( y, str, sw, rot ) * f * 2.0;
        col += w * imgLod( y / 1.4 * 0.9 + 0.5, 0.5 );
    }
    // the springs themselves, faintly
    vec2 q = abs( mod( x + 0.5, 2.0 ) - 1.0 ) - 0.5;
    vec3 tone = imgPalette( 0.03 * audioPhase );
    for ( int i = 0; i < 12; ++i )
    {
        float a = 6.2831853 * float( ( i * 7 ) % 12 ) / 12.0 + rot;
        float d = length( q - 0.32 * vec2( cos( a ), sin( a ) ) );
        col += imgPalette( float( i ) / 12.0 + 0.03 * audioPhase ) * exp( -d * d / 0.0006 )
               * clamp( audioChroma[i], 0.0, 1.0 ) * ( 0.4 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ) * 0.6;
    }
    col = mix( col * tone * 1.6, col, 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
    finish( col * 1.05 );
}
