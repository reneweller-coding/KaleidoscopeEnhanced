#version 330 core
/*****************************************************************************\
 *                              TexturePinwheelTiling.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE PINWHEEL TILING: the photograph cut into a rotating pinwheel pattern -- square blocks, each divided into
 *  four triangles spinning around its centre, every triangle holding the same piece of the picture rotated a
 *  quarter turn (p4 symmetry, no mirrors), so the pattern whirls; neighbouring blocks turn in opposite directions,
 *  their windmill blades meshing like gears.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the blades turn (integrated, jump-free)
 *    audioSpread     -> the blade curvature (straight to swirled)
 *    audioKick       -> the blade edges flash (light)
 *    audioMode       -> alternate blades tinted cool (minor) or warm (major)
 *    audioPhase      -> the whole field slowly rotates (integrated)
 *    audioSwell      -> the photo window wanders further (slow)
 *
 *  Knobs: blockP (block size), twirlP (twirl inside the blocks), photoZoomP, hueP.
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

uniform float blockP;     ///< Block knob: block size, 0..1.
uniform float twirlP;     ///< Twirl knob: twirl inside the blocks, 0..1.
uniform float photoZoomP; ///< Photo zoom knob, 0..1.
uniform float hueP;       ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float bs = 0.18 + 0.2 * clamp( blockP, 0.0, 1.0 );
    vec2  q = rot2( 0.01 * sceneTime + 0.1 * audioPhase ) * p / bs;
    vec2  bi = floor( q );
    vec2  l = fract( q ) - 0.5;
    float dir = mod( bi.x + bi.y, 2.0 ) < 0.5 ? 1.0 : -1.0;
    float T = 0.1 * sceneTime + 0.6 * audioAdvance;
    float r = length( l );
    // Twirl: more rotation toward the centre, vanishing at the block edge (continuous across blocks).
    float edge_fade = smoothstep( 0.5, 0.2, max( abs( l.x ), abs( l.y ) ) );
    float tw = dir * ( T + ( 0.5 + 2.0 * clamp( twirlP, 0.0, 1.0 ) ) * ( 1.0 - r * 2.0 ) ) * edge_fade;
    vec2  lr = rot2( tw ) * l;
    // Quarter-turn symmetry: fold into one quadrant by rotation (not mirroring).
    float ang = atan( lr.y, lr.x );
    float qd = floor( ( ang + 3.14159265 ) / 1.5707963 );
    vec2  f = rot2( -( qd * 1.5707963 - 3.14159265 + 0.7853982 ) ) * lr;
    // Blade curvature.
    f.y += ( 0.1 + 0.5 * clamp( audioSpread, 0.0, 1.0 ) ) * f.x * f.x * dir;
    float z = 0.4 + 0.5 * clamp( photoZoomP, 0.0, 1.0 );
    vec2  win = vec2( 0.5 ) + ( 0.2 + 0.15 * swell ) * vec2( sin( 0.013 * sceneTime ), cos( 0.011 * sceneTime ) );
    vec3  ph = imgLod( win + f * z + bi * 0.03, 0.6 );
    // Alternate blades tinted.
    float odd = mod( qd, 2.0 );
    vec3  tint = mix( vec3( 0.75, 0.9, 1.15 ), vec3( 1.15, 0.9, 0.7 ), mode );
    vec3  col = ph * mix( vec3( 1.0 ), tint, odd * 0.5 );
    // Blade edges: where the quadrant changes.
    float aw = abs( fract( ( ang + 3.14159265 ) / 1.5707963 + 0.5 ) - 0.5 ) * 1.5707963 * r;
    float px = fwidth( q.x ) * 1.2;
    vec3  gc = glowColour( ph, bi * 0.1, hueP * 0.159 );
    col += mix( gc, vec3( 1.0 ), 0.4 ) * smoothstep( px * 2.0, 0.0, aw ) * smoothstep( 0.02, 0.08, r )
           * ( 0.3 + 0.9 * kick );
    col *= 0.85 + 0.15 * smoothstep( 0.5, 0.45, max( abs( l.x ), abs( l.y ) ) );
    finish( col );
}
