#version 330 core
/*****************************************************************************\
 *                              Fluid.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Displays the GPU fluid field (FluidSim.frag, bound as texFluid on unit 8): the source image as INK swirling
 *  through an incompressible curl-noise flow.
 *
 *  The field can be folded into an n-segment kaleidoscopic mandala per activation, gets a gentle sharpen so the ink
 *  filaments stay crisp at screen resolution, and the usual audio grades: beats brighten, the swell looms,
 *  centroid/valence set the mood, the bar phase sweeps the hue. If the simulation is unavailable, texFluid reads 0
 *  -> falls back to the plain (dimmed) image so the effect never shows black.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texFluid;      ///< dye state from FluidSim.frag
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;    ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioBeat;     ///< Beat envelope, 0..1.
uniform float audioOnset;    ///< Onset envelope (any instrument), 0..1.
uniform float audioLevel;    ///< Overall loudness, 0..1.
uniform float audioSwell;    ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBarPhase; ///< Position within the current bar, 0..1.
uniform float audioCentroid; ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;  ///< Mood valence: 0 dark .. 1 bright.

// Per-activation variety (re-rolled each activation; 0 = default):
uniform int   sidesP;      ///< kaleido fold of the fluid (0/1 -> off; 2..8)
uniform float zoomP;       ///< field zoom (0 -> 1.0; 0.7..1.5)
uniform float fluidDepthP; ///< The photo's depth as a landscape for the fluid, 0..1 (0: off); read by the host for
                           ///< FluidSim.frag.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;

    float zoom_v = ( zoomP <= 0.01 ) ? 1.0 : zoomP;
    // The slow swell looms the whole field gently (loudness -> approach).
    zoom_v /= ( 1.0 + 0.06 * audioSwell );

    // Field coordinate: plain (drifting) or kaleidoscopically folded.
    vec2 suv;
    if ( sidesP >= 2 )
    {
        vec2 cp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        cp = rot( time * 0.012 + audioPhase * 0.05 ) * cp;
        suv = kaleido( cp, float( sidesP ) ) * 0.8 * zoom_v + 0.5;
    }
    else
    {
        suv = ( uv - 0.5 ) * zoom_v + 0.5
              + 0.01 * vec2( sin( audioPhase * 0.20 ), cos( audioPhase * 0.16 ) );
    }

    vec3 dye = texture( texFluid, suv ).rgb;

    // Gentle unsharp mask keeps the ink filaments crisp at screen res.
    vec2 px = 2.0 / resolution;
    vec3 blur = ( texture( texFluid, suv + vec2( px.x, 0.0 ) ).rgb
                  + texture( texFluid, suv - vec2( px.x, 0.0 ) ).rgb
                  + texture( texFluid, suv + vec2( 0.0, px.y ) ).rgb
                  + texture( texFluid, suv - vec2( 0.0, px.y ) ).rgb )
                * 0.25;
    dye += ( dye - blur ) * 1.2;

    // Fallback: if the sim is dark/unavailable, the image shows through dimly.
    vec3 base = img( uv ) * 0.25;
    vec3 col = max( dye * 1.35, base );

    // (03.12.2026: the drums' and the drop's gain of the whole frame at 40 % -- the recheck of the catalogue bench)
    col *= 1.0 + 0.14 * audioBeat + 0.08 * audioOnset;

    // Mood grade + per-bar hue sweep (continuous at the wrap).
    col *= mix( vec3( 0.78, 0.88, 1.15 ), vec3( 1.22, 1.02, 0.78 ), audioCentroid );
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = mix( vec3( lum ), col, 0.6 + 0.6 * audioValence );
    col = hueRot( col, 0.30 * sin( audioBarPhase * 2.0 * Pi ) );

    col *= 0.95 + 0.40 * audioLevel;
    col *= 1.0 - 0.20 * dot( uv - 0.5, uv - 0.5 ) * 4.0; // soft vignette

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
