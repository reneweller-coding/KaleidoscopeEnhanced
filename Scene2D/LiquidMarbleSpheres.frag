#version 330 core
/*****************************************************************************\
 *                              LiquidMarbleSpheres.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIQUID MARBLE SPHERES: glass marbles rolling slowly across a mirror table -- each marble holds a twisted ribbon
 *  of colour inside (from the photograph) that turns as the marble rolls, the glass bending and flipping the view
 *  of the table and the other marbles behind it, a crisp highlight and a soft reflection beneath each one.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the marbles roll (integrated, jump-free)
 *    audioSpread     -> marble size
 *    audioKick       -> the highlights flash (light)
 *    audioMode       -> the table: cool steel in minor, warm brass in major
 *    audioRoughness  -> the ribbon twist
 *    audioSwell      -> the table's reflection (slow)
 *
 *  Knobs: marbleP (marble density), ribbonP (ribbon width), photoP (photo colours), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float marbleP; ///< Marble knob: marble density, 0..1.
uniform float ribbonP; ///< Ribbon knob: ribbon width, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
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
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5;
    vec3  table = mix( vec3( 0.25, 0.28, 0.32 ), vec3( 0.45, 0.33, 0.18 ), mode );
    table = mix( table, table * ( 0.6 + 0.6 * imgLod( uv, 4.0 ) ), 0.3 + 0.3 * swell );
    vec3  col = table;
    float S = 2.2 + 2.0 * clamp( marbleP, 0.0, 1.0 );
    float T = 0.1 * sceneTime + 0.7 * audioAdvance;
    vec2  g = p * S;
    vec2  gi = floor( g );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            if ( h > 0.6 )
                continue;
            vec2  dir = normalize( hash22( id + 3.0 ) - 0.5 + 1e-3 );
            float roll = T * ( 0.5 + 0.5 * h );
            vec2  c = id + 0.5 + 0.3 * dir * sin( roll ); // rolls back and forth within its cell
            float R = ( 0.26 + 0.1 * clamp( audioSpread, 0.0, 1.0 ) ) * ( 0.7 + 0.4 * hash21( id + 5.0 ) );
            vec2  d = ( g - c ) / R;
            float r = length( d );
            // Soft contact shadow / reflection beneath.
            col *= 1.0 - 0.35 * smoothstep( 1.4, 0.9, length( d - vec2( 0.15, -0.25 ) ) );
            if ( r > 1.0 )
                continue;
            vec3 n = vec3( d, sqrt( max( 0.0, 1.0 - r * r ) ) );
            // Inside: refraction flips and magnifies the table behind.
            vec2 refr = uv - d * R / S * 0.8;
            vec3 behind = mix( table, table * ( 0.6 + 0.6 * imgLod( refr, 3.0 ) ), 0.5 ) * 1.2;
            // The coloured ribbon: a twisted band in the marble's rotating frame.
            vec3  v = n;
            float ang = roll * 3.0 * ( 0.5 + h );
            v.xz = rot2( ang * dir.x ) * v.xz;
            v.yz = rot2( ang * dir.y ) * v.yz;
            float twist = ( 1.0 + 2.0 * rough ) * v.y;
            float band = abs( sin( atan( v.z, v.x ) * 2.0 + twist * 3.0 ) );
            float rw = 0.15 + 0.3 * clamp( ribbonP, 0.0, 1.0 );
            float ribbon = smoothstep( rw, rw * 0.6, band ) * smoothstep( 0.0, 0.4, 1.0 - abs( v.y ) );
            vec3  rc = mix( hsv2rgb( vec3( fract( h * 3.0 + hueP * 0.159 ), 0.8, 0.95 ) ),
                            glowColour( imgLod( hash22( id ), 3.0 ), id, hueP * 0.159 ),
                            clamp( photoP, 0.0, 1.0 ) * 0.7 );
            vec3  m = mix( behind, rc, ribbon * 0.85 );
            // Glass: fresnel edge, highlight.
            float fres = pow( 1.0 - n.z, 3.0 );
            m = mix( m, table * 1.5 + 0.1, fres * 0.6 );
            m += vec3( 1.0 ) * pow( max( dot( n, normalize( vec3( -0.4, 0.5, 0.8 ) ) ), 0.0 ), 60.0 )
                 * ( 0.8 + 1.5 * kick );
            float edge = smoothstep( 1.0, 0.95, r );
            col = mix( col, m, edge );
        }
    finish( col );
}
