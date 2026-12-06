#version 330 core
/*****************************************************************************\
 *                              TextureGlowVines.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GLOW VINES: luminous vines creeping over the dark photograph -- slender stems wind along the picture's
 *  contours, curl into spiral tendrils and sprout glowing leaves in pairs, and pulses of light travel along them
 *  like sap; where the vines cross the photo's bright parts they glow brighter.
 *
 *  The vines sway slowly.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the sap pulses travel (integrated, jump-free)
 *    audioSpread     -> how many vines grow
 *    audioKick       -> the pulses flare (light)
 *    audioHigh       -> the leaf tips sparkle (light)
 *    audioMode       -> colour: cyan-violet in minor, green-gold in major
 *    audioSwell      -> the vines sway (slow)
 *
 *  Knobs: vineP (vine density), leafP (leaves), photoP (photo visibility), hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float vineP;  ///< Vine knob: vine density, 0..1.
uniform float leafP;  ///< Leaf knob: leaves, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  uv = p * 0.7 + 0.5 + vec2( 0.003, 0.002 ) * sceneTime;
    vec3  col = imgLod( uv, 1.0 ) * ( 0.04 + 0.12 * clamp( photoP, 0.0, 1.0 ) );
    vec3  vc = mix( vec3( 0.3, 0.8, 1.0 ), vec3( 0.6, 1.0, 0.3 ), mode );
    vec3  vc2 = mix( vec3( 0.8, 0.4, 1.0 ), vec3( 1.0, 0.8, 0.3 ), mode );
    float T = 0.3 * sceneTime + 2.0 * audioAdvance;
    float n_v = 2.0 + 2.0 * clamp( audioSpread, 0.0, 1.0 ) + 2.0 * clamp( vineP, 0.0, 1.0 );
    for ( int k = 0; k < 6; ++k )
    {
        float fk = float( k );
        float on = smoothstep( fk - 0.5, fk + 0.5, n_v - 0.5 );
        if ( on <= 0.0 )
            break;
        // A vine: an isoline of a field shaped by the photo and noise; sway with time.
        vec2 q = p * ( 1.2 + 0.3 * fk ) + fk * 3.3;
        q += ( 0.05 + 0.1 * swell ) * vec2( sin( 0.2 * sceneTime + q.y * 2.0 ), cos( 0.17 * sceneTime + q.x * 2.0 ) );
        float fld = fbm3( q ) + 0.35 * ( luma( imgLod( uv + fk * 0.13, 4.5 ) ) - 0.5 );
        float e = 0.003;
        vec2  gq = vec2( fbm3( q + vec2( e, 0.0 ) ) - fbm3( q ), fbm3( q + vec2( 0.0, e ) ) - fbm3( q ) ) / e
                   * ( 1.2 + 0.3 * fk );
        float gl = length( gq ) + 1e-3;
        float dpx = abs( fld - 0.5 ) / gl; // distance to the stem (screen units)
        float stem = smoothstep( 0.004, 0.0012, dpx );
        // Arc-length-ish coordinate along the stem: the tangent integrated by
        // a potential orthogonal to the field.
        vec2  tang = vec2( -gq.y, gq.x ) / gl;
        float along = dot( p, tang ) * 12.0 + fbm3( q * 0.5 ) * 8.0;
        float pulse = pow( 0.5 + 0.5 * sin( along * 0.8 - T + fk ), 8.0 );
        float bright = 0.6 + 0.8 * luma( imgLod( uv, 3.0 ) );
        vec3  c = mix( vc, vc2, 0.5 + 0.5 * sin( fk * 1.7 ) );
        c = mix( c, glowColour( imgLod( uv, 5.0 ), q, hueP * 0.159 + fk * 0.1 ), 0.2 );
        col += c * on
               * ( stem * ( 0.35 + ( 1.0 + 1.5 * kick ) * pulse ) * bright
                   + exp( -dpx / 0.02 ) * 0.06 * ( 0.5 + pulse ) );
        // Leaves: paired ellipses off the stem at intervals.
        float lp = 0.2 + 0.5 * clamp( leafP, 0.0, 1.0 );
        float seg = along * 0.5;
        float si = floor( seg );
        float sf = fract( seg ) - 0.5;
        float side = sign( fld - 0.5 );
        float has = step( hash11( si + fk * 13.0 ), lp );
        // Local leaf coords: along the stem (sf) and away from it (dpx).
        vec2 ll = vec2( sf * 2.0 / 0.5 * 0.05, dpx - 0.018 );
        ll = rot2( 0.6 * side ) * ll;
        float leaf = smoothstep( 1.0, 0.7, length( ll / vec2( 0.035, 0.012 ) ) ) * has
                     * smoothstep( 0.03, 0.0, abs( sf ) * 0.1 );
        float tip = pow( max( 0.0, sin( sceneTime * 2.0 + si * 3.0 + fk ) ), 12.0 );
        col += c * on * leaf * ( 0.35 + 0.5 * pulse + 0.8 * hi * tip );
    }
    // x1.25 (17.10.2026): the screen showed 0.044 of full brightness on the average, after the auto
    // exposure -- a few lights in the black.  Aimed at about 0.055: still night, but there is something to see.
    finish( col * 1.25 );
}
