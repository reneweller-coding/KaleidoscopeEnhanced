#version 330 core
/*****************************************************************************\
 *                              PoissonGradientRemix.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POISSON GRADIENT REMIX: blending in the gradient domain -- the edges and fine structure of one picture set into
 *  the broad surfaces and colours of another, as Poisson image editing does: one picture's Laplacian pyramid above
 *  a cut-off level, the other's below it.
 *
 *  The two are the current photo and the one shown before it (gliding over to their new pictures when the photos
 *  change).  With every section the cut-off moves, so sometimes only the finest grain of the one rides on the
 *  other, sometimes all its forms; both pictures drift, so the seams of the remix keep moving.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> each section moves the cut-off level (gliding over four seconds)
 *    audioAdvance    -> both pictures drift (integrated)
 *
 *  Knobs: cutP (the base cut-off), contrastP (how strongly the edges are set in), photoP (how the second photo is
 *  framed: turned and shifted a little), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge;  ///< Seconds since the current song section began.
uniform float audioSectionPrev; ///< Slot of the previous song section.

uniform float     cutP;       ///< Cut knob: the base cut-off, 0..1.
uniform float     contrastP;  ///< Contrast knob: how strongly the edges are set in, 0..1.
uniform float     photoP;     ///< Photo knob: how much of the photo shows, 0..1.
uniform float     hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
uniform sampler2D texPhotoB0; ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1; ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;  ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
    vec2  drift = 0.05 * vec2( sin( 0.018 * sceneTime + 0.01 * audioAdvance ), cos( 0.015 * sceneTime ) );
    vec2  uv_a = 0.5 + p * 0.5 + drift;
    float cut2 = clamp( photoP, 0.0, 1.0 );
    vec2  uv_b = 0.5 + rot2( 0.6 * ( cut2 - 0.5 ) ) * ( p * 0.5 - 0.7 * drift ) + 0.08 * vec2( -cut2, cut2 );
    // the cut-off level: below it the second picture, above it the first one's detail
    float k = max( audioSectionId, 0.0 );
    // The section before is audioSectionPrev: the ids are slots of the analyser's store, not a count, so "the id
    // minus one" was another look than the one on screen and the picture jumped at the change (03.12.2026).
    float lv_now = 1.5 + 3.0 * hash11( k * 1.37 + 0.2 ),
          lv_before = 1.5 + 3.0 * hash11( max( audioSectionPrev, 0.0 ) * 1.37 + 0.2 );
    float m = smoothstep( 0.0, 4.0, audioSectionAge );
    float cut_lv = mix( lv_before, lv_now, m ) + 1.5 * ( clamp( cutP, 0.0, 1.0 ) - 0.5 );
    float gain = 1.0 + 0.8 * clamp( contrastP, 0.0, 1.0 );
    vec3  col = imgB( uv_b, cut_lv ); // the second photo's broad surfaces
    vec3  prev = imgLod( uv_a, cut_lv );
    for ( int i = 0; i < 6; ++i )
    {
        float lv = cut_lv - float( i + 1 );
        if ( lv < -0.5 )
            break;
        vec3 l = imgLod( uv_a, max( lv, 0.0 ) );
        col += ( l - prev ) * gain; // the first picture's detail above the cut
        prev = l;
    }
    finish( max( col, 0.0 ) * 1.05 );
}
