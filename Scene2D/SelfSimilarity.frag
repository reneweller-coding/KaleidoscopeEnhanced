#version 330 core
/*****************************************************************************\
 *                              SelfSimilarity.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The SONG'S STRUCTURE as the image: the host maintains a self-similarity matrix (SSM recurrence plot) over ~90 s
 *  of feature history (chroma + spectral shape, "texSSM" unit 10) — the classic MIR structure view.
 *
 *  A returning chorus paints bright DIAGONAL STRIPES, a new section cuts a dark CHECKERBOARD edge, a repeating loop
 *  becomes a fine grid.  Rendered here as a living ornament:
 *
 *    * the ring is unwrapped with ssmHead so "now" always sits at the top-
 *      right corner and history flows away along the diagonal;
 *    * bright similarity cells are stained with a drifting crop of the
 *      IMAGE, dark cells stay near-black — the picture lives INSIDE the
 *      song's structure;
 *    * an optional kaleido fold turns the matrix into a radial mandala
 *      whose spokes ARE the piece's repetitions;
 *    * the main diagonal ("now vs now") carries a beat-pulsing light.
 *  Before ~90 s of history the unfilled region reads as calm darkness and
 *  the picture grows with the song — intentional dramaturgy, not a bug.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texSSM;        ///< 256x256 similarity bytes (ring in both axes)
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float ssmHead;        ///< ring head as 0..1 texture coordinate
uniform float ssmFill;        ///< 0..1 how much history exists yet
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioLevel;     ///< Overall loudness, 0..1.

// Per-activation variety:
uniform int   sidesP; ///< kaleido fold (0/1 off; 2..8)
uniform float zoomP;  ///< matrix zoom (0 -> 1.0; 0.7..1.6)

const float Pi = 3.14159265358979; ///< Pi.

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
}
/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
}
/**  A colour of the photo along a slowly wandering arc (palette lookup).
 *
 * @param x  Position along the arc (radians). (in)
 *
 * @return
 *   The photo's colour there (RGB).
 **/
vec3 imgPal( float x )
{
    vec2 cc = vec2( 0.5 )
              + 0.30 * vec2( cos( time * 0.041 + audioPhase * 0.10 ), sin( time * 0.029 + audioPhase * 0.08 ) );
    return img( 1.0 - abs( fract( 0.5 * ( cc + 0.22 * vec2( cos( x ), sin( x * 1.37 ) ) ) ) * 2.0 - 1.0 ) );
}
/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}
/**  Kaleidoscope fold of the coordinate with the given mirrors.
 *
 * @param p      The coordinate (centred). (in)
 * @param sides  Number of mirrors. (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 kaleido( vec2 p, float sides )
{
    float a = atan( p.y, p.x );
    float r = length( p );
    float seg = Pi / sides;
    a = mod( a + Pi, 2.0 * seg ) - seg;
    a = abs( a );
    return vec2( cos( a ), sin( a ) ) * r;
}

/**  Sample the matrix in HISTORY coordinates: h = 0 is the oldest stored moment, h = 1 is now.
 *
 * @param h  History coordinates (0 oldest .. 1 now on both axes). (in)
 *
 * @return
 *   Their similarity, 0..1.
 *
 * The ring texture repeats, so head-unwrapping is a simple add (wrap mode GL_REPEAT does the mod).
 **/
float ssm( vec2 h )
{
    return texture( texSSM, h + vec2( ssmHead ) ).r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = gl_FragCoord.xy / resolution;
    float zoom_v = ( zoomP <= 0.01 ) ? 1.0 : zoomP;

    // Matrix coordinates: either the flat scrolling plot or a kaleido fold.
    vec2 h;
    if ( sidesP >= 2 )
    {
        vec2 cp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        cp = rot( time * 0.012 + audioPhase * 0.04 ) * cp;
        h = kaleido( cp, float( sidesP ) ) * 0.75 * zoom_v;
    }
    else
    {
        h = ( uv - 0.5 ) * zoom_v + 0.5;
    }

    // s: similarity of moment h.x with moment h.y.
    float s = ssm( h );

    // Multi-scale accent: a coarser sample adds the big section blocks on
    // top of the fine repetition stripes.
    float s_big = ssm( floor( h * 32.0 ) / 32.0 + 1.0 / 64.0 );
    float v = s * 0.75 + s_big * 0.45;

    // Diagonal "now" beam: cells comparing a moment with itself.
    float d_diag = abs( fract( h.x - h.y + 0.5 ) - 0.5 ); // 0 on the diagonal
    float diag = exp( -d_diag * 70.0 ) * ( 0.35 + 0.8 * audioBeat );

    // Stain the structure with the image; keep dissimilar cells near-black.
    // Bounded hue nudge.  audioChromaHue * 0.6 is a 0..3.8 rad sweep, which
    // takes a photo colour right around the wheel and drives channels negative
    // on the way -- and a clipped negative channel IS a fully saturated pixel,
    // which is what the scan flagged.  The house model nudges around the
    // scene's own hue instead of sweeping through every hue there is.
    vec3 stain = imgPal( v * 4.0 + h.x * 2.0 ) * 1.5;
    stain = hueRot( stain, 0.22 * sin( audioChromaHue ) );
    vec3 col = stain * pow( v, 1.35 ) * ( 0.85 + 0.5 * audioSwell );

    // Bright stripe cores glow, but stay below burn-out so uniformly
    // self-similar passages (loops) keep their fine grid readable.
    col += vec3( 0.9, 0.95, 1.0 ) * pow( v, 4.0 ) * 0.30;

    // The now-beam and a soft vignette of the raw image below everything.
    // Same bounded rotation as the stain: a full-range one turned the warm
    // beam into an arbitrary primary as the key slewed.
    col += hueRot( vec3( 1.0, 0.80, 0.48 ), 0.22 * sin( audioChromaHue ) ) * diag;

    // The picture bed under the matrix.  The unfilled-history darkness this
    // file's header describes is deliberate dramaturgy, but at a flat 0.10 the
    // frame measured luma 0.034 over a quarter-filled picture -- black, not
    // calm.  ssmFill is exactly the signal for this: while there is little
    // history the picture carries the frame, and it recedes to its original
    // whisper as the matrix fills in and takes over.
    col += img( uv ) * ( 0.11 + 0.27 * ( 1.0 - clamp( ssmFill, 0.0, 1.0 ) ) );

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.06 * audioOnset + 0.36 * audioDrop;
    col *= 0.9 + 0.3 * audioLevel;

    // The light above white is kept (block L, 16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( col, 0.0, 3.0 ), 1.0 );
}
