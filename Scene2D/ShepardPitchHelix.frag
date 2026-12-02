#version 330 core
/*****************************************************************************\
 *                              ShepardPitchHelix.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SHEPARD PITCH HELIX: pitch as a helix -- one turn per octave, the twelve chroma classes around it, octaves
 *  stacked as floors -- seen side-on, turning slowly on the scene clock.
 *
 *  The melody history (96 samples) winds up the helix as a glowing thread of round beads, the newest at the head;
 *  each class's post on the helix lights with its chroma energy; the kick lights the current note; the photo is the
 *  hall behind.  Camera still.
 *
 *  Audio Reactivity:
 *    audioMelody[96] / audioMelodyHead / audioMelodyPhase -> the thread (continuous history, ageing smoothly)
 *    audioChroma[12]  -> class posts (light)
 *    sceneAdvance     -> helix rotation (continuous)
 *    audioKick        -> the current note flashes (light)
 *    audioLevel       -> brightness
 *
 *  Per-activation variety: turnsP (octaves shown), radiusP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioMelody[96];  ///< The melody: the dominant pitch every ~80 ms, a ring of 96 (~7.7 s); 0 = no clear
                                ///< pitch.
uniform float audioMelodyPhase; ///< Progress toward the next audioMelody sample, 0..1 (the beads age by it).
uniform float audioMelodyHead;  ///< Head of the audioMelody ring as a position 0..1 (the newest sample just behind it).
uniform float audioChroma[12];  ///< Pitch-class energies (12 values).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float turnsP;  ///< Turns knob: octaves shown, 0..1.
uniform float radiusP; ///< Radius knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Melody sample k steps into the past (0 = newest).
 *
 * @param k  Steps into the past (0 = newest). (in)
 *
 * @return
 *   The melody pitch, 0..1.
 *
 * Until 02.12.2026 this read head - k: k = 0 was the ring's write head, the OLDEST sample, the next to be overwritten,
 * so the brightest bead with the kick's glow sat on the note of 7.7 s ago.
 **/
float melodyAgo( int k )
{
    int head = int( audioMelodyHead * 96.0 + 0.5 );
    int i = ( head + 95 - k + 960 ) % 96;
    return audioMelody[i];
}

/**  Helix point for a pitch value (0..1 spans the shown octaves) at rotation rot.
 *
 * @param pitch  Pitch, 0..1. (in)
 * @param turns  Turns of the helix. (in)
 * @param R      Radius. (in)
 * @param rot    Rotation (radians). (in)
 *
 * @return
 *   The point.
 **/
vec3 helixPoint( float pitch, float turns, float R, float rot )
{
    float ang = pitch * turns * 6.2831853 + rot;
    return vec3( cos( ang ) * R, ( pitch - 0.5 ) * 0.8, sin( ang ) * R );
}

/**  Perspective projection of a point onto the screen.
 *
 * @param q  The point. (in)
 *
 * @return
 *   The screen point.
 **/
vec2 project( vec3 q )
{
    float persp = 1.0 / ( 1.0 + q.z * 0.35 );
    return vec2( q.x * persp, q.y * persp );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float turns = 2.0 + 2.0 * clamp( turnsP, 0.0, 1.0 );
    float R = 0.28 + 0.12 * clamp( radiusP, 0.0, 1.0 );
    float rot = sceneAdvance * 0.2 + sceneTime * 0.04;

    // The hall: the photo dim behind.
    vec3 col = ( interpolation * textureLod( tex0, gl_FragCoord.xy / resolution, 3.0 )
                 + ( 1.0 - interpolation ) * textureLod( tex1, gl_FragCoord.xy / resolution, 3.0 ) )
                   .rgb;
    col *= imgPalette( hue * 0.159 + 0.6 ) * 0.8 + 0.05;
    col *= 0.6 + 0.4 * ( 1.0 - length( p ) * 0.7 );

    // The helix rail: sampled finely, drawn as a thin line, with the class
    // posts (12 per turn) as small discs lit by their chroma.
    float rail = 0.0;
    vec3  rail_col = vec3( 0.0 );
    for ( int s = 0; s < 160; ++s )
    {
        float t = float( s ) / 160.0;
        vec3  q = helixPoint( t, turns, R, rot );
        vec2  sp = project( q );
        float depth = 0.6 + 0.4 * ( 1.0 - ( q.z + R ) / ( 2.0 * R ) );
        float d = length( p - sp );
        rail = max( rail, smoothstep( 0.006, 0.002, d ) * depth );
    }
    col += vec3( 0.6, 0.65, 0.75 ) * rail * 1.2;
    for ( int k = 0; k < 48; ++k )
    {
        float fk = float( k );
        if ( fk >= turns * 12.0 )
            break;
        float t = ( fk + 0.5 ) / ( turns * 12.0 );
        int   cls = int( mod( fk, 12.0 ) );
        float e = clamp( audioChroma[cls] * 1.5, 0.0, 1.0 );
        vec3  q = helixPoint( t, turns, R, rot );
        vec2  sp = project( q );
        float depth = 0.6 + 0.4 * ( 1.0 - ( q.z + R ) / ( 2.0 * R ) );
        float d = length( p - sp );
        vec3  pc = imgPalette( hue * 0.159 + float( cls ) / 12.0 ) * 1.5 + 0.15;
        col += pc * ( smoothstep( 0.018, 0.01, d ) * ( 0.6 + 0.9 * e ) + exp( -d * 30.0 ) * e * 0.5 ) * depth;
    }
    // The melody thread: beads for the last 96 samples along the helix.  Each bead ages continuously (its whole
    // steps plus the step under way): the newest fades in, the oldest out before its sample is overwritten, and size
    // and light follow the continuous age -- on whole steps every bead dimmed a notch every 80 ms and a new one
    // appeared at full light.
    float ph = clamp( audioMelodyPhase, 0.0, 1.0 );
    for ( int k = 0; k < 96; ++k )
    {
        float m = melodyAgo( k );
        if ( m <= 0.001 )
            continue;
        float kc = float( k ) + ph;
        float ends = smoothstep( 0.0, 1.0, kc ) * ( 1.0 - smoothstep( 93.0, 95.0, kc ) );
        float age = kc / 96.0;
        vec3  q = helixPoint( clamp( m, 0.0, 1.0 ), turns, R, rot );
        vec2  sp = project( q );
        float depth = 0.6 + 0.4 * ( 1.0 - ( q.z + R ) / ( 2.0 * R ) );
        float d = length( p - sp );
        float sz = 0.014 * ( 1.0 - age * 0.6 );
        vec3  bc = imgPalette( hue * 0.159 + 0.9 ) * 1.6 + 0.2;
        float bead = smoothstep( sz, sz * 0.5, d ) * ( 1.0 - age * 0.85 ) * depth * ends;
        col += bc * bead;
        // the newest bead's glow, handed on by the continuous age instead of jumping to the next bead
        float lead = ends * ( 1.0 - smoothstep( 0.5, 2.0, kc ) );
        col += bc * exp( -d * 20.0 ) * ( 0.4 + 0.8 * audioKick ) * lead;
    }
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
