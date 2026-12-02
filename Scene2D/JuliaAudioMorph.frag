#version 330 core
/*****************************************************************************\
 *                              JuliaAudioMorph.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A living Julia set: unlike a Mandelbrot deep-zoom dive (MandelbrotDeepZoom.frag), the view stays at a fixed,
 *  moderate depth and instead the escape-time formula's constant `c` moves continuously along a circle in the
 *  complex plane, driven by the musical key (audioChromaHue, jump-free) and a slow audioAdvance drift -- the
 *  FRACTAL'S OWN SHAPE breathes, blooms and reorganises with the harmony rather than the camera diving into
 *  unchanging detail.
 *
 *  The classic `c = 0.7885*exp(i*t)` circle is the source of well-known interesting Julia morphs; t here is the
 *  audio-driven angle, so the shape is always somewhere on that circle but never idles or snaps.
 *
 *    audioChromaHue -> which point on the "interesting Julia" circle (jump-free, key-locked)
 *    audioAdvance    -> slow additional drift so the same key doesn't freeze the shape
 *    audioBeat/audioKick -> brief zoom pulse
 *    audioSwell      -> gentle overall zoom breathing
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float zoomP;  ///< base zoom (0 -> 1.0; 0.7..1.6)
uniform float speedP; ///< morph-circle traversal speed (0 -> 1.0; 0.5..1.8)
uniform float glowP;  ///< rim brightness (0 -> 1.0; 0.7..1.4)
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
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float zoom_v = ( zoomP <= 0.01 ) ? 1.0 : zoomP;
    float speed_v = ( speedP <= 0.01 ) ? 1.0 : speedP;
    float glow_v = ( glowP <= 0.01 ) ? 1.0 : glowP;

    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;

    // Gentle, bounded zoom breathing (never a deep dive -- this scene's
    // whole point is the SHAPE changing, not the view depth).
    // Audited 2026-08-22: occupancy 0.25 was flagged, and BOTH zoom
    // directions measured worse (the glowing boundary filament loses
    // screen share either way -- the interior is dark, the exterior
    // fades). The framing is the scene's optimum; the flag is accepted
    // as the character of a thin-filament fractal.
    float zoom = ( 1.6 + 0.35 * sin( time * 0.05 + audioSwell * 0.6 ) ) * zoom_v;
    zoom *= 1.0 - 0.04 * audioSwell;
    vec2 z = uv * zoom;

    // The audio-driven angle around the "interesting Julia" circle --
    // jump-free (audioChromaHue is already circular-slewed) plus a slow
    // continuous drift so a held key doesn't freeze the shape outright.
    float t = audioChromaHue * speed_v + audioAdvance * 0.05 * speed_v;
    vec2  c = 0.7885 * vec2( cos( t ), sin( t ) );

    const int Maxi = 130;
    float     iter = 0.0;
    float     trap_min = 1e6;
    for ( int i = 0; i < Maxi; ++i )
    {
        float x = z.x * z.x - z.y * z.y + c.x;
        float y = 2.0 * z.x * z.y + c.y;
        z = vec2( x, y );
        trap_min = min( trap_min, abs( z.y ) );
        if ( dot( z, z ) > 4.0 )
        {
            iter = float( i );
            break;
        }
        iter = float( Maxi );
    }

    vec3 col;
    if ( iter >= float( Maxi - 1 ) )
    {
        // Interior: shade from the orbit trap, banded (a narrow real trap
        // range still reads as visible rings rather than flat colour). The
        // palette angle rides on trap_min itself (not just the band), so the
        // interior sweeps a real colour range instead of sitting near one
        // narrow hue the whole time.
        float band = 0.5 + 0.5 * sin( trap_min * 30.0 );
        col = imgPalette( 0.15 + trap_min * 0.5 + band * 0.1 ) * ( 0.3 + 0.7 * band );
    }
    else
    {
        float log_zn = log( dot( z, z ) ) * 0.5;
        float nu = log( log_zn / log( 2.0 ) ) / log( 2.0 );
        float smooth_iter = ( iter + 1.0 - nu ) / float( Maxi );
        float pt = smooth_iter * 2.2 + time * 0.01;

        // Brightness rides on how long a pixel survived, not just its hue:
        // an instant escape (the vast majority of the canvas, far from the
        // set) falls toward black instead of the same pale mid-tone as
        // every other fast-escaping pixel, so the fractal's boundary reads
        // as a bright, detailed edge against real empty space rather than
        // a flat wash filling the whole frame.
        float glow = smoothstep( 0.0, 0.12, smooth_iter );
        col = imgPalette( pt ) * ( 0.35 + 2.3 * glow );

        float rim = 1.0 - abs( fract( smooth_iter * 2.2 ) * 2.0 - 1.0 );
        col += imgPalette( pt + 0.3 ) * pow( rim, 4.0 ) * ( 0.5 + 0.6 * audioBeat ) * glow_v;
    }

    if ( hueP > 0.001 )
        col = hueRot( col, hueP );

    col *= glow_v * ( 1.1 + 0.3 * audioCentroid );
    col *= 1.0 + 0.35 * audioLevel;
    col += col * audioOnset * 0.15;

    vec3 cat_tone = clamp( col, 0.0, 1.0 ) * 1.0;
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
