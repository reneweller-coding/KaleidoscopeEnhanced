#version 330 core
/*****************************************************************************\
 *                              VoronoiPulse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The source image SHATTERED into a kaleidoscopic stained-glass mosaic.
 *
 *  The picture is first folded into n-fold mirror symmetry (like the kaleidoscope), then broken into drifting
 *  Voronoi shards; each shard acts as a little glass LENS that bulges the image, and the seams between shards glow
 *  and flare on the beat like backlit leading.  So the *image* is the star (not a faint tint), and it carries the
 *  same radiating symmetry as the star shaders.
 *
 *    audioCentroid -> symmetry fold count (brighter = more mirrors)
 *    audioPitch    -> shard density (higher pitch = more, smaller shards)
 *    audioBeat     -> seam flare + shard "pop" / lens bulge (slew-limited)
 *    audioFlux     -> shard drift; audioPhase -> smooth rotation of the mosaic
 *    audioValence  -> seam colour (cool blue .. warm orange)
 *    audioLevel    -> overall brightness
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioBeat;     ///< Beat envelope, 0..1.
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.
uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;    ///< slow loudness swell -> shard field breathes

// Per-activation variety (re-rolled each activation; 0 = default):
uniform int   sidesP;         ///< mirror fold count (0 -> 4; 3..8)
uniform float scaleP;         ///< shard density     (0 -> 3.0; 2.2 = big shards, 4.5 = fine)
uniform float driftP;         ///< Drift knob, 0.6..1.5.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAdvance;   ///< shard drift speed multiplier (0 -> 1.0)

const float Pi = 3.14159265358979; ///< Pi.

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
    return fract( sin( p ) * 43758.5453 );
}

/**  n-fold kaleidoscopic fold of a centred coordinate (mirror wedges).
 *
 * @param p      The coordinate (centred). (in)
 * @param sides  Number of mirrors. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 kaleido( vec2 p, float sides )
{
    float a = atan( p.y, p.x );
    float r = length( p );
    float seg = Pi / sides;
    a = mod( a + Pi, 2.0 * seg ) - seg; // into one wedge
    a = abs( a );                       // mirror the wedge
    return vec2( cos( a ), sin( a ) ) * r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec2 p = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / resolution.y;

    // Whole mosaic rotates slowly (jump-free) and gives a tiny beat "breath".
    p = rot( audioPhase * 0.18 + time * 0.015 ) * p;
    p *= 1.0 - 0.02 * audioSwell;

    // Kaleidoscopic symmetry: fixed per activation (never audio-stepped).
    vec2 fp = kaleido( p, float( ( sidesP >= 2 ) ? sidesP : 4 ) );

    // Voronoi shards on the folded plane.  The grid scale is CONSTANT during a
    // scene (driving it from the detected pitch made the whole mosaic
    // reorganise itself whenever the melody moved -> flicker); only the slow
    // swell breathes it a little.
    float scale = ( ( scaleP <= 0.01 ) ? 3.0 : scaleP ) * ( 1.0 + 0.05 * audioSwell );
    vec2  g = fp * scale;
    vec2  gi = floor( g );
    vec2  gf = fract( g );

    // Shard drift: phase is time + the INTEGRATED audio phase (the old
    // time * audioFlux term remapped every cell's phase each block -> jitter).
    float drift_v = ( driftP <= 0.01 ) ? 1.0 : driftP;
    float dph = ( time * 0.10 + audioPhase * 0.25 ) * drift_v;

    float d1 = 8.0, d2 = 8.0;
    vec2  rel = vec2( 0.0 );
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2  o = vec2( float( x ), float( y ) );
            vec2  rnd = hash22( gi + o );
            vec2  c = o + 0.5 + 0.30 * sin( dph + 6.2831 * rnd );
            vec2  diff = c - gf;
            float dd = length( diff );
            if ( dd < d1 )
            {
                d2 = d1;
                d1 = dd;
                rel = diff;
            }
            else if ( dd < d2 )
            {
                d2 = dd;
            }
        }

    float seam = 1.0 - smoothstep( 0.0, 0.06, d2 - d1 ); // 1 on the seam

    // The picture, folded kaleidoscopically, gently refracted by each shard's
    // lens (a small, steady bulge — no violent beat spike).
    vec2 base_uv = fp * 0.6 + 0.5;
    vec2 iuv = base_uv + rel * 0.12;
    vec3 pic = img( 1.0 - abs( fract( 0.5 * ( iuv ) ) * 2.0 - 1.0 ) );

    vec3 col = pic * ( 0.55 + 0.8 * audioLevel ) * ( 1.0 + 0.15 * audioBeat );

    // Backlit seams: warm/cool by valence, glowing softly (not a hard flare).
    vec3 seam_col = imgPalette( 0.30 * audioValence ) * 1.5;
    col = mix( col, seam_col * ( 0.6 + 0.7 * audioBeat + 0.3 * audioCentroid ),
               seam * ( 0.30 + 0.25 * audioBeat ) );

    // Jewel vignette.
    col *= 1.0 - 0.30 * dot( p, p );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
