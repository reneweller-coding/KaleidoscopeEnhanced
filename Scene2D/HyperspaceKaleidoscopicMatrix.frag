#version 330 core
/*****************************************************************************\
 *                              HyperspaceKaleidoscopicMatrix.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  HYPERSPACE KALEIDOSCOPIC MATRIX: Digital cyber code rain streams folded into an 8-fold kaleidoscopic
 *  hyper-mandala with high-velocity glyph cascades, iridescent gold/cyan/magenta quantum glyph transitions, and
 *  kick flash bursts.
 *
 *  Audio Reactivity:
 *    audioAdvance -> drives continuous code rain streaming & mandala rotation
 *    audioKick    -> flashes cyber glyph matrices into intense gold/white bursts
 *    audioCentroid-> modulates code column density & glyph symbol entropy
 *    audioSubBass -> expands radial mandala breathing
 *    audioChromaHue-> rotates the cyber code matrix spectrum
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
uniform float speedP;   ///< Speed knob, 0..1.
uniform float densityP; ///< Density knob, 0..1.
uniform float foldsP;   ///< Folds knob, 6..12.
uniform float glowP;    ///< Glow / afterglow knob, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Procedural digital glyph cell rendering
 *
 * @param p     The point (cell coordinates). (in)
 * @param seed  Seed of the glyph. (in)
 *
 * @return
 *   The glyph's brightness, 0..1.
 **/
float glyph( vec2 p, float seed )
{
    vec2  grid = fract( p ) - 0.5;
    float d = max( abs( grid.x ), abs( grid.y ) );
    // Brightness widens the seed->frequency spread, so neighbouring cells draw
    // more dissimilar symbols: that spread IS the glyph alphabet's entropy.
    float ent = 6.0 + 6.0 * audioCentroid;
    float glyph_char = sin( grid.x * ( 12.0 + sin( seed ) * ent ) ) * cos( grid.y * ( 12.0 + cos( seed ) * ent ) );
    return smoothstep( 0.4, 0.1, d ) * step( 0.0, glyph_char );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / min( resolution.x, resolution.y );

    float spd = ( speedP > 0.01 ) ? speedP : 1.0;
    float dens = ( densityP > 0.01 ) ? densityP : 1.0;
    float n_folds = ( foldsP > 1.0 ) ? floor( foldsP + 0.5 ) : 8.0; // whole, or one sector is cut off
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;

    float t = time * 0.228 * spd + audioAdvance * 0.228 * spd;
    // Time base + music push: audioAdvance ALONE stands still in quiet
    // music (the reported "looks like a still picture" class).

    // Symmetrical 8-fold radial kaleidoscope fold
    float a = atan( uv.y, uv.x );
    float r = length( uv );

    // Continuous kaleidoscopic rotation
    a += t * 0.2 + 0.1 * sin( audioPhase );

    float seg = 3.14159265 / ( n_folds * 0.5 );
    a = mod( a + seg * 0.5, seg ) - seg * 0.5;
    a = abs( a );

    // Sub-bass drones push the whole folded mandala outward (radius divided),
    // a slow swell of the figure rather than of its light.
    vec2 p_fold = vec2( cos( a ), sin( a ) ) * ( r / ( 1.0 + 0.3 * clamp( audioSwell, 0.0, 1.0 ) ) ); // the swell:
                                                                                                      // nothing of the
                                                                                                      // frame on fast
                                                                                                      // audio
                                                                                                      // (shake_scan,
                                                                                                      // 02.12.2026)

    // Digital matrix rain streaming down the folded coordinates. Only the
    // spatial term carries the density factor; the t*8.0 stream offset below
    // is added afterwards so column density cannot rescale the stream phase.
    vec2 p_grid = p_fold * ( 12.0 * dens * ( 1.0 + 0.35 * audioCentroid ) );
    p_grid.y += t * 8.0; // Fast downward streaming velocity

    vec2 cell_id = floor( p_grid );
    vec2 cell_uv = fract( p_grid );

    // Random column streaming speed and phase
    float col_seed = cell_id.x * 13.37;
    float col_speed = sin( col_seed ) * 0.5 + 1.2;
    float turn = t * 6.0 * col_speed;
    int   char_row = int( cell_id.y ) + int( floor( turn ) ); // the next sign's number in whole numbers: the same one
                                                              // later

    // Trail intensity calculation along each column
    float trail_phase = fract( ( p_grid.y - t * 6.0 * col_speed ) * 0.1 );
    float trail_intensity = exp( -trail_phase * 6.0 ) * smoothstep( 0.0, 0.06, trail_phase ); // (04.12.2026: the phase
                                                                                              // starts over at full
                                                                                              // strength -- in one
                                                                                              // frame at every turn; it
                                                                                              // rises over some frames
                                                                                              // now)

    // Render digital glyph inside cell
    // (a sign melts into the next one: a whole column changed its signs at one stroke)
    float char_glyph = mix( glyph( cell_uv, float( char_row ) + col_seed ),
                            glyph( cell_uv, float( char_row + 1 ) + col_seed ), smoothstep( 0.6, 1.0, fract( turn ) ) );
    float glyph_brightness = char_glyph * ( trail_intensity * 2.0 + 0.2 );

    // Sample distorted background photo
    vec2 sample_uv = 1.0 - abs( fract( 0.5 * ( p_fold * 0.35 + 0.5 ) ) * 2.0 - 1.0 );
    vec3 tex_col = img( sample_uv );

    // Palette mixing for cyber code (cyber cyan/emerald green by default, flashing gold on kicks)
    vec3 pal_base = imgPalette( trail_phase * 0.3 + 0.1 );
    vec3 code_col = mix( vec3( 0.2, 1.4, 0.8 ), vec3( 1.8, 1.4, 0.3 ), audioKick );
    code_col = mix( code_col, pal_base, 0.4 );

    vec3 col = mix( tex_col * 0.3, code_col * glyph_brightness * ( 1.0 + 2.0 * audioKick ) * glw, 0.7 );

    // Center lotus cyber flare
    float center_flare = exp( -r * 6.0 ) * ( 1.2 + 2.5 * audioKick );
    col += imgPalette( 0.85 ) * center_flare;

    col = pow( max( col, 0.0 ), vec3( 0.88 ) );
    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( col, 0.0, 3.0 ), 1.0 );
}
