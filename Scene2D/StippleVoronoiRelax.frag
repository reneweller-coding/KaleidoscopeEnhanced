#version 330 core
/*****************************************************************************\
 *                              StippleVoronoiRelax.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STIPPLE VORONOI RELAX: weighted Voronoi stippling of the photo -- the dots are denser and larger where the
 *  picture is dark, as in a pen-and-ink stipple, and they relax on the scene clock (each dot drifts on a small
 *  smooth orbit as if Lloyd's iteration were still settling).
 *
 *  The swell swells the dots, the kick lights the dots on the darkest tones, the treble the lightest.  Camera
 *  still.
 *
 *  Audio Reactivity:
 *    sceneAdvance -> relaxation drift (continuous)
 *    audioSwell   -> dot size and brightness (slow)
 *    audioKick    -> dark-tone dots flash (light)
 *    audioHighSlow -> light-tone dots glow (light)
 *
 *  Per-activation variety: densP, inkP (ink colour blend), hueP.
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
uniform float audioHighSlow;  ///< The high band over about a second, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float densP; ///< Density knob, 0..1.
uniform float inkP;  ///< Ink knob: ink colour blend, 0..1.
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

/**  The photo's picture with its light and shade drawn apart and its colours further from grey (the generated scenes'
 * richOf()), about 1 on the mean.
 *
 * @param uv   The coordinate, 0..1. (in)
 * @param lod  The mip level: 0 full detail, ~4 broad fields. (in)
 *
 * @return
 *   The colour.
 **/
vec3 richOf( vec2 uv, float lod )
{
    uv = 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
    vec3  c = mix( textureLod( tex1, uv, lod ).rgb, textureLod( tex0, uv, lod ).rgb, interpolation );
    vec3  m = mix( textureLod( tex1, vec2( 0.5 ), 9.0 ).rgb, textureLod( tex0, vec2( 0.5 ), 9.0 ).rgb, interpolation );
    vec3  w = vec3( 0.299, 0.587, 0.114 );
    float l = max( dot( c, w ), 0.004 ), x = log2( l / max( dot( m, w ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( dot( c, w ) ), c, 1.4 ), 0.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );
    vec2  uv = gl_FragCoord.xy / resolution;

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float base = 17.0 + 13.0 * clamp( densP, 0.0, 1.0 );
    // A fixed net of dots: scaled by the swell (0.8 + 0.5), the net of up to two hundred dots a unit moved the dots
    // at the frame's edge by whole cells for a small change of the swell -- a jump on the catalogue bench with the
    // event piece (04.12.2026).  The swell swells the dots instead.
    float dens = base;
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float ink_mix = clamp( inkP, 0.0, 1.0 );
    float clock = sceneAdvance * 0.4 + sceneTime * 0.08;

    // Paper: warm white with the photo very faint.
    vec3 paper = vec3( 0.94, 0.91, 0.84 );
    // ... since 28.12.2026 in broad fields of the photo's colours, and the dots in the colour of their place: brown
    // ink on cream was one grey from edge to edge.
    paper = mix( paper, richOf( uv, 4.5 ), 0.75 );
    vec3 col = paper;
    vec3 ink = mix( vec3( 0.08, 0.06, 0.05 ), imgPalette( hue * 0.159 + 0.6 ) * 0.5, ink_mix * 0.6 );

    // Three dot layers of increasing density; a dot exists where the local
    // darkness exceeds the layer's threshold (so dark = more dots), sized
    // by the darkness, jittered, and drifting on small orbits (relaxation).
    float dark = 1.0 - dot( img( uv ), vec3( 0.299, 0.587, 0.114 ) );
    dark = smoothstep( 0.05, 0.95, dark );
    float kick_lit = audioKick * smoothstep( 0.6, 0.9, dark );
    float hi_lit = clamp( audioHighSlow * 2.0, 0.0, 1.0 ) * smoothstep( 0.4, 0.1, dark );
    for ( int layer = 0; layer < 3; ++layer )
    {
        float fl = float( layer );
        float sc = dens * ( 1.0 + 0.7 * fl );
        vec2  gu = p * sc + fl * 13.0;
        vec2  cell = floor( gu );
        vec2  f = fract( gu ) - 0.5;
        vec2  jit = vec2( hash21( cell + 3.1 ), hash21( cell + 7.7 ) ) - 0.5;
        vec2  orbit = 0.12
                      * vec2( sin( clock * ( 0.7 + hash21( cell + 2.2 ) ) + hash21( cell ) * 6.28 ),
                              cos( clock * ( 0.6 + hash21( cell + 4.4 ) ) + hash21( cell + 1.0 ) * 6.28 ) );
        vec2  centre = ( cell + 0.5 + jit * 0.6 + orbit ) / sc;
        vec2  cuv = centre * vec2( 1.0 / aspect, 1.0 ) + 0.5;
        float cdark = 1.0 - dot( richOf( cuv, 3.4 ), vec3( 0.299, 0.587, 0.114 ) );
        cdark = smoothstep( 0.05, 0.95, cdark );
        float threshold = 0.15 + 0.3 * fl;
        float present = smoothstep( threshold - 0.05, threshold + 0.05, cdark );
        float r = ( 0.16 + 0.26 * cdark ) * ( 1.0 - 0.15 * fl ) * ( 0.9 + 0.2 * swell );
        float d = length( f + 0.0 - ( jit * 0.6 + orbit ) );
        float dot_ = smoothstep( r, r * 0.6, d ) * present;
        vec3  dot_col = mix( ink, richOf( cuv, 1.5 ) * 0.4, 0.7 );
        dot_col = mix( dot_col, imgPalette( hue * 0.159 + 0.9 ) * 1.5, kick_lit * 0.3 );
        dot_col = mix( dot_col, vec3( 1.0, 0.95, 0.8 ), hi_lit * 0.25 );
        col = mix( col, dot_col, dot_ );
    }
    // Paper grain (static) and vignette.
    col *= 0.96 + 0.04 * hash21( floor( gl_FragCoord.xy * 0.5 ) );
    col *= 0.9 + 0.1 * ( 1.0 - length( p ) * 0.6 );
    col *= 0.85 + 0.3 * swell; // (0.75 + 0.5 times the level until 04.12.2026)

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
