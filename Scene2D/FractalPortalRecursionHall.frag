#version 330 core
/*****************************************************************************\
 *                              FractalPortalRecursionHall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FRACTAL PORTAL RECURSION HALL: Infinite recursive corridor of nested affine portal gates.
 *
 *  Each portal frame rotates and scales into the next transfinite portal chamber with glowing elliptical laser
 *  rings and chromatic feedback echoes.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous forward plunge through the recursive portals
 *    audioKick    -> flashes portal event horizons & triggers dimensional zoom leaps
 *    audioCentroid-> modulates portal frame rotation angle & laser ring sharpness
 *    audioSwell   -> expands portal ellipse aspect ratio breathing
 *    audioChromaHue-> rotates the transfinite portal gate spectrum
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

// Per-activation variety
uniform float speedP;       ///< Speed knob, 0..1.
uniform float portalScaleP; ///< Portal scale knob, 1.2..1.7.
uniform float rotAngleP;    ///< Rot angle knob, 0.5..1.2.
uniform float glowP;        ///< Glow / afterglow knob, 0..1.
uniform float hueP;         ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float p_scale = ( portalScaleP > 0.01 ) ? portalScaleP : 1.45;
    float rot_step = ( rotAngleP > 0.01 ) ? rotAngleP : 0.785398; // 45 degrees
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.210 * spd + audioAdvance * 0.210 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Logarithmic scale progression for infinite plunge
    // The levels turn against each other, so a sawtooth zoom (mod( t * 0.8, 1 )) was no loop: the picture jumped at
    // every wrap.  A raised cosine dives in and eases back out instead -- continuous in value and speed (the jump
    // screening of 02.12.2026).
    float zoom_prog = 0.5 - 0.5 * cos( 6.2831853 * fract( t * 0.4 ) );
    vec2  p = uv * exp( zoom_prog * log( p_scale ) );

    vec3  col_acc = vec3( 0.0 );
    float glow_acc = 0.0;
    float weight_acc = 0.0;

    // Iterated affine portal transformations across 8 nested levels
    for ( int k = 0; k < 8; ++k )
    {
        float kf = float( k );
        float layer_fade = smoothstep( 0.0, 0.4, kf ) * smoothstep( 7.5, 5.0, kf );

        // Elliptical portal frame distance
        vec2  p_ellip = p * vec2( 1.0, 1.3 + 0.2 * sin( audioSwell ) );
        float d_frame = abs( length( p_ellip ) - 1.1 );
        float frame_glow = exp( -d_frame * ( 22.0 + 12.0 * audioCentroid ) ) * layer_fade * glw;

        // Sample texture inside this portal frame
        vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p * 0.35 + 0.5 ) ) * 2.0 - 1.0 );
        vec3 tex_col = img( sample_uv );
        vec3 pal_col = imgPalette( kf * 0.15 + t * 0.05 );

        vec3 portal_col = mix( tex_col, pal_col, 0.5 );
        vec3 frame_tint = vec3( 1.3, 1.1, 1.8 ) * frame_glow * ( 1.0 + 2.5 * audioKick );

        col_acc += ( portal_col * 0.4 + frame_tint ) * layer_fade;
        weight_acc += layer_fade;
        glow_acc += frame_glow;

        // Step through portal into the next inner dimension: rotate and scale
        float cur_rot = rot_step + 0.15 * sin( t * 0.4 + kf ); // (+ 0.1 x the flux turned every level per frame)
        float cs = cos( cur_rot ), sn = sin( cur_rot );
        p = mat2( cs, -sn, sn, cs ) * p * p_scale;
    }

    vec3 final_col = col_acc / max( 0.001, weight_acc );

    // Center portal horizon singularity burst
    float center_bloom = exp( -length( uv ) * 6.0 ) * ( 1.0 + 2.5 * audioKick );
    final_col += imgPalette( 0.85 ) * center_bloom;

    final_col = pow( max( final_col, 0.0 ), vec3( 0.88 ) );
    fragColor = vec4( clamp( final_col, 0.0, 1.0 ), 1.0 );
}
