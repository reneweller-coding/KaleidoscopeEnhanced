#version 330 core
/*****************************************************************************\
 *                              ReactionDiffusionKaleidoscope.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  REACTION-DIFFUSION KALEIDOSCOPE: the living Gray-Scott field (texSim: R = A, G = B) folded through an n-way
 *  mirror.
 *
 *  The chemistry never repeats, the mirror makes it ornament: spots become rosettes, worms become interlocking
 *  rings, and every fold seam is a line of symmetry the pattern grows across.  Spectral change "cooks" the field --
 *  a new layer entering the mix reads as the pattern boiling over.
 *
 *  Audio Reactivity:
 *    texSim         -> the motif
 *    audioFlux      -> how hard the field is contrasted (boiling)
 *    audioBeat      -> body brightness (light only, V7d)
 *    audioLevel     -> body brightness (light, at most 20 %)
 *    audioSwell     -> zoom into the field on builds (slow, +-6 %)
 *    sceneAdvance   -> mirror rotation, continuous
 *    audioKick      -> a light pulse from the centre
 *
 *  Per-activation variety: sidesP (fold count 4..10), zoomP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform sampler2D texSim;        ///< reaction-diffusion state (R = A, G = B), unit 7
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioBeat;        ///< decaying envelope, safe as a rate/zoom, never as a step
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioFlux;        ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

uniform float sidesP; ///< Sides knob: fold count 4..10.
uniform float zoomP;  ///< Zoom knob, 0..1.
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

/**  Kaleidoscope fold of a centred coordinate.
 *
 * @param p    The coordinate. (in)
 * @param n    Number of sectors. (in)
 * @param rot  Turn (radians). (in)
 *
 * @return
 *   The folded coordinate.
 **/
vec2 fold( vec2 p, float n, float rot )
{
    float a = atan( p.y, p.x ) + rot;
    float sector = 6.2831853 / n;
    a = mod( a, sector );
    a = abs( a - sector * 0.5 );
    return length( p ) * vec2( cos( a ), sin( a ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    // Fold count fixed per activation (a live change is a jump); the beat
    // breathes the zoom instead -- an envelope, continuous.
    float n = floor( ( sidesP > 1.5 ? sidesP : 6.0 ) + 0.5 );
    // (the swell's zoom at +-6 % since 04.12.2026: at +-20 % the swell's rise of 0.09 in a third of a second on a hit
    // of the event piece zoomed the fine worms by 3 % -- ten pixels at the rim within eight frames, 5 jumps 6.5 on
    // the catalogue bench at 1.7 and 20.4 s, both on such a hit (level 0.46 -> 0.64, swell 0.11 -> 0.20))
    float zoom = ( zoomP > 0.05 ? zoomP : 1.0 ) * mix( 1.06, 0.94, clamp( audioSwell, 0.0, 1.0 ) ); // zoom on the slow
                                                                                                    // swell only (V7d)
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;

    vec2 q = fold( p, n, sceneAdvance * 0.2 );
    // Map the sector into the field; the field wraps, so the zoom is endless.
    vec2 suv = q * zoom * 0.9 + vec2( 0.5 ) + sceneAdvance * 0.01;

    // B concentration with a little edge detection: the worms get outlines.
    vec2  px = 1.0 / vec2( 512.0 );
    float b = texture( texSim, suv ).g;
    float bx = texture( texSim, suv + vec2( px.x * 2.0, 0.0 ) ).g - texture( texSim, suv - vec2( px.x * 2.0, 0.0 ) ).g;
    float by = texture( texSim, suv + vec2( 0.0, px.y * 2.0 ) ).g - texture( texSim, suv - vec2( 0.0, px.y * 2.0 ) ).g;
    float edge = length( vec2( bx, by ) ) * 4.0;
    float a = texture( texSim, suv ).r;

    // Boiling: spectral change contrasts the field harder.
    // (the reaction's pace on the swell: on the spectral flux the whole pattern boiled up and settled with every
    // note -- 54 flicker frames on the catalogue bench, 03.12.2026)
    float boil = 0.8 + 2.2 * clamp( audioSwell, 0.0, 1.0 );
    float body = smoothstep( 0.12, 0.45, b * boil );

    // Colour: body from one palette position, membrane (edge) from another,
    // the A-substrate as a dim wash behind.
    vec3 body_col = imgPalette( hue * 0.159 + 0.15 + 0.2 * b );
    vec3 edge_col = imgPalette( hue * 0.159 + 0.65 ) * 1.5;
    vec3 wash = imgPalette( hue * 0.159 + 0.4 ) * 0.12 * a;
    // (03.12.2026: the beat's light at 40 %, the catalogue bench)
    // (the fast level at 20 % since 04.12.2026: 0.7 + 0.5 level lit the whole body by up to 70 % with every loud
    // moment, +10 % within two frames on the hits of the event piece)
    vec3 col = wash + body_col * body * ( 0.7 + 0.14 * audioLevel + 0.12 * audioBeat ) + edge_col * edge * 0.8;

    // Fold seams glow faintly so the symmetry reads even in a quiet field.
    float sector = 6.2831853 / n;
    float ang = mod( atan( p.y, p.x ) + sceneAdvance * 0.2, sector );
    float seam = exp( -min( ang, sector - ang ) * 40.0 ) * 0.15;
    col += imgPalette( hue * 0.159 + 0.9 ) * seam;

    // Kick: a pulse of light from the centre; swell lifts everything.
    col *= 1.0 + 0.35 * audioKick * exp( -length( p ) * 2.5 );
    col *= 0.85 + 0.4 * audioSwell;
    // Vignette so the fold centre is the subject.
    col *= 1.0 - 0.45 * smoothstep( 0.45, 1.0, length( p ) );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
