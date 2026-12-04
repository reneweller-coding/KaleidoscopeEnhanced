#version 330 core
/*****************************************************************************\
 *                              VectorscopeBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VECTORSCOPE BLOOM: a vectorscope: every hue of the photo is an angle and every saturation a radius, and the
 *  density of the photo's colours glows as a bloom of light that is drawn anew for every photo -- a photo of two
 *  colours makes two lobes, a grey one a point in the middle.
 *
 *  Each point of the bloom wears the colour it stands for (the colour of that chroma at middle brightness).  The
 *  chroma histogram is counted in a small field of the scene's own, a few times a second.  The bloom turns slowly
 *  with the phase of the music and its radius follows the swell.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the bloom turns (integrated)
 *    audioSwell      -> the radius of the bloom
 *
 *  Knobs: glowP (how far the glow reaches), hueP.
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

uniform float glowP; ///< Glow / afterglow knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 48 48 5 32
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
/**  The state pass: the density of the photo's colours in the chroma plane (blue difference across, red difference
 * up).
 *
 * @return
 *   x the density, smoothed against the last step, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    float cnt = 0.0;
    for ( int i = 0; i < 28; ++i )
    {
        for ( int j = 0; j < 28; ++j )
        {
            vec3  s = imgLod( vec2( ( float( i ) + 0.5 ) / 28.0, ( float( j ) + 0.5 ) / 28.0 ), 3.0 );
            float cb = -0.1687 * s.r - 0.3313 * s.g + 0.5 * s.b;
            float cr = 0.5 * s.r - 0.4187 * s.g - 0.0813 * s.b;
            ivec2 b = ivec2( floor( ( vec2( cb, cr ) / 0.6 + 0.5 ) * 48.0 ) );
            cnt += ( b.x == c.x && b.y == c.y ) ? 1.0 : 0.0;
        }
    }
    float now = cnt / 784.0;
    float old = stateFrame < 0.5 ? now : texelFetch( texState, c, 0 ).x;
    return vec4( mix( old, now, 0.35 ), 0.0, 0.0, 1.0 );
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
    float sc = 0.7 * ( 0.85 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 1.0 + 0.08 * sin( 0.5 * sceneTime ) );
    vec2  q = rot2( 0.1 * audioPhase + 0.05 * sceneTime ) * p * 0.6 / sc / 0.9;
    float rd = 0.8 + 2.0 * clamp( glowP, 0.0, 1.0 );
    float d = 0.0;
    for ( int k = 0; k < 8; ++k )
    {
        float a = 0.785398 * float( k );
        d += stLin( ( q / 0.6 + 0.5 ) * 48.0 + rd * vec2( cos( a ), sin( a ) ) ).x * 0.1;
    }
    d += stLin( ( q / 0.6 + 0.5 ) * 48.0 ).x * 0.2;
    float inb = smoothstep( 0.55, 0.45, max( abs( q.x ), abs( q.y ) ) / 0.6 + 0.0 );
    float cb = q.x, cr = q.y;
    float y = 0.62;
    vec3  cc = vec3( y + 1.402 * cr, y - 0.344 * cb - 0.714 * cr, y + 1.772 * cb );
    vec3  col = imgLod( p * 0.8 + 0.5, 5.0 ) * 0.1;
    col += clamp( cc, 0.0, 1.0 ) * pow( clamp( d * 90.0, 0.0, 6.0 ), 0.5 ) * inb * 0.9;
    float r = length( q ) / 0.6;
    col += 0.06
           * ( smoothstep( 0.012, 0.0, abs( r - 0.33 ) ) + smoothstep( 0.012, 0.0, abs( r - 0.66 ) )
               + smoothstep( 0.012, 0.0, abs( r - 1.0 ) ) );
    finish( col );
}
