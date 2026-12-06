#version 330 core
/*****************************************************************************\
 *                              TextureSequinField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SEQUIN FIELD: a wall of sequins that shows the photograph -- thousands of small round metal discs in
 *  overlapping rows like fish scales, each tinted with the colour of the photo at its place, and waves run across
 *  the wall that tip the sequins over: where a wave passes they flip from the photo's colour to their bright
 *  metallic backs and catch the light in a sweep of glints.
 *
 *  Several waves cross at once, curving and interfering; the wall is endless and mirrors without seams.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the waves travel (integrated, jump-free)
 *    audioSpread     -> wave length: a wide spectrum makes more, shorter waves
 *    audioMode       -> the metallic backs: silver in minor, gold in major (slow blend)
 *    audioRoughness  -> the sequins shimmer out of step
 *    audioKick       -> the glints flare (light)
 *    audioSwell      -> how far the sequins tip (slow)
 *
 *  Knobs: sizeP (sequin size), wavesP (how many wave sources), photoP
 *  (how much of the photo shows), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioHigh;      ///< High band level, 0..1.

uniform float sizeP;  ///< Size knob, 0..1.
uniform float wavesP; ///< Waves knob: how many wave sources, 0..1.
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

float gT; ///< The chain's (or scene's) time this frame.

/**  The tip angle of a sequin at position q (-1..1: front .. back).
 *
 * @param q   The point. (in)
 * @param nW  Number of waves (up to 4). (in)
 * @param wl  Wavelength. (in)
 *
 * @return
 *   The tip, -1 (front) .. 1 (back).
 **/
float tipAt( vec2 q, int nW, float wl )
{
    float s = 0.0;
    for ( int k = 0; k < 4; ++k )
    {
        if ( k >= nW )
            break;
        float fk = float( k );
        vec2  src = vec2( sin( fk * 2.1 + 0.3 ) * 1.2, cos( fk * 1.7 ) * 0.8 );
        float d = length( q - src );
        s += sin( d * wl - gT * ( 1.0 + 0.2 * fk ) + fk * 1.3 );
    }
    return s / float( nW );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float kick = clamp( audioKick, 0.0, 1.0 );
    float px = 1.0 / resolution.y;
    gT = 0.6 * sceneTime + 4.0 * audioAdvance;
    int   nW = 2 + int( clamp( wavesP, 0.0, 1.0 ) * 2.99 );
    float wl = 7.0 + 8.0 * clamp( audioSpread, 0.0, 1.0 );

    // Sequins in offset rows; each overlaps the row below like scales.
    float cs = 0.028 + 0.03 * clamp( sizeP, 0.0, 1.0 );
    vec3  col = vec3( 0.02 );
    float covered = 0.0;
    vec3  back = mix( vec3( 0.85, 0.88, 0.95 ), vec3( 1.0, 0.8, 0.45 ), clamp( audioMode, 0.0, 1.0 ) );
    for ( int r = 1; r >= -1; --r )
    {
        float row = floor( p.y / ( cs * 0.8 ) ) + float( r );
        float off = 0.5 * mod( row, 2.0 );
        float cx = floor( p.x / cs - off ) + 0.5 + off;
        for ( int k = -1; k <= 1; ++k )
        {
            vec2  c = vec2( ( cx + float( k ) ) * cs, ( row + 0.5 ) * cs * 0.8 );
            vec2  d = p - c;
            float rad = cs * 0.62;
            float dist = length( d );
            if ( dist > rad )
                continue;
            // Tip: the wave field at the sequin's centre, plus a little private shimmer.
            float t = tipAt( c, nW, wl )
                      + 0.25 * clamp( audioRoughness, 0.0, 1.0 ) * sin( sceneTime * 3.0 + hash21( c * 91.0 ) * 30.0 );
            float flip = smoothstep( -0.3, 0.3, t * ( 0.6 + 0.6 * swell ) );
            // Front: the photo's colour at this sequin (averaged over the disc).
            vec3 ph = imgLod( c * 0.9 + 0.5 + vec2( 0.004, 0.0 ) * sceneTime, 3.0 );
            vec3 front = mix( ph, glowColour( ph, c * 1.4, hueP * 0.159 ) * ( 0.4 + 0.8 * luma( ph ) ), 0.5 )
                         * mix( 0.6, 1.4, clamp( photoP, 0.0, 1.0 ) );
            // A disc tilting: its normal leans with the flip; specular sweep.
            float tilt = ( flip - 0.5 ) * 1.6;
            vec2  jit = ( hash22( c * 97.0 ) - 0.5 ) * 0.5; // every sequin hangs a little differently
            vec3  n = normalize( vec3( d / rad * 0.25 + jit + vec2( 0.0, tilt ), 1.0 ) );
            vec3  L = normalize( vec3( -0.4, 0.6, 1.0 ) );
            float spec = pow( max( dot( reflect( -L, n ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 18.0 );
            // Metallic back: mirrors a bright, coloured room (the photo's glow).
            vec3 env = glowColour( imgLod( n.xy * 0.4 + 0.5, 5.0 ), n.xy * 2.0, hueP * 0.159 + 0.3 );
            vec3 metal = back * ( 0.35 + 0.9 * env * ( 0.5 + 0.5 * n.y ) ) + back * spec * 1.6;
            vec3 face = mix( front * ( 1.0 + 0.4 * spec ), metal, flip );
            face += vec3( 1.0 ) * spec * ( 0.3 + 1.2 * kick ) * ( 0.3 + 0.7 * flip );
            // The hole in the middle and the edge shadow from the sequin above.
            face *= smoothstep( 0.08, 0.14, dist / rad );
            face *= 0.7 + 0.3 * smoothstep( -0.2, 0.6, d.y / rad );
            float aa = px * 1.5;
            float cov = smoothstep( rad + aa, rad - aa, dist ) * ( 1.0 - covered );
            col = mix( col, face, cov );
            covered = max( covered, cov );
        }
    }
    finish( col );
}
