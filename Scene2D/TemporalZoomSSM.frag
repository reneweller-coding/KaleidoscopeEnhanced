#version 330 core
/*****************************************************************************\
 *                              TemporalZoomSSM.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEMPORAL ZOOM: the song zooms into itself.
 *
 *  The self-similarity matrix (texSSM) is drawn as a square field, and the picture is a nest of that field at time
 *  scales that shrink by four -- the whole ring, a quarter of it, a sixteenth -- so the block structure of
 *  sections, the lattice of phrases and the fine grid of beats are all the same picture at different depths.  The
 *  zoom runs through those scales on the scene clock; because the matrix's structure repeats across scales (music
 *  is self-similar in time), the nest is what keeps the zoom from ever ending. A returning section warms the field;
 *  the kick lights the diagonal.
 *
 *  Audio Reactivity:
 *    texSSM            -> the picture (the whole point)
 *    sceneAdvance      -> the zoom (continuous, periodic in one scale step)
 *    audioSectionKnown -> warmth (light)
 *    audioKick         -> the diagonal (now) flashes (light)
 *    audioLevel        -> brightness
 *
 *  Per-activation variety: zoomP (rate), tiltP (view angle), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texSSM;        ///< Self-similarity matrix of the recent music (how alike two moments are).
uniform float     ssmHead;       ///< Write position of the self-similarity ring texSSM, 0..1.
uniform float     ssmFill;       ///< How full the self-similarity ring texSSM is, 0..1.
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSectionKnown; ///< 1 if the current section was recognised (it came back), 0 if it is new.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float zoomP; ///< Zoom knob, 0..1.
uniform float tiltP; ///< Tilt knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Similarity of the moments a and b ago (0 = now, 1 = the whole ring back).
 *
 * @param a  One history position, 0 = now .. 1 = oldest. (in)
 * @param b  The other. (in)
 *
 * @return
 *   Their similarity, 0..1.
 **/
float ssm( float a, float b )
{
    return texture( texSSM, vec2( ssmHead - a, ssmHead - b ) ).r;
}

/**  Inferno-like heat ramp: black -> purple -> orange -> pale yellow.
 *
 * @param x  The value, 0..1. (in)
 *
 * @return
 *   The colour (RGB).
 *
 * A matrix reads at a glance in a heat map; the photo palette made it a purple wash (catalogue review 29.09.2026).
 **/
vec3 heat( float x )
{
    x = clamp( x, 0.0, 1.0 );
    vec3 c = mix( vec3( 0.0, 0.0, 0.02 ), vec3( 0.35, 0.05, 0.45 ), smoothstep( 0.0, 0.3, x ) );
    c = mix( c, vec3( 0.85, 0.25, 0.2 ), smoothstep( 0.25, 0.6, x ) );
    c = mix( c, vec3( 1.0, 0.7, 0.15 ), smoothstep( 0.55, 0.85, x ) );
    c = mix( c, vec3( 1.0, 1.0, 0.75 ), smoothstep( 0.85, 1.0, x ) );
    return c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float       hue = ( hueP > 0.001 ) ? hueP : 0.0;
    const float L = 1.3862944; // ln 4: one scale step
    float       zoom = sceneAdvance * 0.16 * ( zoomP > 0.05 ? zoomP : 1.0 ) + sceneTime * 0.03;
    float       zf = mod( zoom, L );
    float       fill = max( ssmFill, 0.15 );

    // A slight perspective tilt so the field reads as a floor receding.
    float tilt = 0.15 + 0.25 * clamp( tiltP, 0.0, 1.0 );
    vec2  q = vec2( p.x, p.y );
    float persp = 1.0 / ( 1.0 + tilt * ( q.y + 0.6 ) );
    q *= persp;

    // The nest: the field at scale s_k = fill * 4^-k, anchored at "now" (the
    // ring head = the corner), zoomed by exp(zf).  Layer k covers the square
    // [0, s_k] of ages; layers fade in and out with their apparent size.
    vec3  col = vec3( 0.0 );
    float wsum = 0.0;
    // (everything of a layer follows from its size on the screen, so that the round ends as it began)
    for ( int k = -2; k <= 1; ++k )
    {
        float ls = zf + float( k ) * L;              // log apparent scale
        float S = 0.9 * exp( ls );                   // apparent half-size on screen of this layer's square
        vec2  uvk = ( q + vec2( S ) ) / ( 2.0 * S ); // 0..1 across the layer's square
        float inside = step( 0.0, uvk.x ) * step( uvk.x, 1.0 ) * step( 0.0, uvk.y ) * step( uvk.y, 1.0 );
        float span = fill * min( exp( -ls ), 4.0 ) * 0.25; // the larger it is, the shorter the time it spans
        float age_a = uvk.x * span;
        float age_b = uvk.y * span;
        float sim = ssm( age_a, age_b );
        float w = clamp( 1.0 - abs( ls ) / ( 1.5 * L ), 0.0, 1.0 ) * inside;
        float sim_a = smoothstep( 0.15, 0.95, sim );
        vec3  layer_col = mix( heat( sim_a ),
                               heat( sim_a ) * imgPalette( hue * 0.159 + 0.15 + 0.2 * ( ls / L + 1.0 ) ) * 1.8, 0.15 )
                          * 1.3;
        // Each cell a soft tile: the matrix as a glowing mosaic.
        vec2 tf = abs( fract( uvk * 32.0 ) - 0.5 );
        layer_col *= 0.75 + 0.25 * smoothstep( 0.5, 0.3, max( tf.x, tf.y ) );
        // Grid lines of the layer's own beat lattice.
        float grid = exp( -min( fract( uvk.x * 8.0 ), 1.0 - fract( uvk.x * 8.0 ) ) * 30.0 )
                     + exp( -min( fract( uvk.y * 8.0 ), 1.0 - fract( uvk.y * 8.0 ) ) * 30.0 );
        layer_col += vec3( 0.6, 0.7, 1.0 ) * grid * 0.06;
        // The diagonal is "now against now": a bright line, flashing on the kick.
        float diag = exp( -abs( uvk.x - uvk.y ) * 40.0 );
        layer_col += vec3( 0.5, 0.95, 1.0 ) * diag * ( 0.3 + 0.9 * audioKick );
        col += layer_col * w;
        wsum += w;
    }
    col /= max( wsum, 1e-3 );
    col = mix( col, col * imgPalette( hue * 0.159 + 0.05 ) * 2.0, 0.4 * clamp( audioSectionKnown, 0.0, 1.0 ) );
    col += vec3( 0.03, 0.02, 0.06 ) + vec3( 0.2, 0.08, 0.3 ) * exp( -length( p ) * 2.5 ) * 0.3;
    col *= ( 0.7 + 0.5 * audioLevel ) * ( 0.85 + 0.35 * audioSwell );
    col *= 1.0 - 0.4 * smoothstep( 0.7, 1.15, length( p ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
