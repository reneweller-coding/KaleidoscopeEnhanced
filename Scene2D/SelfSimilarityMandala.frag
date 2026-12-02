#version 330 core
/*****************************************************************************\
 *                              SelfSimilarityMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SELF-SIMILARITY MANDALA: the song's memory of itself as a mandala.
 *
 *  The self-similarity matrix (texSSM) holds how much every moment of the last stretch resembles every other.  Here
 *  the row "now against the past" is wrapped into rings -- the centre is now, each ring further out a moment
 *  further back -- and folded n-way into a mandala, so a returning chorus lights whole rings at once and a new
 *  section darkens them.  A second layer draws the full matrix's diagonal bands as petals.  The mandala turns on
 *  the scene clock; everything else is light.
 *
 *  Audio Reactivity:
 *    texSSM        -> the whole picture (the point)
 *    audioSectionKnown -> a returning section warms the mandala (light)
 *    sceneAdvance  -> rotation (continuous)
 *    audioKick     -> the centre flashes (light)
 *    audioLevel    -> brightness
 *
 *  Per-activation variety: sidesP (fold count), spanP (how much history), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texSSM;        ///< self-similarity matrix ring, unit 10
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

uniform float sidesP; ///< Sides knob: fold count, 6..10.
uniform float spanP;  ///< Span knob: how much history, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  Similarity between the moment `a` ago and the moment `b` ago (0 = now).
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float n = floor( ( sidesP > 1.5 ? sidesP : 8.0 ) + 0.5 );
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float span = ( 0.3 + 0.6 * clamp( spanP, 0.0, 1.0 ) ) * max( ssmFill, 0.05 );

    float r = length( p );
    float a = atan( p.y, p.x ) + sceneAdvance * 0.08;
    float sector = 6.2831853 / n;
    float loc = mod( a, sector );
    float mir = abs( loc - sector * 0.5 ) / ( sector * 0.5 ); // 0..1 across the wedge

    // Ring layer: now against the past, radius = age.
    float age = clamp( r / 0.9, 0.0, 1.0 ) * span;
    float sim_now = ssm( 0.0, age );
    // Petal layer: similarity between two past moments picked by the wedge
    // position -- the matrix's diagonal bands become petals.
    float age_b = clamp( mir, 0.0, 1.0 ) * span;
    float sim_pair = ssm( age, age_b );

    vec3  ring_col = imgPalette( hue * 0.159 + 0.15 + 0.5 * age / max( span, 1e-3 ) );
    vec3  petal_col = imgPalette( hue * 0.159 + 0.6 );
    float ring = pow( clamp( sim_now, 0.0, 1.0 ), 2.0 );
    float petal = pow( clamp( sim_pair, 0.0, 1.0 ), 3.0 );
    // Ring stripes so the ages read as rings.
    float stripes = 0.6 + 0.4 * pow( 0.5 + 0.5 * cos( age * 90.0 ), 2.0 );
    vec3  col = ring_col * ring * stripes * 2.0 + petal_col * petal * 1.3;
    // A returning section warms everything (we have been here before).
    col = mix( col, col * imgPalette( hue * 0.159 + 0.05 ) * 2.0, 0.4 * clamp( audioSectionKnown, 0.0, 1.0 ) );
    // Seams and the centre.
    float seam = exp( -min( loc, sector - loc ) * 45.0 ) * 0.2;
    col += imgPalette( hue * 0.159 + 0.9 ) * seam;
    col += imgPalette( hue * 0.159 + 0.95 ) * exp( -r * 12.0 ) * ( 0.4 + 1.5 * audioKick );
    col += imgPalette( hue * 0.159 + 0.4 ) * 0.03; // never black
    col *= ( 0.7 + 0.5 * audioLevel ) * ( 0.85 + 0.35 * audioSwell );
    col *= 1.0 - 0.5 * smoothstep( 0.85, 1.15, r );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
