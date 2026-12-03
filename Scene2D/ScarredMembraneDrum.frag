#version 330 core
/*****************************************************************************\
 *                              ScarredMembraneDrum.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SCARRED MEMBRANE DRUM: an irregularly shaped drum -- its rim a lopsided closed curve -- whose membrane is the
 *  photo.
 *
 *  Every melody note strikes a different mode: standing waves with their own wave vectors, held at zero on the rim,
 *  so the nodal lines cut the photo into a field of cells that bulge up and down.  Between notes the old mode rings
 *  out while the new one swells in.  Mirrored copies of the drum fill the frame.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioMelody     -> the melody of the last second, smoothed, picks the mode (the wave vectors glide with the
 *    tune)
 *    audioSwell      -> how far the membrane swings
 *    audioBeatPhase  -> the swing's phase (continuous)
 *    audioKick       -> the nodal lines flash (light)
 *
 *  Knobs: modeP (the base mode), rimP (how lopsided the rim is), photoP (photo share), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (lets a scrolling trace move
                                ///< smoothly).

uniform float modeP;  ///< Mode knob: the base mode, 0..1.
uniform float rimP;   ///< Rim knob: how lopsided the rim is, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  The drum's rim: a lopsided closed curve's signed distance (negative inside).
 *
 * @param x  The point in the drum's frame. (in)
 *
 * @return
 *   The signed distance.
 **/
float rim( vec2 x )
{
    float a = atan( x.y, x.x );
    float lop = 0.1 + 0.25 * clamp( rimP, 0.0, 1.0 );
    float r = 0.42 * ( 1.0 + lop * sin( 3.0 * a + 0.7 ) + 0.5 * lop * cos( 5.0 * a - 1.1 ) );
    return length( x * vec2( 0.85, 1.0 ) ) - r;
}
/**  A mean of the melody ring's newest samples that glides: each sample weighs by its continuous age (whole steps
 * plus the step under way, audioMelodyPhase), rising over the first two steps and falling to nothing at the
 * window's end, the sounding samples only, with a small prior at 0.5 so silence eases in and out.
 *
 * @param n  The window in samples, at most 96. (in)
 *
 * @return
 *   The pitch, 0..1 (0.5 when nothing sounds).
 *
 * Until 02.12.2026 the newest sample came in at full weight, so the mean jumped every 80 ms, and some scenes
 * read the ring from its write head -- the oldest sample, the next to be overwritten (docs/engine-internals.md (78)).
 **/
float melodyWindow( float n )
{
    int   hi = int( audioMelodyHead * 96.0 + 0.5 ) % 96;
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    float s = 0.0, w = 0.0;
    for ( int j = 0; j < 96; ++j )
    {
        float a = float( j ) + ph;
        if ( a >= n )
            break;
        float m = audioMelody[( hi + 95 - j ) % 96];
        float wj = smoothstep( 0.0, 2.0, a ) * ( n - a ) * step( 0.001, m );
        s += wj * m;
        w += wj;
    }
    float w0 = 0.025 * n * n; // the prior: 5 % of the full window's weight
    return ( s + 0.5 * w0 ) / ( w + w0 );
}

/**  The melody of the last second or so, smoothed: a triangular window over the newest 16 samples of the melody ring
 * (80 ms apart), the samples without a pitch left out.
 *
 * @return
 *   The smoothed pitch, 0..1 (0.5 when nothing sounds).
 **/
float smoothNote()
{
    return melodyWindow( 16.0 );
}
/**  A mode: three standing plane waves for a note, held to zero on the rim (the rim's distance as an envelope).
 *
 * @param x     The point. (in)
 * @param note  The note, 0..1. (in)
 *
 * @return
 *   The mode's shape, about -1..1 inside.
 **/
float mode( vec2 x, float note )
{
    float s = 0.0;
    for ( int i = 0; i < 3; ++i )
    {
        float fi = float( i );
        float a = 6.2831853 * fract( note * 3.7 + fi * 0.37 + clamp( modeP, 0.0, 1.0 ) );
        float k = 14.0 + 24.0 * fract( note * 5.3 + fi * 0.21 );
        s += cos( k * dot( x, vec2( cos( a ), sin( a ) ) ) + fi );
    }
    return s / 3.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    // mirrored copies of the drum across the frame
    vec2  cell = vec2( 1.0, 1.0 );
    vec2  x = cell * 0.5 - abs( mod( p + cell * 0.5, 2.0 * cell ) - cell );
    float d = rim( x );
    float inside = smoothstep( 0.01, -0.01, d );
    float env = clamp( -d * 6.0, 0.0, 1.0 ); // the membrane is held at the rim
    float note = clamp( smoothNote(), 0.0, 1.0 );
    // between two neighbouring semitones' modes, by where the smoothed melody stands between them
    float m = mix( mode( x, floor( note * 12.0 ) / 12.0 ), mode( x, ( floor( note * 12.0 ) + 1.0 ) / 12.0 ),
                   smoothstep( 0.0, 1.0, fract( note * 12.0 ) ) );
    float swing = m * env * ( 0.4 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) ) * sin( 6.2831853 * audioBeatPhase );
    vec2  g = vec2( dFdx( swing ), dFdy( swing ) ) * resolution.y;
    vec2  uv = p * 0.7 + 0.5 + g * 0.004;
    vec3  photo = imgLod( uv, 0.4 );
    vec3  tone = imgPalette( 0.3 + 0.2 * m + 0.03 * audioPhase );
    vec3  nrm = normalize( vec3( -g * 0.05, 1.0 ) );
    float light = 0.6 + 0.4 * dot( nrm, normalize( vec3( -0.4, 0.5, 0.8 ) ) );
    vec3  col = mix( tone * 1.2, photo * 1.2, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * light * ( 0.85 + 0.3 * swing );
    float node = 1.0 - smoothstep( 0.0, 0.06, abs( m ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * node * env * 0.3 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
    col = mix( imgLod( uv, 2.0 ) * 0.12, col, inside );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * exp( -d * d * 8000.0 ) * 0.4; // the rim
    finish( col );
}
