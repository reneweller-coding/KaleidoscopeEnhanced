#version 330 core
/*****************************************************************************\
 *                              SphereGrid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Adapted from an untitled \@kishimisu raymarch (CC BY-NC-SA 4.0): a fly-through of an infinite lattice of spheres
 *  down a bright corridor.
 *
 *  Adapted to our engine, and COLOURED BY THE IMAGE: instead of a fixed cosine
 *  palette, each depth takes its colour from a slowly-drifting crop of the source
 *  picture (imgPal), so the palette is the image itself and keeps changing (like
 *  the kaleidoscope folding different crops).  Audio-reactive & jump-free
 *  (forward travel via audioAdvance; beats brighten; centroid/valence grade).
 *
 *  @author kishimisu (the original shader, CC BY-NC-SA 4.0), René Weller (adaptation)
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioAdvance;  ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                             ///< backwards).
uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeat;     ///< Beat envelope, 0..1.
uniform float audioOnset;    ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.

// Per-activation variety (re-rolled each activation; 0 = default):
uniform float spacingP; ///< lattice fold spacing (0 -> 4.0; 3 = dense, 6 = sparse)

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

/**  Colour from a slowly-drifting crop of the picture, indexed by a scalar so the palette varies with depth and the
 * crop window moves over time + with the harmony (audioPhase) — the effect is coloured by the ever-changing image.
 *
 * @param x  Position along the arc (radians). (in)
 *
 * @return
 *   The photo's colour there (RGB).
 **/
vec3 imgPal( float x )
{
    vec2 cc = vec2( 0.5 )
              + 0.32 * vec2( cos( time * 0.045 + audioPhase * 0.12 ), sin( time * 0.033 + audioPhase * 0.09 ) );
    vec2 iuv = cc + 0.24 * vec2( cos( x ), sin( x * 1.31 ) );
    return img( 1.0 - abs( fract( 0.5 * ( iuv ) ) * 2.0 - 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  n = resolution;
    float s = time * 0.34 - 1.0;
    float s_adv = s + audioAdvance * 2.0; // forward scroll (jump-free)

    float fov = mix( 1.0, 2.0, sin( s + 3.14159 ) * 0.5 + 0.5 );
    vec3  t = normalize( vec3( ( 2.0 * gl_FragCoord.xy - n ) / n.y * fov, 1.0 ) );
    vec3  r = vec3( 0.0 ), a;
    // Fold spacing: per-activation base, BREATHING with the slow swell (the
    // research's "modulate the fold constants" — the whole sphere lattice
    // gently expands as the music builds; slow signal, so no jumps).
    float sp = ( ( spacingP <= 0.01 ) ? 4.0 : spacingP ) * ( 1.0 + 0.10 * audioSwell );
    float d = 0.0, l = 1.0;
    for ( int i = 0; i < 200; ++i )
    {
        if ( !( d < 150.0 && l > 0.001 ) )
            break;
        a = r + d * t;
        // (The flight counts in cells: the way flown -- a clock that only grows -- taken modulo a spacing on the
        // swell moved the whole lattice by the way so far times each change of the spacing, faster than the
        // flight itself minutes into the scene; 04.12.2026.  With the way stretched like the spacing the eye
        // keeps its cell, and the lattice breathes round it.)
        a.z += s_adv * ( 1.0 + 0.10 * audioSwell );
        d += l = length( mod( a + sp * 0.5, sp ) - sp * 0.5 ) - step( 1.0, abs( a.y ) ) + 0.001;
    }

    float fov2 = mix( 1.0, 2.3, sin( s ) * 0.5 + 0.5 );
    vec3  base = cos( fov2 * vec3( 1.02, 1.04, 1.06 ) * d + s ) * 0.5 + 0.5;
    base *= 0.35 + 1.4 * imgPal( d * 0.15 );                           // image crop drives colour
    vec3 col = mix( base, vec3( 1.0 ), clamp( d * 0.008, 0.0, 1.0 ) ); // fog to white

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.16 * audioBeat + 0.12 * audioOnset;
    col *= mix( vec3( 0.75, 0.85, 1.20 ), vec3( 1.25, 1.05, 0.75 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );

    col /= 1.0 + 0.85 * max( col.r, max( col.g, col.b ) ); // over-bright tail (final review)
    fragColor = vec4( col, 1.0 );
}
