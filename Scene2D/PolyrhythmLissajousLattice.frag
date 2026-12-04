#version 330 core
/*****************************************************************************\
 *                              PolyrhythmLissajousLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  POLYRHYTHM LISSAJOUS LATTICE: a table of Lissajous figures, one per cell, each drawn by two rhythms against each
 *  other -- the column's beat in x, the row's in y -- so the table shows every polyrhythm side by side: 2 against 3
 *  a figure eight with a twist, 3 against 4 a woven knot, and the ones on the diagonal plain circles.
 *
 *  A bead runs round every figure at its own pace, and the table's rhythms shift as the music changes harmony.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the beads run on the beat (the beats counted on the state pass: continuous)
 *    audioHarmAdvance -> each change of harmony shifts which rhythms the table holds (crossfaded)
 *    audioPhase      -> the figures' phase turns (integrated)
 *    audioKick       -> the beads flash (light)
 *
 *  Knobs: cellsP (cells across), lineP (the lines' width), photoP (photo share), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float cellsP; ///< Cells knob: cells across, 0..1.
uniform float lineP;  ///< Line knob: the lines' width, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 120
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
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

/**  Distance from a point to a line segment.
 *
 * @param p  The point. (in)
 * @param a  One end of the segment. (in)
 * @param b  The other end. (in)
 *
 * @return
 *   The distance.
 **/
float sdSeg( vec2 p, vec2 a, vec2 b )
{
    vec2  pa = p - a, ba = b - a;
    float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
    return length( pa - ba * h );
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


/**  The state pass: counts the beats (wraps of the beat phase).
 *
 * @return
 *   The beats (r), the last beat phase (g), 0, 1.
 **/
vec4 stateStep()
{
    if ( stateFrame < 0.5 )
        return vec4( 0.0, audioBeatPhase, 0.0, 1.0 );
    vec4 c = texelFetch( texState, ivec2( 0, 0 ), 0 );
    return vec4( c.r + ( audioBeatPhase < c.g - 0.5 ? 1.0 : 0.0 ), audioBeatPhase, 0.0, 1.0 );
}

/**  One cell's figure: the distance to the Lissajous curve (fx : fy) and the bead's distance.
 *
 * @param q   The point in the cell (-0.5 .. 0.5). (in)
 * @param fx  The x rhythm. (in)
 * @param fy  The y rhythm. (in)
 * @param ph  The phase between them. (in)
 * @param bt  The bead's time. (in)
 *
 * @return
 *   The distance to the curve (x) and to the bead (y).
 **/
vec2 figure( vec2 q, float fx, float fy, float ph, float bt )
{
    float best = 1e9;
    vec2  prev = 0.4 * vec2( sin( ph ), 0.0 );
    for ( int i = 1; i <= 96; ++i )
    {
        float t = 6.2831853 * float( i ) / 96.0;
        vec2  c = 0.4 * vec2( sin( fx * t + ph ), sin( fy * t ) );
        best = min( best, sdSeg( q, prev, c ) ); // the curve as joined segments, unbroken
        prev = c;
    }
    float tb = 6.2831853 * bt;
    vec2  cb = 0.4 * vec2( sin( fx * tb + ph ), sin( fy * tb ) );
    return vec2( best, length( q - cb ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2 p = screenP();
    // The count and the phase it was taken with, both from the state: while the host holds the picture at a stop
    // of the music the state steps a twentieth as often, and with the live phase the picture stood a beat
    // back from the phase's wrap to the next step (03.12.2026).
    vec4  bs = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float beats = bs.r + clamp( bs.g, 0.0, 1.0 );
    float n = floor( 4.0 + 3.0 * clamp( cellsP, 0.0, 1.0 ) );
    float cs = 1.0 / n;
    vec2  g = p / cs;
    vec2  cell = floor( g );
    vec2  q = g - cell - 0.5;
    float h = max( audioHarmAdvance, 0.0 );
    float gl = smoothstep( 0.2, 0.8, fract( h ) );
    float lw = ( 0.012 + 0.02 * clamp( lineP, 0.0, 1.0 ) );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    float line_a = 0.0, bead_a = 0.0;
    for ( int s = 0; s < 2; ++s )
    {
        float w = s == 0 ? 1.0 - gl : gl;
        if ( w < 0.001 )
            continue;
        float off = floor( h ) + float( s );
        float fx = 1.0 + mod( cell.x + off, 5.0 ), fy = 1.0 + mod( cell.y + 2.0 * off, 5.0 );
        float ph = 0.02 * audioPhase + 0.03 * sceneTime;
        vec2  dd = figure( q, fx, fy, ph, beats / ( fx * fy ) );
        line_a += w * ( 1.0 - smoothstep( lw * 0.4, lw, dd.x ) );
        bead_a += w * smoothstep( 0.045, 0.02, dd.y );
    }
    vec3 tone = imgPalette( hash21( cell ) + 0.03 * audioPhase );
    vec3 photo = imgLod( ( cell + 0.5 ) * cs * 0.5 + 0.5 + q * cs * 0.4, 0.8 );
    vec3 line = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
    col = mix( col, line * 0.9, line_a );
    col = mix( col, mix( line, vec3( 1.0 ), 0.5 ) * ( 1.1 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ), bead_a );
    finish( col * 1.1 );
}
