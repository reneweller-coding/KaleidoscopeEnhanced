#version 330 core
/*****************************************************************************\
 *                              SeaAnemoneMeadow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SEA ANEMONE MEADOW: a meadow of sea anemones seen from above, crowding the frame, each a ring of long tentacles
 *  round a pale mouth -- and the current sweeping over them: every tentacle leans with it and waves, the waves
 *  running out along it from the base to the tip, the whole meadow combed one way and then another as the current
 *  turns.
 *
 *  The tentacles are translucent and lit at their tips; the photo colours each anemone.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the current: its sway runs along the tentacles (integrated: the music's drive)
 *    audioPhase      -> the current's direction turns (integrated)
 *    audioKick       -> the tentacle tips glow (light)
 *
 *  Knobs: tentaclesP (tentacles per anemone), lengthP (their length), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float tentaclesP; ///< Tentacles knob: tentacles per anemone, 0..1.
uniform float lengthP;    ///< Length knob: their length, 0..1.
uniform float photoP;     ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
}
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float S = 0.17;
    float nt = floor( 12.0 + 10.0 * clamp( tentaclesP, 0.0, 1.0 ) );
    float L = 0.5 + 0.25 * clamp( lengthP, 0.0, 1.0 );
    float ca = 0.015 * audioPhase + 0.04 * sceneTime;
    vec2  cur = vec2( cos( ca ), sin( ca ) ); // the current
    float tw = 0.6 * sceneTime + 2.0 * audioAdvance;
    vec3  tone = imgPalette( 0.4 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.35 + 0.5, 4.0 ) * 0.2;
    vec2  cell = floor( p / S );
    float best = 0.0, best_h = -1.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  cc = cell + vec2( float( i ), float( j ) );
            vec2  hh = hash22( cc );
            vec2  c = ( cc + 0.5 + 0.5 * ( hh - 0.5 ) ) * S;
            vec2  d = ( p - c ) / S;
            float r = length( d );
            if ( r > L * 1.4 + 0.1 )
                continue;
            // bend the point back against the current: farther out, the tentacle leans and waves more
            float lean = 0.5 * r * r / L;
            float wave = 0.12 * r * sin( tw - 9.0 * r + 6.2831853 * hh.x );
            vec2  db = d - cur * ( lean + wave ) * 0.6;
            float rb = length( db ), ang = atan( db.y, db.x ) + 6.2831853 * hh.y;
            float sec = 6.2831853 / nt;
            float am = mod( ang, sec ) - 0.5 * sec;
            float width = 0.06 * ( 1.0 - 0.7 * rb / L ) + 0.01;
            float tent = ( 1.0 - smoothstep( width * 0.6, width, abs( am ) * rb ) )
                         * ( 1.0 - smoothstep( L - 0.02, L, rb ) ) * smoothstep( 0.08, 0.1, rb );
            float mouth = 1.0 - smoothstep( 0.08, 0.11, r );
            float m = max( tent, mouth );
            if ( m > 0.01 && hh.x > best_h )
            {
                best_h = hh.x;
                vec3  photo = imgLod( c * 0.5 + 0.5, 1.5 );
                vec3  ca2 = mix( imgPalette( hh.y + 0.03 * audioPhase ) * 1.2, photo * 1.5,
                                 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
                float tip = smoothstep( L * 0.6, L, rb ) * tent;
                vec3  c2 = ca2 * ( 0.45 + 0.65 * rb / L );
                c2 = mix( c2, mix( ca2, vec3( 1.0 ), 0.5 ) * 0.9, mouth * 0.7 );
                c2 += mix( ca2, vec3( 1.0 ), 0.6 ) * tip * ( 0.25 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
                col = mix( col, c2, m );
            }
        }
    finish( col * 1.1 );
}
