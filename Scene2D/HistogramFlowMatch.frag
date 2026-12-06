#version 330 core
/*****************************************************************************\
 *                              HistogramFlowMatch.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HISTOGRAM FLOW MATCH: the colours of one picture carried over into another's by optimal transport along each
 *  colour channel -- every value of the first picture moves to the value at the same rank in the second, so the
 *  first keeps its forms but takes on the second's whole palette.
 *
 *  The two are the current photo and the one shown before it (gliding over to their new pictures when the photos
 *  change).  On each change of harmony the colours flow one way or back, in patches that drift across the frame, so
 *  the palette pours over in waves rather than all at once.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each change of harmony sends the colours over or back (gliding)
 *    audioAdvance    -> the pictures and the patches drift (integrated)
 *
 *  Knobs: patchP (the patches' size), cutP (how the second photo is framed: turned and shifted a little), photoP
 *  (how
 *  far the flow goes), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float     patchP;     ///< Patch knob: the patches' size, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    vec2  drift = 0.05 * vec2( sin( 0.017 * sceneTime + 0.01 * audioAdvance ), cos( 0.014 * sceneTime ) );
    vec2  uv_a = 0.5 + p * 0.5 + drift;
    float cut = clamp( cutP, 0.0, 1.0 );
    vec2  off_b = 0.08 * vec2( cut, -cut );
    mat2  RB = rot2( 0.6 * ( cut - 0.5 ) );
    // sixteen samples of each picture: their values per channel, sorted, are the two distributions
    float a_s[16], b_r[16], b_g[16], b_b[16];
    vec3  a_c[16];
    for ( int i = 0; i < 16; ++i )
    {
        vec2 g = ( vec2( float( i % 4 ), float( i / 4 ) ) + 0.5 ) / 4.0 - 0.5;
        a_c[i] = imgLod( 0.5 + g * 0.9 + drift, 4.0 );
        vec3 b = imgB( 0.5 + RB * ( g * 0.9 - drift ) + off_b, 4.0 ); // the second photo
        b_r[i] = b.r;
        b_g[i] = b.g;
        b_b[i] = b.b;
    }
    for ( int a = 1; a < 16; ++a )
    {
        for ( int k = a; k > 0; --k )
        {
            if ( b_r[k - 1] > b_r[k] )
            {
                float t = b_r[k];
                b_r[k] = b_r[k - 1];
                b_r[k - 1] = t;
            }
            if ( b_g[k - 1] > b_g[k] )
            {
                float t = b_g[k];
                b_g[k] = b_g[k - 1];
                b_g[k - 1] = t;
            }
            if ( b_b[k - 1] > b_b[k] )
            {
                float t = b_b[k];
                b_b[k] = b_b[k - 1];
                b_b[k - 1] = t;
            }
        }
    }
    vec3 c = imgLod( uv_a, 0.0 );
    // each channel's rank in the first picture (soft), then the second picture's value at that rank
    vec3 q = vec3( 0.0 );
    for ( int i = 0; i < 16; ++i )
        q += smoothstep( -0.04, 0.04, c - a_c[i] );
    q = clamp( q / 16.0, 0.0, 1.0 ) * 15.0;
    ivec3 i0 = ivec3( floor( q ) ), i1 = min( i0 + 1, ivec3( 15 ) );
    vec3  f = fract( q );
    vec3  target = vec3( mix( b_r[i0.x], b_r[i1.x], f.x ), mix( b_g[i0.y], b_g[i1.y], f.y ),
                         mix( b_b[i0.z], b_b[i1.z], f.z ) );
    // how far the flow has gone: over on one change of harmony, back on the next, in drifting patches
    float h = max( audioHarmAdvance, 0.0 );
    float hs = floor( h ) + smoothstep( 0.2, 0.8, fract( h ) );
    float tri = 1.0 - abs( mod( hs, 2.0 ) - 1.0 );
    float sz = 1.5 + 3.0 * ( 1.0 - clamp( patchP, 0.0, 1.0 ) );
    float patch_n = fbm( p * sz + vec2( 0.05 * sceneTime, -0.03 * sceneTime ) + 0.02 * audioAdvance );
    float t = smoothstep( 0.0, 1.0, clamp( 0.2 + 0.6 * tri + 1.2 * ( patch_n - 0.5 ), 0.0, 1.0 ) )
              * ( 0.6 + 0.4 * clamp( photoP, 0.0, 1.0 ) );
    vec3  col = mix( c, target, t );
    finish( col * 1.05 );
}
