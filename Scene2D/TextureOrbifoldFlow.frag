#version 330 core
/*****************************************************************************\
 *                              TextureOrbifoldFlow.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE ORBIFOLD FLOW: a kaleidoscope whose mirrors are themselves in motion -- the photograph is folded into a
 *  hexagonal mirror pattern (p6m), but the mirror lattice is bent by a slow flow field, so the mirror walls sway
 *  and curve like water plants, the rosettes stretch and swirl, and the picture inside streams through the folds.
 *
 *  The fold continues endlessly beyond the frame; mirrorable by construction.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the photo streams through the folds (integrated)
 *    audioPhase      -> the lattice rotates (integrated, jump-free)
 *    audioSpread     -> how strongly the flow bends the mirrors
 *    audioMode       -> six-fold (major) or three-fold (minor) rosettes, blended
 *    audioRoughness  -> fine ripples on the mirror walls
 *    audioHigh       -> the mirror walls glint (light)
 *
 *  Knobs: cellP (cell size), bendP (base bending), photoZoomP, hueP.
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
uniform float audioHigh;      ///< High band level, 0..1.

uniform float cellP;      ///< Cell size knob, 0..1.
uniform float bendP;      ///< Bend knob: base bending, 0..1.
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

/**  Folds a point into a hexagonal cell's wedge (n mirrors).
 *
 * @param q     The point. (in)
 * @param n     Number of mirrors (3 or 6). (in)
 * @param seam  Receives the distance to the nearest mirror. (out)
 *
 * @return
 *   The folded point.
 **/
vec2 hexFold( vec2 q, float n, out float seam )
{
    const vec2 s = vec2( 1.0, 1.7320508 );
    vec2       a = mod( q, s ) - s * 0.5;
    vec2       b = mod( q - s * 0.5, s ) - s * 0.5;
    vec2       h = dot( a, a ) < dot( b, b ) ? a : b;
    float      ang = atan( h.y, h.x );
    float      r = length( h );
    float      sec = 3.14159265 / n;
    float      fa = mod( ang, 2.0 * sec );
    fa = abs( fa - sec );
    seam = min( fa, sec - fa ) * r;
    return vec2( cos( fa ), sin( fa ) ) * r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float cell = 0.25 + 0.3 * clamp( cellP, 0.0, 1.0 );
    vec2  q = rot2( 0.01 * sceneTime + 0.2 * audioPhase ) * p / cell;
    // The flow bends the lattice.
    float bend = ( 0.15 + 0.3 * clamp( bendP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  fq = p * 1.3 + vec2( 0.03 * sceneTime, -0.02 * sceneTime );
    q += bend * ( vec2( fbm3( fq ), fbm3( fq + 5.0 ) ) - 0.5 ) * 2.0;
    q += 0.02 * clamp( audioRoughness, 0.0, 1.0 )
         * vec2( sin( q.y * 20.0 + sceneTime ), sin( q.x * 20.0 - sceneTime ) );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float s3, s6;
    vec2  f3 = hexFold( q, 3.0, s3 );
    vec2  f6 = hexFold( q, 6.0, s6 );
    float z = 0.25 + 0.3 * clamp( photoZoomP, 0.0, 1.0 );
    vec2  win = vec2( 0.5 )
                + 0.3
                      * vec2( sin( 0.013 * sceneTime + 0.2 * audioAdvance ),
                              cos( 0.011 * sceneTime + 0.15 * audioAdvance ) );
    vec3  c3 = imgLod( win + f3 * z, 0.3 );
    vec3  c6 = imgLod( win + f6 * z, 0.3 );
    vec3  col = mix( c3, c6, smoothstep( 0.2, 0.8, mode ) );
    float seam = mix( s3, s6, smoothstep( 0.2, 0.8, mode ) );
    float m = luma( imgLod( win, 8.0 ) );
    col = max( ( col - m ) * 1.8 + m, 0.0 );
    float lc = luma( col );
    col = max( mix( vec3( lc ), col, 1.6 ), 0.0 );
    // Radial shading inside each rosette: bright centres, darker rims.
    float rr = length( mix( f3, f6, smoothstep( 0.2, 0.8, mode ) ) );
    col *= 1.45 - 1.0 * smoothstep( 0.15, 0.6, rr );
    vec3 hue_f = hsv2rgb( vec3( fract( hueP * 0.159 + 0.25 * fbm3( fq * 0.5 ) + 0.01 * sceneTime ), 0.8, 1.0 ) );
    col = mix( col, hue_f * lc * 1.8, 0.25 );
    col += vec3( 1.0, 0.97, 0.92 ) * exp( -seam * cell / ( 1.5 / resolution.y * 2.0 ) ) * ( 0.05 + 0.3 * hi );
    finish( col * 1.05 );
}
