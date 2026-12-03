#version 330 core
/*****************************************************************************\
 *                              Snowfall.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A blizzard of four depth-layered flake sheets falling in front of a
 *
 *         darkened, cooled photograph, with per-layer blur standing in for
 *         depth of field.
 *
 *  A shared wind field (function of screen height, strengthened by
 *  audioSubBass and audioKick) gusts every layer together; audioAdvance
 *  integrates the fall/drift phase for all layers so speed changes never
 *  jump. audioLevel and a slight audioChromaHue hue-rotation tint the flakes,
 *  audioHigh adds sparkle to the two nearest layers, audioBeat brightens the
 *  frame, and audioAmbient lifts the haze behind the storm. Flake and haze
 *  colours are bent toward imgPalette (a photo-sampled palette arc driven by
 *  audioChromaHue/audioAdvance/audioValence) via the palTint helper.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// -----------------------------------------------------------------------
// Depth here is bought with layers rather than with geometry: several sheets of
// flakes, each with its own size, speed and blur.  The near sheets are big,
// fast and badly out of focus; the far ones are small, slow and sharp.  That
// combination — parallax plus a focus that changes with it — is what the eye
// reads as distance, and it is why a single layer of flakes always looks like
// dust on the lens instead of like weather.
//
// The wind is a single field shared by every layer, so the whole storm gusts
// together while the layers still drift past each other.
// -----------------------------------------------------------------------

uniform sampler2D tex0;          ///< The current photo.
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float     densityP;     ///< preset: flakes per layer
uniform float     windP;        ///< preset: gust strength
uniform float     depthP;       ///< Depth knob, 0..1.
uniform sampler2D tex1;         ///< The next photo (cross-faded in by interpolation).
uniform float     audioValence; ///< preset: how much the photo recedes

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}


/**  House tint: bend a colour toward the photo palette while keeping its luminance -- the identity look survives,
 * only the hue follows the photos.
 *
 * @param c  The colour. (in)
 * @param t  Position on the palette, 0..1. (in)
 * @param k  Strength of the tint, 0..1. (in)
 *
 * @return
 *   The tinted colour.
 **/
vec3 palTint( vec3 c, float t, float k )
{
    vec3 tp = imgPalette( t );
    tp *= dot( c, vec3( 0.3333 ) ) / max( dot( tp, vec3( 0.3333 ) ), 1e-3 );
    return mix( c, tp, k );
}
/**  Pseudo-random number 0..1 from a float.
 *
 * @param p  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float p )
{
    return fract( sin( p * 127.1 ) * 43758.5453 );
}
/**  Two pseudo-random numbers 0..1 from a float.
 *
 * @param p  The input value. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash21( float p )
{
    return fract( sin( vec2( p * 127.1, p * 311.7 ) ) * 43758.5453 );
}

/**  One sheet of flakes.
 *
 * @param uv      The coordinate. (in)
 * @param aspect  Aspect of the screen. (in)
 * @param cells   Cells per unit (flake spacing). (in)
 * @param speed   Falling speed. (in)
 * @param soft    How out of focus the sheet is. (in)
 * @param seed    Seed of the sheet. (in)
 *
 * @return
 *   The flakes' coverage, 0..1.
 *
 * Returns coverage; 'soft' is how out of focus it is.
 **/
float layer( vec2 uv, float aspect, float cells, float speed, float soft, float seed )
{
    // The shared wind field.  It is a function of HEIGHT, so a gust travels
    // down the frame rather than shifting everything at once.
    float wind = windP
                 * ( 0.35 * sin( audioAdvance * 0.5 + uv.y * 2.2 ) + 0.20 * sin( audioAdvance * 0.9 + uv.y * 5.1 ) )
                 * ( 0.6 + 1.0 * audioSwell );

    vec2 p = vec2( uv.x * aspect, uv.y );
    // Falling: the phase comes from audioAdvance, so gusts change the drift
    // without the fall speed ever jumping.
    p.y += audioAdvance * speed * 0.06 + time * speed * 0.010;
    p.x += wind * speed * 0.35;

    vec2 gp = p * cells;
    vec2 gi = floor( gp );
    vec2 gf = fract( gp );

    float acc = 0.0;
    // Three cells across is enough: a flake never reaches further than one
    // cell from its own, and sampling more only costs.
    for ( int y = -1; y <= 1; ++y )
        for ( int x = -1; x <= 1; ++x )
        {
            vec2 o = vec2( float( x ), float( y ) );
            vec2 h = hash21( dot( gi + o, vec2( 41.0, 289.0 ) ) + seed );

            // Not every cell carries a flake, or the storm is a regular grid.
            if ( h.x > 0.30 + 0.62 * densityP )
                continue;

            // A slow sway, different per flake — snow does not fall straight.
            vec2  c = o + h + 0.16 * vec2( sin( audioAdvance * 1.4 + h.y * 31.0 ), 0.0 );
            float d = length( ( c - gf ) * vec2( 1.0, 1.0 ) );

            float r = ( 0.05 + 0.16 * h.y ) * ( 1.0 + 0.5 * soft );
            // The blur IS the depth cue: near flakes get a wide, soft falloff,
            // far ones a tight one.
            acc += smoothstep( r, r * ( 0.15 + 0.7 * soft ), d );
        }
    return clamp( acc, 0.0, 1.0 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  uv = gl_FragCoord.xy / resolution;
    float aspect = resolution.x / max( resolution.y, 1.0 );

    // The photo behind the storm: darkened and cooled, because that is what
    // heavy snowfall does to everything behind it.
    // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
    // (02.12.2026, Tools/check_photo_fade.py)
    vec3 photo = img( uv * ( 1.0 - 0.04 * depthP ) + 0.02 * depthP );
    vec3 haze = palTint( mix( vec3( 0.10, 0.13, 0.19 ), vec3( 0.42, 0.48, 0.58 ),
                              0.25 + 0.45 * audioAmbient ),
                         0.20, 0.22 );
    vec3 col = mix( photo * 0.55, haze, 0.30 + 0.40 * depthP );

    // Flake tint: white, nudged a little by the harmony so the storm belongs
    // to the same picture as everything else.
    vec3  flake = mix( vec3( 1.0 ), vec3( 0.85, 0.92, 1.0 ), 0.5 )
                  * ( 0.85 + 0.3 * audioLevel );
    float hr = 0.06 * sin( audioChromaHue );
    flake.rb = mat2( cos( hr ), -sin( hr ), sin( hr ), cos( hr ) ) * flake.rb;

    // Far to near.  Each layer is composited OVER the ones behind it, so the
    // near flakes actually hide the far ones instead of adding to them.
    float l4 = layer( uv, aspect, 26.0, 0.35, 0.15, 11.0 );
    col = mix( col, flake * 0.75, l4 * 0.55 );

    float l3 = layer( uv, aspect, 17.0, 0.60, 0.35, 37.0 );
    col = mix( col, flake * 0.85, l3 * 0.70 );

    float l2 = layer( uv, aspect, 10.0, 1.00, 0.65, 71.0 );
    col = mix( col, flake * 0.95, l2 * 0.80 );

    float l1 = layer( uv, aspect, 5.5, 1.65, 1.00, 103.0 );
    col = mix( col, flake, l1 * 0.85 );

    // Treble makes the whole storm sparkle — ice catching light.
    col += flake * ( l1 + l2 ) * 0.10 * audioHigh;

    col *= 1.0 + 0.14 * audioBeat;
    col = col / ( 1.0 + col * 0.16 );
    fragColor = vec4( col, interpolation );
}
