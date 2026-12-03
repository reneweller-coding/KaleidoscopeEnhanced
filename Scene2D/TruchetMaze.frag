#version 330 core
/*****************************************************************************\
 *                              TruchetMaze.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRUCHET MAZE: an endless Truchet labyrinth -- every cell holds two quarter-circle bands that join the
 *  neighbours' bands into long winding loops, never ending, never branching; in the bands the kaleidoscoped
 *  photograph flows like liquid through tubes, lit as rounded pipes, while the gaps between them show the photo dim
 *  and far away.
 *
 *  Two layers of different size lie over each other, the whole field drifting and slowly turning; waves of light
 *  travel through the pipes with the music. No up or down: endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the field drifts, the photo flows through the pipes (integrated, jump-free)
 *    audioPhase      -> the colour field wanders (integrated)
 *    audioSwell      -> the pipes swell (slow)
 *    audioKick       -> light waves in the pipes flash (light)
 *    audioMode       -> the palette: cool in minor, warm in major
 *
 *  Knobs: cellP (cell size), widthP (pipe width), layerP (second layer),
 *  styleP (photo pipes / neon pipes), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cellP;  ///< Cell size knob, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float layerP; ///< Layer knob, 0..1.
uniform float styleP; ///< Look knob, 0..1.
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
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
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
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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

/**  One Truchet layer: returns the band's cross coordinate (0 at the centre line, 1 at the edge; > 1 outside) and the
 * band direction.
 *
 * @param x    The point. (in)
 * @param w    Width of the band. (in)
 * @param dir  Receives the band direction. (out)
 *
 * @return
 *   The cross coordinate (0 at the centre line, 1 at the edge).
 **/
float truchet( vec2 x, float w, out vec2 dir )
{
    vec2  id = floor( x ), f = fract( x ) - 0.5;
    float h = hash21( id );
    float sx = h > 0.5 ? -1.0 : 1.0; // the cell's orientation, fixed per cell
    f.x *= sx;
    vec2  d1 = f - vec2( 0.5 ), d2 = f + vec2( 0.5 );
    float e1 = abs( length( d1 ) - 0.5 ), e2 = abs( length( d2 ) - 0.5 );
    vec2  dv = e1 < e2 ? d1 : d2;
    dir = normalize( vec2( -dv.y, dv.x ) ) * vec2( sx, 1.0 );
    return min( e1, e2 ) / w;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float T = 0.05 * sceneTime + 0.35 * audioAdvance;
    float cells = 3.0 + 7.0 * ( 1.0 - clamp( cellP, 0.0, 1.0 ) );
    float w = ( 0.08 + 0.12 * clamp( widthP, 0.0, 1.0 ) ) * ( 0.85 + 0.3 * swell );
    vec2  x = rot2( 0.012 * sceneTime ) * p * cells + vec2( 0.9 * T, 0.5 * T ) + 17.0;
    float px = fwidth( x.x );
    vec2  dir1, dir2;
    float c1 = truchet( x, w, dir1 );
    float c2 = truchet( x * 0.5 + 3.7, w * 0.8, dir2 ); // the second, larger layer
    float lay = smoothstep( 0.1, 0.9, clamp( layerP, 0.0, 1.0 ) );
    // Photo: the background far and dim, the pipes carry it flowing along.
    vec2  uv = p * 0.5 + 0.5;
    vec3  back = imgK( uv * 0.7 + 0.15, 3.0 ) * 0.18;
    float hue_f = hueP * 0.159 + 0.12 * audioPhase + 0.3 * mode;
    vec3  col = back;
    for ( int L = 0; L < 2; ++L )
    {
        float cc = L == 0 ? c2 : c1;
        vec2  dir = L == 0 ? dir2 : dir1;
        float on = L == 0 ? lay : 1.0;
        float px_l = px / w * ( L == 0 ? 0.5 : 1.0 ) * 1.2;
        float band = smoothstep( 1.0 + px_l, 1.0 - px_l, cc ) * on;
        if ( band <= 0.0 )
            continue;
        float round_ = sqrt( max( 1.0 - cc * cc, 0.0 ) );                      // pipe profile
        vec2 fuv = uv + vec2( 0.7, 0.4 ) * T * 0.3 + ( L == 0 ? 0.37 : 0.0 ); // flowing (integrated); not along dir: it
                                                                              // flips at cell borders
        vec3  ph = imgK( fuv, 1.5 );
        float m = luma( ph );
        vec3  field = hsv2rgb(
            vec3( fract( hue_f + 0.25 * m + 0.35 * float( L ) + 0.1 * ( x.x + x.y ) * 0.05 ), 0.7, 1.0 ) );
        vec3 pipe = mix( max( ( ph - m ) * 1.4 + m, 0.0 ) * mix( vec3( 1.0 ), field, 0.35 ), field * ( 0.3 + 1.2 * m ),
                         smoothstep( 0.3, 0.7, clamp( styleP, 0.0, 1.0 ) ) );
        pipe *= 0.35 + 0.75 * round_;
        pipe += vec3( 1.0 ) * pow( round_, 12.0 ) * ( 0.15 + 0.3 * swell ); // highlight along the pipe's crest
        // light waves travelling through the pipes
        float wave = pow( 0.5 + 0.5 * sin( dot( x, vec2( 0.7, 0.4 ) ) * 2.0 - T * 12.0 + float( L ) * 2.0 ), 8.0 );
        pipe += field * wave * ( 0.25 + 0.9 * kick ) * round_;
        col = mix( col, pipe, band );
        col *= 1.0 - 0.35 * smoothstep( 1.0, 1.35, cc ) * ( 1.0 - band ) * on; // the pipe's shadow
    }
    finish( col );
}
