#version 330 core
/*****************************************************************************\
 *                              MatryoshkaPhotoDoll.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MATRYOSHKA PHOTO DOLL: a Droste zoom whose recursion point comes from the photo itself.
 *
 *  The brightest region of the picture (found by comparing a coarse grid of mip samples) becomes the doll inside
 *  the doll: a smaller copy of the whole photo is placed there, and a smaller one inside that, so every photo gets
 *  its own zoom path instead of a fixed centre.  The zoom is log-periodic in the copy ratio -- when one level has
 *  grown to the size of the last, the picture is identical -- so the fall is endless and seamless.  The recursion
 *  point itself is slewed by sampling the same coarse grid for both photos of the crossfade.  Music is light.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> the zoom (music-paced, periodic)
 *    audioKick    -> the copy frames brighten (light)
 *    audioSwell   -> copy tint (slow)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: ratioP (copy ratio), zoomP (rate), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float ratioP; ///< Ratio knob: copy ratio, 0..1.
uniform float zoomP;  ///< Zoom knob, 0..1.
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
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  The brightest cell of a coarse grid, for the current crossfade of photos, as a soft-argmax so the point glides
 * when the photos change.
 *
 * @return
 *   The bright spot's coordinate in the photo.
 **/
vec2 brightSpot()
{
    vec2  acc = vec2( 0.0 );
    float wsum = 0.0;
    for ( int j = 0; j < 4; ++j )
        for ( int i = 0; i < 4; ++i )
        {
            vec2  c = ( vec2( float( i ), float( j ) ) + 0.5 ) / 4.0;
            vec3  s = interpolation * textureLod( tex0, c, 4.0 ).rgb
                      + ( 1.0 - interpolation ) * textureLod( tex1, c, 4.0 ).rgb;
            float l = dot( s, vec3( 0.299, 0.587, 0.114 ) );
            float w = exp( l * 9.0 );
            acc += c * w;
            wsum += w;
        }
    vec2 spot = acc / max( wsum, 1e-4 );
    return clamp( spot, 0.2, 0.8 ); // keep the doll inside the picture
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float ratio = 0.28 + 0.2 * clamp( ratioP, 0.0, 1.0 ); // each copy is this fraction of its parent
    float L = -log( ratio );                              // zoom period in log-scale
    float zoom = sceneAdvance * 0.2 * ( zoomP > 0.05 ? zoomP : 1.0 ) + sceneTime * 0.04;
    float zf = mod( zoom, L );
    float zp = zf / L; // the zoom's progress through its period, 0..1
    vec2  spot = brightSpot();

    // Scale the picture about the spot by exp(zf): as zf runs from 0 to L
    // the picture grows by 1/ratio, and the copy in the window is then the
    // whole picture -- identical to zf = 0.  The copy sits where the scaling
    // about the spot puts the picture, spot + ( picture - spot ) * ratio: the
    // spot is the scaling's fixed point.  (Until 04.12.2026 the copy was
    // centred on the spot, and the end of every period shifted the photo by
    // 0.5 - spot in one frame -- 18.6 on the bench with the event piece.)
    vec2 q = ( uv - spot ) * exp( -zf ) + spot; // picture-space point at the current zoom
    // Which nesting level holds this pixel: walk inward while the point lies
    // inside the copy's window.
    vec3  col = vec3( 0.0 );
    float frame = 0.0;
    float depth = 0.0;
    for ( int k = 0; k < 6; ++k )
    {
        vec2 c = spot + ( q - spot ) / ratio; // the point in the copy's own picture
        if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 )
            break;
        q = c;
        depth += 1.0;
        // the copy's frame, as strong as the level is deep counted on with the zoom (depth - zp): the first copy's
        // frame becomes the picture's edge at the end of a period, and is gone there
        float e = 2.0 * min( min( c.x, 1.0 - c.x ), min( c.y, 1.0 - c.y ) );
        frame += exp( -e * 40.0 ) * clamp( depth - zp, 0.0, 1.0 );
    }
    // the depth counted on with the zoom: a level at the end of a period is the level above it at the start of the
    // next (the tint followed the whole levels and changed in one frame at every period's end until 04.12.2026)
    float depth_c = clamp( depth - zp, 0.0, 6.0 );
    // Also the outer copies: the picture we zoom into is itself inside a
    // larger picture (levels behind).  Those simply are the picture at q.
    col = img( clamp( q, 0.0, 1.0 ) );
    // Copies tint slightly per depth so the nesting reads.
    vec3 tint = imgPalette( hue * 0.159 + 0.1 * depth_c );
    col = mix( col, col * tint * 1.8, 0.2 * min( depth_c, 3.0 ) * ( 0.5 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) );
    // Frames of the copies brighten on the kick (by 40 % of their light since 04.12.2026: to 4.6 times it until then,
    // rule V7d).
    col += imgPalette( hue * 0.159 + 0.9 ) * frame * ( 0.25 + 0.1 * audioKick );
    col *= 0.9 + 0.2 * audioLevel; // (0.8 + 0.5 until 04.12.2026: the fast level lifted the whole frame by 60 %)
    // Soft vignette.
    vec2 pv = ( uv - 0.5 ) * vec2( aspect, 1.0 );
    col *= 1.0 - 0.35 * smoothstep( 0.6, 1.1, length( pv ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
