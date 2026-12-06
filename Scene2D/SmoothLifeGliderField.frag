#version 330 core
/*****************************************************************************\
 *                              SmoothLifeGliderField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SMOOTH LIFE GLIDER FIELD: SmoothLife: the game of life in continuous form, with gliders that wander softly over
 *  the field; the photo colours the gliders and shows in the cells between them.
 *
 *  Every cell gathers the field in an inner disc and in a ring around it, and the thresholds of birth and death are
 *  soft curves; the field moves a little at every step.  The field is a torus.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the thresholds of birth and death (more swell, more life)
 *    audioRolloff -> the softness of the thresholds
 *
 *  Knobs: scaleP (cell size), hueP.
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
uniform float audioRolloff;   ///< Spectral rolloff: how far the energy reaches into the highs, 0..1.

uniform float scaleP; ///< Scale knob.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 256 144 20 32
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


/**  A cell wrapped into the field (the field is a torus).
 *
 * @param ip  The cell, anywhere. (in)
 *
 * @return
 *   The same cell inside 0..stateRes-1.
 *
 * The wrap uses floor, not %: GLSL leaves % undefined for a negative operand, and NVIDIA's -1 % 200 read a cell in
 * the middle of the field (a rotor-router grew four discs from one source).
 **/
ivec2 stWrap( ivec2 ip )
{
    vec2 s = stateRes;
    return ivec2( vec2( ip ) - s * floor( ( vec2( ip ) + 0.5 ) / s ) );
}
/**  The field at a cell, wrapped around.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cell's state from the last step.
 **/
vec4 stAt( ivec2 ip )
{
    return texelFetch( texState, stWrap( ip ), 0 );
}
/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The field filtered at a coordinate in cells (linear, wrapped).
 *
 * @param c  The coordinate in cells (cell centres at .5). (in)
 *
 * @return
 *   The interpolated state.
 *
 * Outside the state pass it lies between the step before and the newest by the share of the next step already due
 * (stateFrac): the field takes its steps at its own rate, and shown as the newest alone it moved on unevenly -- one
 * step in one frame, two in the next (WaveSpeedPhotoTank, the shimmer measure 0.85 on the catalogue bench, 04.12.2026).
 **/
vec4 stLin( vec2 c )
{
    vec4 now = texture( texState, c / stateRes );
    return statePass == 1 ? now : mix( texture( texStatePrev, c / stateRes ), now, clamp( stateFrac, 0.0, 1.0 ) );
}
/**  Where the screen shows the field: a screen point (screenP()) mapped to field cells, the field's height filling
 * the screen's height divided by zoom; the field repeats beyond it.
 *
 * @param p     The screen point. (in)
 * @param zoom  How many field heights the screen shows. (in)
 *
 * @return
 *   The coordinate in cells.
 **/
vec2 stView( vec2 p, float zoom )
{
    return ( p * zoom + vec2( 0.5 * stateRes.x / stateRes.y, 0.5 ) ) * stateRes.y;
}
/**  The photo at a field cell (the photo fitted to the field's height, 0.8 of it).
 *
 * @param c    The colour. (in)
 * @param lod  The lod. (in)
 *
 * @return
 *   The photo's colour.
 **/
vec3 phAt( vec2 c, float lod )
{
    return imgLod( ( c - 0.5 * stateRes ) / stateRes.y * 0.8 + 0.5, lod );
}
/**  A logistic step at a with the width al.
 *
 * @param x   The argument. (in)
 * @param a   The first argument. (in)
 * @param al  The width of the step. (in)
 *
 * @return
 *   The step value.
 **/
float sg1( float x, float a, float al )
{
    return 1.0 / ( 1.0 + exp( -( x - a ) * 4.0 / al ) );
}
/**  A window between two logistic steps (birth and death thresholds).
 *
 * @param x   The argument. (in)
 * @param a   The first argument. (in)
 * @param b   The second argument. (in)
 * @param al  The width of the steps. (in)
 *
 * @return
 *   The window value.
 **/
float sg2( float x, float a, float b, float al )
{
    return sg1( x, a, al ) * ( 1.0 - sg1( x, b, al ) );
}
/**  A blend of two thresholds by a logistic step of the inner mean.
 *
 * @param x    The argument. (in)
 * @param y    The y. (in)
 * @param m    The parameter m. (in)
 * @param alm  The width of the step. (in)
 *
 * @return
 *   The blended threshold.
 **/
float sgm( float x, float y, float m, float alm )
{
    float k = sg1( m, 0.5, alm );
    return x * ( 1.0 - k ) + y * k;
}
/**  The state pass: the next state of this cell from the last one (the rule of the scene).
 *
 * @return
 *   The cell's new state.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        float n = valueNoise2( vec2( ip ) / 9.0 );
        float n2 = valueNoise2( vec2( ip ) / 5.0 + 31.0 );
        return vec4( smoothstep( 0.55, 0.65, n ) * smoothstep( 0.35, 0.5, n2 ), 0.0, 0.0, 1.0 );
    }
    float ri = 3.0;
    float ra = 9.0;
    float s_i = 0.0, s_o = 0.0, n_i = 0.0, n_o = 0.0;
    for ( int dy = -9; dy <= 9; ++dy )
        for ( int dx = -9; dx <= 9; ++dx )
        {
            float d = length( vec2( float( dx ), float( dy ) ) );
            float wi = clamp( ri + 0.5 - d, 0.0, 1.0 );
            float wo = clamp( ra + 0.5 - d, 0.0, 1.0 ) - wi;
            if ( wi + wo <= 0.0 )
                continue;
            float f = stAt( ip + ivec2( dx, dy ) ).r;
            s_i += f * wi;
            n_i += wi;
            s_o += f * wo;
            n_o += wo;
        }
    float m = s_i / n_i;
    float n = s_o / n_o;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float an = 0.028 + 0.03 * clamp( audioRolloff, 0.0, 1.0 );
    float wob = 0.014 * sin( 0.17 * sceneTime ) + 0.008 * sin( 0.41 * sceneTime + 1.0 );
    float b1 = 0.278 - 0.01 * sw + wob;
    float b2 = 0.365 + 0.5 * wob;
    float d1 = 0.267 - 0.01 * sw + wob;
    float d2 = 0.445 + 0.5 * wob;
    float s = sg2( n, sgm( b1, d1, m, 0.147 ), sgm( b2, d2, m, 0.147 ), an );
    float f0 = stAt( ip ).r;
    float f1 = clamp( f0 + 0.18 * ( 2.0 * s - 1.0 ), 0.0, 1.0 );
    return vec4( f1, mix( stAt( ip ).g, f1, 0.1 ), 0.0, 1.0 );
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
    float zoom = 1.0 - 0.45 * clamp( scaleP, 0.0, 1.0 );
    vec2  cc = stView( p, zoom );
    vec4  s = stLin( cc );
    vec3  ph = phAt( cc, 0.8 );
    vec3  col = ph * ( 0.1 + 1.25 * s.r ) + imgPalette( 0.3 + 0.5 * s.g ) * ( s.r * ( 1.0 - s.r ) ) * 1.2;
    finish( col );
}
