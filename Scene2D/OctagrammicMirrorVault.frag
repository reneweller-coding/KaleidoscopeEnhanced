#version 330 core
/*****************************************************************************\
 *                              OctagrammicMirrorVault.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  OCTAGRAMMIC MIRROR VAULT: 8-pointed star ({8/3}-octagram) kinetic origami mirror dome with opening/closing facet
 *  petals, central infinite light funnel, and high-velocity kaleidoscopic ray reflections.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous star facet folding & vault rotation
 *    audioKick    -> explodes star facet apertures & flashes central light funnel
 *    audioCentroid-> modulates star point sharpness & facet ribbing
 *    audioSubBass -> expands origami dome breathing aperture
 *    audioChromaHue-> rotates the luminous star polygon palette
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP; ///< Speed knob, 0..1.
uniform float foldP;  ///< Fold knob, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float glowP;  ///< Glow / afterglow knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853 + hueP;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  2D 8-Pointed star polygon SDF
 *
 * @param p  The point. (in)
 * @param r  Radius. (in)
 * @param m  Sharpness of the star's points. (in)
 *
 * @return
 *   The signed distance (a bound where the shape has no exact one).
 **/
float sdOctagram( vec2 p, float r, float m )
{
    // 8-Fold symmetry
    float a = atan( p.y, p.x );
    float l = length( p );
    float seg = 3.14159265 / 4.0;
    a = mod( a + seg * 0.5, seg ) - seg * 0.5;
    a = abs( a );
    vec2 q = vec2( cos( a ), sin( a ) ) * l;

    // Star point facet lines
    vec2 n = normalize( vec2( m, 1.0 ) );
    return dot( q - vec2( r, 0.0 ), n );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float fld = ( foldP > 0.01 ) ? foldP : 1.0;
    float dpth = ( depthP > 0.01 ) ? depthP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.192 * spd + audioAdvance * 0.192 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Dome rotation & breathing
    float rot_a = t * 0.2 + audioPhase * 0.1;
    float cs = cos( rot_a ), sn = sin( rot_a );
    vec2  p = mat2( cs, -sn, sn, cs ) * uv;

    vec3  col_acc = vec3( 0.0 );
    float total_weight = 0.0;

    // Accumulate across 5 nested star polygon vault shells
    for ( int k = 0; k < 5; ++k )
    {
        float kf = float( k );
        // Sub-bass breathes the whole shell stack open: star_scale is the
        // octagram's circumradius, i.e. the dome's aperture.
        float star_scale = ( 0.5 + kf * 0.45 ) * dpth * ( 1.0 + 0.15 * sin( audioSwell * 2.5 + kf ) )
                           * ( 1.0 + 0.32 * audioSubBass );
        // (03.12.2026: the frame follows the slow swell, V7d)

        // Facet fold sharpness
        float m_sharp = ( 0.7 + 0.3 * sin( t * 0.5 + kf ) + 0.2 * audioSwell ) * fld;
        float d_star = sdOctagram( p, star_scale, m_sharp );

        float edge_glow = exp( -abs( d_star ) * ( 25.0 + 12.0 * audioCentroid ) ) * glw;

        // Sample texture mapped on star facet coordinate
        vec2 sample_uv = fract( p * ( 0.4 + kf * 0.1 ) + 0.5 );
        vec3 tex_col = img( sample_uv );
        vec3 pal_col = imgPalette( kf * 0.2 + t * 0.05 );

        vec3 star_col = mix( tex_col, pal_col, 0.5 );
        star_col += vec3( 1.4, 1.1, 1.7 ) * edge_glow * ( 1.0 + 2.5 * audioKick );

        float w = 1.0 / ( 1.0 + kf * 0.4 );
        col_acc += star_col * w;
        total_weight += w;
    }

    vec3 final_col = col_acc / max( 0.001, total_weight );

    // Central infinite light funnel flare
    float r_center = length( uv );
    float funnel_bloom = exp( -r_center * 6.0 ) * ( 1.2 + 2.5 * audioKick );
    final_col += imgPalette( 0.8 ) * funnel_bloom;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( final_col, 0.0, 1.0 ), 1.0 );
}
