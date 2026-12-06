#version 330 core
/*****************************************************************************\
 *                              ColorTransferTide.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COLOR TRANSFER TIDE: the colour mood of one picture carried onto another by Reinhard's colour transfer -- in the
 *  decorrelated l-alpha-beta space every channel is shifted and scaled to the other picture's mean and spread --
 *  not all at once but on a tide: a wandering, frayed front sweeps across the frame and back, the transferred mood
 *  behind it, the picture's own in front.
 *
 *  The two are the current photo and the one shown before it (gliding over to their new pictures when the photos
 *  change); both drift.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> the tide sweeps across and back once a phrase (continuous)
 *    audioAdvance    -> the pictures and the front's fraying drift (integrated)
 *
 *  Knobs: frontP (how frayed the front is), cutP (how the second photo is framed: turned and shifted a little),
 *  photoP
 *  (how far the mood is carried), hueP.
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

uniform float     frontP;     ///< Front knob: how frayed the front is, 0..1.
uniform float     cutP;       ///< Cut knob: how the second photo is framed: turned and shifted a little, 0..1.
uniform float     photoP;     ///< Photo knob: how much of the photo shows, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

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

/**  Converts linear RGB to Reinhard's l-alpha-beta space.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   l, alpha, beta.
 **/
vec3 toLab( vec3 c )
{
    vec3 lms = vec3( dot( c, vec3( 0.3811, 0.5783, 0.0402 ) ), dot( c, vec3( 0.1967, 0.7244, 0.0782 ) ),
                     dot( c, vec3( 0.0241, 0.1288, 0.8444 ) ) );
    lms = log( max( lms, 1e-3 ) );
    return vec3( ( lms.x + lms.y + lms.z ) * 0.5773503, ( lms.x + lms.y - 2.0 * lms.z ) * 0.4082483,
                 ( lms.x - lms.y ) * 0.7071068 );
}

/**  Converts Reinhard's l-alpha-beta back to linear RGB.
 *
 * @param l  l, alpha, beta. (in)
 *
 * @return
 *   The colour.
 **/
vec3 fromLab( vec3 l )
{
    vec3 a = vec3( l.x * 0.5773503, l.y * 0.4082483, l.z * 0.7071068 );
    vec3 lms = exp( vec3( a.x + a.y + a.z, a.x + a.y - a.z, a.x - 2.0 * a.y ) );
    return max( vec3( dot( lms, vec3( 4.4679, -3.5873, 0.1193 ) ), dot( lms, vec3( -1.2186, 2.3809, -0.1624 ) ),
                      dot( lms, vec3( 0.0497, -0.2439, 1.2045 ) ) ),
                0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float prog = audioPhrasePos;
    vec2  drift = 0.04 * vec2( sin( 0.016 * sceneTime + 0.01 * audioAdvance ), cos( 0.013 * sceneTime ) );
    float cut = clamp( cutP, 0.0, 1.0 );
    mat2  RB = rot2( 0.6 * ( cut - 0.5 ) );
    vec2  off_b = 0.08 * vec2( cut, cut );
    // the two pictures' means and spreads in l-alpha-beta, from sixteen samples each
    vec3 m_a = vec3( 0.0 ), s_a = vec3( 0.0 ), m_b = vec3( 0.0 ), s_b = vec3( 0.0 );
    for ( int i = 0; i < 16; ++i )
    {
        vec2 g = ( vec2( float( i % 4 ), float( i / 4 ) ) + 0.5 ) / 4.0 - 0.5;
        vec3 a = toLab( imgLod( 0.5 + g * 0.9 + drift, 4.0 ) + 0.01 );
        vec3 b = toLab( imgB( 0.5 + RB * ( g * 0.9 - drift ) + off_b, 4.0 ) + 0.01 ); // the second photo
        m_a += a;
        s_a += a * a;
        m_b += b;
        s_b += b * b;
    }
    m_a /= 16.0;
    m_b /= 16.0;
    s_a = sqrt( max( s_a / 16.0 - m_a * m_a, 1e-4 ) );
    s_b = sqrt( max( s_b / 16.0 - m_b * m_b, 1e-4 ) );
    vec3 c = imgLod( p * 0.5 + 0.5 + drift, 0.0 );
    vec3 lab = toLab( c + 0.01 );
    vec3 moved = fromLab( ( lab - m_a ) * ( s_b / s_a ) + m_b ) - 0.01;
    // the tide: a frayed front sweeping across and back
    float ang = 0.4 + 0.02 * sceneTime;
    float x = dot( p, vec2( cos( ang ), sin( ang ) ) );
    float fray = ( 0.1 + 0.4 * clamp( frontP, 0.0, 1.0 ) )
                 * ( fbm( p * 2.5 + vec2( 0.05 * sceneTime + 0.02 * audioAdvance, 0.0 ) ) - 0.5 );
    float front = 1.9 * sin( 6.2831853 * prog - 1.5707963 );
    float behind = smoothstep( front + 0.15, front - 0.15, x + fray );
    vec3  col = mix( c, moved, behind * ( 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 ) ) );
    finish( col * 1.05 );
}
