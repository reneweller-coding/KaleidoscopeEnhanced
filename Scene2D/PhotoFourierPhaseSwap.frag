#version 330 core
/*****************************************************************************\
 *                              PhotoFourierPhaseSwap.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PHOTO FOURIER PHASE SWAP: the famous swap of amplitude and phase -- two photos, the current one and the one
 *  shown before it, each taken apart band by band into local amplitude and local phase (the monogenic signal: the
 *  band and its Riesz transform), and put together with the strength of the one and the phase of the other.
 *
 *  The phase carries the forms: as the blend moves over, the first photo's colours and contrasts take on the second
 *  photo's shapes, and back.  When the photos change, both glide over to their new pictures.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the blend goes over and back once a phrase (continuous)
 *    audioAdvance    -> both photos drift (integrated)
 *
 *  Knobs: bandsP (how many bands are swapped), cutP (how the second photo is framed: turned and shifted a little),
 *  photoP (how much of the first photo's colour stays), hueP.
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

uniform float     bandsP;     ///< Bands knob: how many bands are swapped, 0..1.
uniform float     cutP;       ///< Cut knob: how the second photo is framed: turned and shifted a little, 0..1.
uniform float     photoP;     ///< Photo knob: how much of the photo shows, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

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


// ---- the second photo ----
/**  The second photo at a mip level: the photo shown before the current one, gliding over to the next when the photos
 * change (the app's two slots, mixed by photoBMix).
 *
 * @param uv   The point (mirrored at the edges, as imgLod()). (in)
 * @param lod  The mip level: 0 full detail, ~4 a soft field. (in)
 *
 * @return
 *   The colour.
 **/
vec3 imgB( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    float m = smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) );
    return mix( textureLod( texPhotoB0, uv, lod ), textureLod( texPhotoB1, uv, lod ), m ).rgb;
}

/**  The luma of the first or the second photo at a mip level.
 *
 * @param uv      The point. (in)
 * @param k       The level. (in)
 * @param second  True for the second photo (the one shown before). (in)
 *
 * @return
 *   The luma.
 **/
float lumaAt( vec2 uv, float k, bool second )
{
    return luma( second ? imgB( uv, k ) : imgLod( uv, k ) );
}

/**  One band of a photo's luma at a point: the level over the next broader one.
 *
 * @param uv      The point. (in)
 * @param k       The level. (in)
 * @param second  True for the second photo. (in)
 *
 * @return
 *   The band's value.
 **/
float bandAt( vec2 uv, float k, bool second )
{
    return lumaAt( uv, k, second ) - lumaAt( uv, k + 1.0, second );
}

/**  The monogenic signal of one band: the band, its Riesz pair (approximated by the band's slope at its own scale),
 * as amplitude and phase.
 *
 * @param uv      The point. (in)
 * @param k       The level. (in)
 * @param second  True for the second photo. (in)
 *
 * @return
 *   The amplitude (x) and the phase (y).
 **/
vec2 monogenic( vec2 uv, float k, bool second )
{
    float e = exp2( k ) / 1024.0;
    float b = bandAt( uv, k, second );
    vec2  rz = vec2( bandAt( uv + vec2( e, 0.0 ), k, second ) - bandAt( uv - vec2( e, 0.0 ), k, second ),
                     bandAt( uv + vec2( 0.0, e ), k, second ) - bandAt( uv - vec2( 0.0, e ), k, second ) )
               * 0.5 * 1.5707963;
    float rl = length( rz );
    return vec2( sqrt( b * b + rl * rl ), atan( rl, b ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float prog = audioPhrasePos;
    float m = 0.5 - 0.5 * cos( 6.2831853 * prog ); // over and back once a phrase
    vec2  drift = 0.05 * vec2( sin( 0.019 * sceneTime + 0.01 * audioAdvance ), cos( 0.016 * sceneTime ) );
    vec2  uv_a = 0.5 + p * 0.5 + drift;
    float cut = clamp( cutP, 0.0, 1.0 );
    vec2  uv_b = 0.5 + rot2( 0.6 * ( cut - 0.5 ) ) * ( p * 0.5 - drift ) + 0.08 * vec2( cut, -cut ); // the second photo
    int   nb = int( 3.0 + 2.99 * clamp( bandsP, 0.0, 1.0 ) );
    float lum = luma( imgLod( uv_a, 6.5 ) ) * ( 1.0 - m ) + luma( imgB( uv_b, 6.5 ) ) * m;
    for ( int k = 0; k < 6; ++k )
    {
        float fk = float( k ) + 0.5;
        float a = bandAt( uv_a, fk, false );
        if ( k < nb )
        {
            vec2  m_a = monogenic( uv_a, fk, false ), m_b = monogenic( uv_b, fk, true );
            float swapped = m_a.x * cos( m_b.y ); // the first's strength with the second's phase
            a = mix( a, swapped, m );
        }
        lum += a;
    }
    vec3 c_a = imgLod( uv_a, 3.0 ), c_b = imgB( uv_b, 3.0 );
    vec3 chroma = mix( c_a, mix( c_a, c_b, m ), 0.6 - 0.5 * clamp( photoP, 0.0, 1.0 ) );
    vec3 col = chroma * ( max( lum, 0.0 ) / max( luma( chroma ), 0.03 ) );
    finish( col );
}
