#version 330 core
/*****************************************************************************\
 *                              StellaProtractors.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STELLA PROTRACTORS: Frank Stella's Protractor paintings in motion -- great interlaced half-circles and full
 *  circles of bold concentric bands (each band a flat fluorescent colour) overlap and weave over and under each
 *  other across the canvas, separated by thin white lines; the arcs slowly rotate around their centres and the
 *  colours cycle outward through the bands.
 *
 *  Colours drawn from the photograph.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the colours cycle and the arcs turn (integrated, jump-free)
 *    audioSpread     -> band width
 *    audioKick       -> the colours brighten (light)
 *    audioMode       -> palette: cool fluorescents in minor, warm in major (tint)
 *    audioPhase      -> the whole composition rotates slowly (integrated)
 *    audioSwell      -> the white separating lines (slow)
 *
 *  Knobs: arcP (arc size), bandP (bands per arc), photoP (photo colours), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float arcP;   ///< Arc knob: arc size, 0..1.
uniform float bandP;  ///< Band knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  q = rot2( 0.01 * sceneTime + 0.1 * audioPhase ) * p;
    float S = 0.9 + 0.8 * ( 1.0 - clamp( arcP, 0.0, 1.0 ) );
    vec2  g = q * S;
    vec2  gi = floor( g );
    float T = 0.05 * sceneTime + 0.35 * audioAdvance;
    float nb = 4.0 + 5.0 * clamp( bandP, 0.0, 1.0 );
    vec3  col = vec3( 0.95, 0.94, 0.9 );
    float best_z = -1.0;
    float fw_g = fwidth( g.x ); // before the loop (continue below)
    // Arcs centred on the grid vertices; each covers a half or full disc;
    // the one with the highest priority at this crossing lies on top.
    for ( int j = 0; j <= 1; ++j )
        for ( int i = 0; i <= 1; ++i )
        {
            vec2  c = gi + vec2( i, j );
            float h = hash21( c );
            vec2  d = g - c;
            float r = length( d );
            float R = 0.95 + 0.1 * h;
            if ( r > R )
                continue;
            float ang = atan( d.y, d.x ) + T * ( h - 0.5 ) * 0.6 + h * 6.28;
            vec2  u = vec2( cos( ang ), sin( ang ) );
            // Half discs (protractors) for some, full for others.
            float half_ = step( 0.4, h );
            if ( half_ > 0.5 && u.y < 0.0 )
                continue;
            // Interlace: priority alternates with the angle, so arcs weave.
            float z = fract( h * 7.0 + 0.5 * step( 0.0, sin( ang * 2.0 + h * 9.0 ) ) );
            if ( z < best_z )
                continue;
            best_z = z;
            float bw = ( 0.7 + 0.6 * clamp( audioSpread, 0.0, 1.0 ) );
            float x = r / R * nb * bw - T * 2.0;
            float band = floor( x );
            float fb = fract( x );
            vec3  pc = imgPalette( fract( band * 0.17 + h + hueP * 0.159 ) );
            pc = pc / max( max( pc.r, max( pc.g, pc.b ) ), 0.2 );
            vec3  fluo = hsv2rgb( vec3( fract( band * 0.13 + h * 0.5 + mix( 0.55, 0.0, mode ) ), 0.85, 1.0 ) );
            vec3  bc = mix( fluo, pc, clamp( photoP, 0.0, 1.0 ) * 0.6 );
            float px = fw_g / R * nb * bw * 1.2 + 1e-4;
            float white = smoothstep( px * ( 1.0 + 2.0 * swell ), 0.0, min( fb, 1.0 - fb ) );
            col = mix( bc * ( 1.0 + 0.3 * kick ), vec3( 0.97 ), white * 0.9 );
            // Outline of the protractor.
            col = mix( col, vec3( 0.97 ), smoothstep( px * 1.5, 0.0, abs( r - R ) / R * nb * bw ) );
        }
    finish( col );
}
