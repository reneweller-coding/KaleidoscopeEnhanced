#version 330 core
/*****************************************************************************\
 *                              SelfSimilarityCorridor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SELF-SIMILARITY CORRIDOR: an endless corridor whose floor, ceiling and walls are tiled with the song's own
 *  structure.
 *
 *  The host keeps a 256x256 self-similarity matrix (texSSM: ~90 s of feature history against itself). Walking down
 *  the corridor is walking down one time axis; the other time axis runs across it.  A returning chorus lays bright
 *  diagonal bands across the floor, a section change is a dark threshold you step over, a loop is a fine grid.  The
 *  corridor is generated from the music's memory, so no two songs build the same hallway.
 *
 *  Audio Reactivity:
 *    texSSM         -> every tile (the architecture itself)
 *    ssmHead        -> "now" is the near end; the corridor slides as time passes
 *    audioBeat      -> the nearest tile row lights up
 *    audioSwell     -> ceiling height (builds lift the roof)
 *    audioChromaHue -> palette
 *
 *  Per-activation variety: scaleP (tiles per second of history), glowP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texSSM;        ///< 256x256 similarity, ring in both axes (unit 10)
uniform float     ssmHead;       ///< ring head as 0..1 texture coordinate
uniform float     ssmFill;       ///< 0..1 how much history exists yet
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float scaleP; ///< Scale knob.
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

/**  Similarity between history positions a and b (each 0 = now .. 1 = oldest), unwrapped through the ring head so
 * "now" is always at the same place.
 *
 * @param a  One history position, 0 = now .. 1 = oldest. (in)
 * @param b  The other. (in)
 *
 * @return
 *   Their similarity, 0..1.
 **/
float ssm( float a, float b )
{
    // h = 0 is the OLDEST stored moment and h = 1 is now, sampled as
    // h + ssmHead (wrap does the mod).  An age `a` is therefore 1 - a,
    // i.e. ssmHead - a.
    vec2 h = vec2( ssmHead - a, ssmHead - b );
    return texture( texSSM, h ).r * min( ssmFill * 3.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float sc = ( scaleP > 0.01 ) ? scaleP : 1.0;
    float glw = ( glowP > 0.01 ) ? glowP : 1.0;
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    // A corridor of half-width 1 and half-height H, camera at the origin
    // looking down +z.  Each pixel's ray hits floor, ceiling or a wall.
    float H = 0.75 + 0.45 * audioSwell;
    vec2  sway = vec2( 0.0 ); // no camera sway (V7d)
    vec3  rd = normalize( vec3( p.x + sway.x, p.y + sway.y, 1.35 ) );
    float t_f = ( rd.y < 0.0 ) ? -H / rd.y : 1e9; // floor
    float t_c = ( rd.y > 0.0 ) ? H / rd.y : 1e9;  // ceiling
    float t_w = 1.0 / max( abs( rd.x ), 1e-4 );   // walls at x = +-1
    float t = min( min( t_f, t_c ), t_w );
    vec3  hit = rd * t;
    int   face = ( t == t_w ) ? 2 : ( ( t == t_f ) ? 0 : 1 );

    // Along the corridor = history (0 = now at the camera).  Across = the
    // other time axis, centred on now, so the diagonal (self-similarity of a
    // moment with itself) runs straight down the middle of the floor.
    float along = hit.z * 0.030 * sc + sceneAdvance * 0.02;
    float across = ( ( face == 2 ) ? hit.y / H : hit.x ) * 0.5; // -0.5..0.5
    // The other axis is offset by a fixed lag plus the across position, so
    // the floor shows the BANDS of the matrix (this moment against moments
    // a few seconds to a minute back) instead of the diagonal cell, which
    // compares a moment with itself and drew as a black line.
    float a = along;
    float b = along + 0.12 * sc + across * 0.5 * sc;
    float sim = ssm( fract( a ), fract( b ) );
    // Coarse section blocks on top of the fine stripes (reference scene).
    float sim_big = ssm( fract( floor( a * 32.0 ) / 32.0 + 1.0 / 64.0 ),
                         fract( floor( b * 32.0 ) / 32.0 + 1.0 / 64.0 ) );
    sim = clamp( sim * 0.8 + sim_big * 0.5, 0.0, 1.2 );

    // Tiles: the matrix is 256 wide; draw grout lines at texel edges so the
    // hallway reads as tiled stone, not as a smooth gradient.
    vec2  cell_uv = vec2( a, b ) * 256.0;
    vec2  cf = abs( fract( cell_uv ) - 0.5 );
    float grout = smoothstep( 0.42, 0.5, max( cf.x, cf.y ) );

    // Bright tiles where the song resembles itself; dark thresholds where it
    // changed.  The near row pulses on the beat.
    float near_row = exp( -hit.z * 0.9 ) * audioBeat;
    vec3  tile_col = imgPalette( hue * 0.159 + sim * 0.6 + float( face ) * 0.11 );
    vec3  col = tile_col * ( 0.24 + 1.4 * sim * glw + 0.5 * near_row );
    col *= 1.0 - 0.45 * grout;

    // Light strips along the corridor edges, and a far-end glow that opens
    // with the level.
    float edge = exp( -abs( abs( hit.x ) - 1.0 ) * 30.0 ) * float( face != 2 )
                 + exp( -abs( abs( hit.y ) - H ) * 30.0 ) * float( face == 2 );
    col += imgPalette( hue * 0.159 + 0.8 ) * edge * 0.35;

    // Fog with distance (far = fogged, correct sign).
    float fog = 1.0 - exp( -hit.z * 0.03 );
    col = mix( col, imgPalette( hue * 0.159 + 0.3 ) * ( 0.05 + 0.10 * audioLevel ), fog );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
