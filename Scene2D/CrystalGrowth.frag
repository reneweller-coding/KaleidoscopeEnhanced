#version 330 core
/*****************************************************************************\
 *                              CrystalGrowth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Frost spreading across the frame, its growth front picked out by geometry rather than a stored value.
 *
 *  texCrystal (from the CfxCrystal diffusion-limited-aggregation compute pass) stores only solid/hue per texel;
 *  this
 *  pass finds the growing tips itself by testing how many neighbours of a solid texel are still unfrozen.
 *  audioLevel
 *  brightens the frozen body, audioHigh and audioKick spark the growth tips where new crystal is being laid down
 *  this
 *  frame, and audioAmbient lifts the un-frozen "glass" area where the photo still shows through, cooled and dimmed.
 *  The
 *  frost colour comes from an imgPalette arc sampled from the photo, nudged directly by audioChromaHue and drifting
 *  with
 *  audioAdvance, with audioValence setting its saturation.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// CrystalGrowth.frag — frost growing across the frame by diffusion-limited
// aggregation (Blend/CfxCrystal.comp).  The field stores solid/hue only; the
// growth FRONT is found here geometrically — a solid texel with few solid
// neighbours is a tip, and tips are what glow.

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D texCrystal;    ///< <- requests the DLA sim
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float     glowP;        ///< Glow / afterglow knob, 0..1.
uniform float     sharpP;       ///< Sharp knob, 0.3..0.9.
uniform sampler2D tex1;         ///< The next photo (cross-faded in by interpolation).
uniform float     audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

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

/**  Whether the crystal simulation has grown at a point (its texture's red channel).
 *
 * @param uv  The coordinate. (in)
 *
 * @return
 *   The solid fraction, 0..1.
 **/
float solidAt( vec2 uv )
{
    return texture( texCrystal, uv ).r;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    // User feedback: the crystal sat tiny in the frame — view zoomed 2.1x
    // onto the growth centre (the sim texture itself is unchanged).
    uv = vec2( 0.5 ) + ( uv - vec2( 0.5 ) ) / 2.9;
    vec4  fld = texture( texCrystal, uv );
    float solid = fld.r;
    float hue = fld.b;

    vec2 px = 1.0 / resolution;

    // Tip detection: how much of the neighbourhood is NOT frozen.
    float n = 0.0;
    for ( int i = 0; i < 8; ++i )
    {
        float a = float( i ) * 0.7854;
        n += solidAt( uv + vec2( cos( a ), sin( a ) ) * px * 2.5 );
    }
    float exposed = 1.0 - n / 8.0;
    float tip = solid * smoothstep( 0.25, 0.85, exposed );

    // Soft halo so the crystal sits in a cold mist rather than on black.
    float halo = 0.0;
    float r = 0.004 + 0.010 * glowP;
    for ( int i = 0; i < 8; ++i )
    {
        float a = float( i ) * 0.7854 + 0.4;
        halo += solidAt( uv + vec2( cos( a ), sin( a ) ) * r );
    }
    halo /= 8.0;

    // Frost palette: cold body, hot rim.  Bounded hue nudge from the music.
    vec3 body = imgPalette( 0.58 + hue * 0.12 + 0.056 * sin( audioChromaHue ) ) * 1.35;
    body = mix( vec3( 0.55, 0.72, 0.95 ), body, 0.45 );

    vec3 col = body * solid * ( 0.30 + 0.35 * audioLevel );
    col += body * halo * ( 0.22 + 0.30 * glowP );
    // The growth front sparkles with the treble — that is where new crystal
    // is actually being deposited this frame.
    col += vec3( 0.85, 0.95, 1.20 ) * tip
           * ( 0.9 + 2.4 * audioHigh + 1.5 * audioKick ) * ( 0.5 + sharpP );

    // The photo shows through the un-frozen glass, dimmed and cooled.
    // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
    // (02.12.2026, Tools/check_photo_fade.py)
    vec3  photo = img( uv );
    float clear = 1.0 - clamp( solid + halo * 0.8, 0.0, 1.0 );
    col += photo * photo * clear * ( 0.10 + 0.16 * audioAmbient );

    col = col / ( 1.0 + col * 0.35 );
    fragColor = vec4( col, interpolation );
}
