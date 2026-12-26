#version 330 core
/*****************************************************************************\
 *                              VaultShaftUp.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VAULT SHAFT UP: lying on the floor of an endless tower and looking straight up -- storey after storey of arcades
 *  and galleries recede into the height around the square shaft, each level ringed by arches whose openings show
 *  the photograph like stained glass lit from outside, the stone ribs converging toward the bright sky at the top;
 *  we rise slowly through the levels and the tower turns.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the rise (integrated, jump-free)
 *    audioPhase      -> the tower turns (integrated)
 *    audioSpread     -> the arches grow taller
 *    audioKick       -> the windows flare (light)
 *    audioMode       -> the light: cool in minor, golden in major
 *    audioSwell      -> the sky glow at the top (slow)
 *
 *  Knobs: archP (arches per wall), storeyP (storey height), glassP (window brightness), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float archP;   ///< Arch knob: arches per wall, 0..1.
uniform float storeyP; ///< Storey knob: storey height, 0..1.
uniform float glassP;  ///< Glass knob: window brightness, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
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
    vec2  r2 = rot2( 0.015 * sceneTime + 0.15 * audioPhase ) * p;
    // Square shaft: the wall we see and the coordinate along it.
    float m = max( abs( r2.x ), abs( r2.y ) );
    float z = 0.5 / max( m, 1e-4 ); // height up the shaft
    float per;
    if ( abs( r2.x ) > abs( r2.y ) )
        per = r2.x > 0.0 ? 1.0 + r2.y / abs( r2.x ) : 5.0 - r2.y / abs( r2.x );
    else
        per = r2.y > 0.0 ? 3.0 - r2.x / abs( r2.y ) : 7.0 + r2.x / abs( r2.y );
    per = mod( per + 1.0, 8.0 );
    // Footprint of per without the spikes at the wrap (8 -> 0) and the wall corners.
    float fw_p = min( fwidth( per ), fwidth( mod( per + 4.0, 8.0 ) ) );
    float fw_h;
    float wall = floor( per * 0.5 );
    float s = per - 2.0 * wall - 1.0; // -1..1 across the wall
    float rise = 0.3 * sceneTime + 2.0 * audioAdvance;
    float sh = 1.0 + 1.0 * clamp( storeyP, 0.0, 1.0 ); // storey height
    float h = ( z + rise ) / sh;
    float storey = floor( h );
    float fh = fract( h ); // 0 floor .. 1 ceiling of the storey
    fw_h = fwidth( h );
    float n_a = floor( 2.0 + 3.0 * clamp( archP, 0.0, 1.0 ) ); // arches per wall
    float ax = ( s * 0.5 + 0.5 ) * n_a;
    float ai = floor( ax );
    float af = fract( ax ) - 0.5; // -0.5..0.5 across the arch
    // Arch opening: a rectangle with a round top.
    float arch_h = 0.55 + 0.2 * clamp( audioSpread, 0.0, 1.0 );
    float ow = 0.34;
    vec2  aq = vec2( af, fh - 0.1 );
    float body = max( abs( aq.x ) - ow, max( -aq.y, aq.y - arch_h + ow ) );
    float top = length( vec2( aq.x, aq.y - ( arch_h - ow ) ) ) - ow;
    float opening = min( body, max( top, -( aq.y - ( arch_h - ow ) ) ) );
    float px = ( fw_p * 0.5 * n_a + fw_h ) * 1.2 + 1e-4;
    float in_open = smoothstep( px, -px, opening );
    vec3  lc = mix( vec3( 0.7, 0.8, 1.0 ), vec3( 1.15, 0.9, 0.6 ), mode );
    // Stone: the photo, grey and dim, lit from above.
    vec2 suv = vec2( per * 0.5, h * 0.3 );
    vec3 stone = mix( vec3( luma( imgLod( suv, 2.0 ) ) ), imgLod( suv, 2.0 ), 0.3 ) * 0.5 * lc;
    stone *= 0.6 + 0.4 * fh; // lighter toward the top of each storey
    // Ribs: the corner lines and the cornice at each floor.
    float corner = exp( -( 1.0 - abs( s ) ) / ( fw_p * 2.0 + 1e-4 ) );
    float cornice = exp( -min( fh, 1.0 - fh ) / ( fw_h * 2.0 + 1e-4 ) );
    stone += lc * ( corner + cornice ) * 0.15;
    // Stained glass in the openings: the photo, glowing.
    vec2 guv = vec2( af * 0.8 + ai * 0.31 + wall * 0.17, aq.y * 0.8 + storey * 0.23 );
    vec3 glass = imgLod( guv, 0.8 );
    glass = mix( glass, glowColour( glass, vec2( ai, storey ), hueP * 0.159 ), 0.35 )
            * ( 0.6 + 0.9 * clamp( glassP, 0.0, 1.0 ) ) * ( 1.0 + 1.2 * kick );
    // Leading between the panes.
    float lead = step( 0.94, max( abs( fract( guv.x * 4.0 ) - 0.5 ), abs( fract( guv.y * 4.0 ) - 0.5 ) ) * 2.0 );
    glass *= 1.0 - 0.7 * lead;
    vec3 col = mix( stone, glass, in_open );
    // Height fog to the bright sky above.
    vec3 sky = mix( lc, glowColour( imgLod( vec2( 0.5 ), 6.0 ), p, hueP * 0.159 ), 0.3 ) * ( 0.6 + 0.8 * swell );
    col = mix( sky, col, exp( -z * 0.06 ) );
    col += sky * exp( -length( p ) * 10.0 ) * 0.8;
    finish( col );
}
