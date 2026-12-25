#version 330 core
/*****************************************************************************\
 *                              TieDyeFold.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TIE-DYE FOLD: the photo folded radially like a shirt tied for dyeing -- the plane folded into wedges, the dye
 *  soaking in along the folds in rings and spirals.
 *
 *  The dye diffuses on the swell (the wet-in-wet bleeding grows as the music swells and stays), the fold turns
 *  steadily on the scene clock, and the kick brightens the dye fronts.  Camera still.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> fold rotation and dye spiral (continuous)
 *    audioSwell   -> dye diffusion width (slow)
 *    audioKick    -> dye fronts brighten (light)
 *    audioBass    -> dye saturation (light/colour)
 *    audioLevel   -> brightness
 *
 *  Per-activation variety: foldsP, spiralP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float foldsP;  ///< Folds knob, 0..1.
uniform float spiralP; ///< Spiral knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
}

/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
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
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = p * 2.03 + 5.0;
        a *= 0.5;
    }
    return v;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float folds = floor( 5.0 + 7.0 * clamp( foldsP, 0.0, 1.0 ) ); // once per activation
    float spiral = 0.5 + 2.5 * clamp( spiralP, 0.0, 1.0 );
    float rot = sceneAdvance * 0.12 + sceneTime * 0.02;

    // Fold the plane into wedges (a pleat: angle reflected into one sector).
    float r = length( p );
    float a = atan( p.y, p.x ) + rot;
    float sector = 6.2831853 / folds;
    float fa = mod( a, sector );
    fa = min( fa, sector - fa ); // reflect -> the pleat
    vec2 fp = vec2( cos( fa ), sin( fa ) ) * r;
    // Along the pleat, the fabric is wrinkled: distort by noise, slowly.
    vec2 wr = vec2( fbm( fp * 3.0 + sceneAdvance * 0.05 ), fbm( fp * 3.0 + 9.0 - sceneAdvance * 0.04 ) ) - 0.5;
    fp += wr * 0.08;
    // The photo on the folded fabric.
    vec3 fabric = img( 1.0 - abs( fract( 0.5 * ( fp * 0.7 + 0.5 ) ) * 2.0 - 1.0 ) );
    // Dye: rings from the tie points, spiralling, soaked in along the
    // wrinkles; the front width grows with the swell (diffusion).
    float diff = 0.05 + 0.25 * clamp( audioSwell, 0.0, 1.0 );
    float ring_phase = r * 6.0 - fa * spiral + wr.x * 3.0 - sceneAdvance * 0.15;
    float rings = 0.5 + 0.5 * sin( ring_phase * 3.0 );
    float dye = smoothstep( 0.5 - diff, 0.5 + diff, rings );
    // Dye colours: the palette, forced to full saturation with a hue wheel
    // (a grey photo would otherwise give grey dye).
    vec3  wheel_a = 0.5 + 0.5 * cos( 6.2831853 * ( hue * 0.159 + 0.0 + vec3( 0.0, 0.33, 0.66 ) ) );
    vec3  wheel_b = 0.5 + 0.5 * cos( 6.2831853 * ( hue * 0.159 + 0.33 + vec3( 0.0, 0.33, 0.66 ) ) );
    vec3  wheel_c = 0.5 + 0.5 * cos( 6.2831853 * ( hue * 0.159 + 0.66 + vec3( 0.0, 0.33, 0.66 ) ) );
    vec3  dye_a = mix( imgPalette( hue * 0.159 + 0.0 ), wheel_a, 0.6 );
    vec3  dye_b = mix( imgPalette( hue * 0.159 + 0.33 ), wheel_b, 0.6 );
    vec3  dye_c = mix( imgPalette( hue * 0.159 + 0.66 ), wheel_c, 0.6 );
    float band = fract( ring_phase * 0.477 );
    vec3  dye_col = mix( mix( dye_a, dye_b, smoothstep( 0.0, 0.5, band ) ), dye_c, smoothstep( 0.5, 1.0, band ) );
    float sat = 0.6 + 0.6 * clamp( audioBass, 0.0, 1.0 );
    dye_col = mix( vec3( dot( dye_col, vec3( 0.333 ) ) ), dye_col, sat ) * 1.4;
    vec3 col = mix( fabric * 0.9, dye_col * ( 0.4 + 0.6 * fabric ), dye * 0.85 );
    // The dye fronts: where the front runs, a brighter seam on the kick.
    float front = exp( -abs( rings - 0.5 ) / max( diff, 0.02 ) * 2.0 );
    col += dye_col * front * ( 0.1 + 0.5 * audioKick );
    // The fold seams: dark creases at the sector boundaries.
    float seam = exp( -min( fa, sector - fa ) * 40.0 );
    col *= 1.0 - 0.45 * seam;
    // The centre tie: a bright knot.
    col += imgPalette( hue * 0.159 + 0.9 ) * exp( -r * 6.0 ) * 0.5;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
