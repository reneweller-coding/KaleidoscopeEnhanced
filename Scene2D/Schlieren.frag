#version 330 core
/*****************************************************************************\
 *                              Schlieren.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KNIFE-EDGE SCHLIEREN OPTICS over the live GPU fluid: the classic wind-tunnel photography technique, synthesised.
 *
 *  Real schlieren imaging makes invisible density gradients visible — a knife edge in the focal plane converts
 *  refraction-angle into brightness, so pressure waves and convection plumes appear as dramatic light/dark streaks.
 *
 *  Here the "medium" is the engine's curl-noise fluid simulation (texFluid,
 *  unit 8 — declaring it makes the host step the sim automatically).  The
 *  dye field's luminance acts as the density field:
 *    * brightness = 0.5 + k * (gradient · knife-edge direction)  — the
 *      authentic monochrome schlieren look, edge direction slowly turning;
 *    * a RAINBOW-FILTER variant (real labs use a colour filter instead of
 *      the knife edge) tints by gradient DIRECTION;
 *    * the source image is refracted through the flow like looking through
 *      moving hot air.
 *  The photo is continuously injected as dye by the sim, so the flow itself
 *  carries the picture's colours through the optics.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texFluid;      ///< fluid dye state (RGB), sim-stepped by host
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioLevel;     ///< Overall loudness, 0..1.

// Per-activation variety:
uniform int   sidesP;      ///< kaleido fold (0/1 off; 2..8)
uniform float strengthP;   ///< schlieren gain      (0 -> 1.0; 0.6..1.8)
uniform float rainbowP;    ///< 0 knife-edge mono .. 1 colour-filter mode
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

/**  Density of the fluid simulation at a point (luma of its dye).
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The density.
 **/
float dens( vec2 uv )
{
    vec3 d = texture( texFluid, uv ).rgb;
    return dot( d, vec3( 0.299, 0.587, 0.114 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;

    // Field coordinates (optionally kaleido-folded, slowly turning).
    vec2 fuv;
    if ( sidesP >= 2 )
    {
        vec2 cp = ( gl_FragCoord.xy - 0.5 * resolution ) / resolution.y;
        cp = rot( time * 0.014 + audioPhase * 0.05 ) * cp;
        fuv = kaleido( cp, float( sidesP ) ) * 0.8 + 0.5;
    }
    else
        fuv = uv;

    // Smoothed density gradient (the refraction field).
    vec2  px = vec2( 2.0 ) / vec2( 512.0 ); // fluid sim grid is 512^2
    float gx = dens( fuv + vec2( px.x, 0.0 ) ) - dens( fuv - vec2( px.x, 0.0 ) );
    float gy = dens( fuv + vec2( 0.0, px.y ) ) - dens( fuv - vec2( 0.0, px.y ) );
    vec2  grad = vec2( gx, gy );
    float gmag = length( grad );

    float gain = ( ( strengthP <= 0.01 ) ? 1.0 : strengthP )
                 * ( 14.0 + 10.0 * audioSwell + 8.0 * audioBass );

    // ---- Knife-edge channel: gradient projected on a slowly turning edge.
    float edge_ang = time * 0.05 + audioPhase * 0.10;
    vec2  knife = vec2( cos( edge_ang ), sin( edge_ang ) );
    float schlier = 0.5 + dot( grad, knife ) * gain;

    // ---- Rainbow-filter channel: direction -> hue, magnitude -> saturation.
    float dir_ang = atan( grad.y, grad.x );
    vec3  rain = hueRot( vec3( 1.0, 0.25, 0.15 ),
                         dir_ang + audioChromaHue * 6.2831853 * 0.15915 );
    rain *= clamp( gmag * gain * 1.6, 0.0, 1.0 );

    // The photo seen THROUGH the flow (heat-haze refraction).
    vec3 pic = img( 1.0 - abs( fract( 0.5 * ( uv + grad * ( 2.2 + 1.5 * audioSwell ) ) ) * 2.0 - 1.0 ) );

    // Compose: dim refracted picture below, schlieren streaks on top.
    float mono = clamp( schlier, 0.0, 1.0 );
    // Contrast curve around the mid-grey (knife edge sits at 0.5).
    mono = mono * mono * ( 3.0 - 2.0 * mono );
    vec3 knife_col = vec3( mono ) * mix( vec3( 1.0, 0.98, 0.92 ), vec3( 0.85, 0.92, 1.05 ), audioCentroid );

    float rb = clamp( ( rainbowP <= 0.01 ) ? 0.35 : rainbowP, 0.0, 1.0 );
    vec3  optics = mix( knife_col, rain + vec3( 0.18 ), rb );

    vec3 col = pic * ( 0.30 + 0.25 * audioLevel );
    col += optics * ( 0.75 + 0.35 * audioOnset );
    // Strong fronts flash with the music.
    col += hueRot( vec3( 0.9, 0.6, 0.2 ), audioChromaHue )
           * clamp( gmag * gain - 0.6, 0.0, 1.0 ) * ( 0.4 + 1.2 * audioDrop );

    col /= 1.0 + 0.55 * max( col.r, max( col.g, col.b ) ); // over-bright tail (final review)
    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
