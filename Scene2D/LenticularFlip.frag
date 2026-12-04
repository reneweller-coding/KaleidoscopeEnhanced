#version 330 core
/*****************************************************************************\
 *                              LenticularFlip.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LENTICULAR FLIP: a lenticular print of the two photos.
 *
 *  Under the ribbed lens sheet the two images are interlaced in strips; the viewing angle -- which decides which
 *  strip each lenticule shows -- sweeps slowly on the swell and drifts on the scene clock, so the print flips from
 *  one photo to the other in a wave that runs across the sheet, with the refracted smear and rainbow fringe of a
 *  real lenticular between the two. The camera never moves; only the angle of view changes, smoothly.
 *
 *  Audio Reactivity:
 *    audioSwell   -> viewing angle (slow)
 *    sceneAdvance -> angle drift and the wave across the sheet (continuous)
 *    audioKick    -> the ribs catch a highlight (light, at most 40 %)
 *    audioHighSlow-> rainbow fringe (light/colour)
 *    audioSwell   -> brightness
 *
 *  A holographic foil over the print throws rainbow bands and winking
 *  glitter that sweep with the same viewing angle.
 *
 *  Per-activation variety: pitchP (lenticule pitch), waveP, hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.
uniform sampler2D texPhotoB0;    ///< The second photo, slot 0: the photo shown before the current one (unit 38).
uniform sampler2D texPhotoB1;    ///< The second photo, slot 1: the next one it fades over to (unit 39).
uniform float     photoBMix;     ///< How far the second photo has faded from slot 0 to slot 1, 0..1.

uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHighSlow;  ///< The high band over about a second, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float pitchP; ///< Pitch knob, 0..1.
uniform float waveP;  ///< Wave knob.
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

/**  The second photo at a coordinate: the photo shown before the current one, cross-faded on its own.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The second photo's colour (RGB).
 **/
vec3 imgB( vec2 uv )
{
    float m = smoothstep( 0.0, 1.0, clamp( photoBMix, 0.0, 1.0 ) );
    return mix( texture( texPhotoB0, uv ), texture( texPhotoB1, uv ), m ).rgb;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );
    vec2  uv = gl_FragCoord.xy / resolution;

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float pitch = 40.0 + 60.0 * clamp( pitchP, 0.0, 1.0 ); // lenticules across
    float wave = 0.5 + 1.5 * clamp( waveP, 0.0, 1.0 );
    // Viewing angle: -1..1; the swell tilts it, the scene clock drifts it,
    // and a wave across the sheet gives every column its own angle.
    float view = sin( sceneAdvance * 0.3 + sceneTime * 0.05 ) * 0.6
                 + ( clamp( audioSwell, 0.0, 1.0 ) - 0.5 ) * 0.8
                 + sin( p.x * 3.0 * wave - sceneAdvance * 0.6 ) * 0.35;
    view = clamp( view, -1.0, 1.0 );

    // Under each lenticule the two images are interlaced; the lens maps
    // the viewing angle to a position under it.  Position 0..1 across the
    // lenticule = which strip is seen: <0.5 photo A, >0.5 photo B, with the
    // lens blur between.
    float lx = uv.x * pitch;
    float cell = floor( lx );
    float within = fract( lx ) - 0.5;             // -0.5..0.5 across the rib
    float seen = 0.5 + 0.5 * view + within * 0.9; // where under the rib we look
    float mix_ab = smoothstep( 0.35, 0.65, seen );
    // Refraction across the rib: the image under it is magnified (the
    // classic smear); sample with an offset.
    vec2 suv = uv + vec2( within * 0.012, 0.0 );
    // The two prints are the photo and the second photo (03.12.2026).  They were the two slots of the photo's own
    // cross-fade ( tex0 and tex1 ): at the end of a photo's fade the slots change places, and both prints were
    // other pictures from one frame to the next.
    vec3 A = img( clamp( suv, 0.0, 1.0 ) );
    vec3 B = imgB( clamp( suv, 0.0, 1.0 ) );
    vec3 col = mix( A, B, mix_ab );
    // A printed lenticular is punchy: lift contrast and saturation (the
    // catalogue's quiet photos made the sheet a grey wash).
    float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = clamp( mix( vec3( lum ), col, 1.35 ), 0.0, 1.0 );
    col = smoothstep( 0.02, 0.95, col );

    // Holographic foil laminated over the print: diffraction rainbows that
    // sweep across the sheet with the viewing angle, strongest in the dark
    // parts of the picture, and glitter that winks as the angle passes.
    float foil_mask = 0.25 + 0.55 * ( 1.0 - lum );
    float wob = 0.15 * sin( p.y * 7.0 + p.x * 3.0 );
    vec3  holo = 0.5
                 + 0.5
                       * cos( 6.2831853
                              * ( dot( p, vec2( 0.6, 0.8 ) ) * 1.6 + view * 1.3 + wob + vec3( 0.0, 0.33, 0.66 ) ) );
    col = mix( col, col * 0.4 + holo * 0.8, foil_mask * 0.55 );
    {
        vec2  g = gl_FragCoord.xy / resolution.y * 90.0;
        vec2  gi = floor( g ), gf = fract( g );
        vec2  gc = 0.25
                   + 0.5
                         * vec2( fract( sin( dot( gi, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ),
                                 fract( sin( dot( gi, vec2( 39.346, 11.135 ) ) ) * 43758.5453 ) );
        float h = fract( sin( dot( gi, vec2( 7.13, 157.1 ) ) ) * 43758.5453 );
        float wink = smoothstep( 0.93, 1.0, 0.5 + 0.5 * sin( view * 18.0 + h * 40.0 ) );
        float spark = smoothstep( 0.16, 0.0, length( gf - gc ) ) * step( 0.7, h ) * wink;
        col += ( holo * 0.6 + 0.6 ) * spark * 0.9;
    }
    // Rainbow fringe at the flip (dispersion), stronger with the treble -- the treble over a second (since
    // 04.12.2026: the raw band lit every fringe of the sheet by up to 440 % with the hats).
    float fr = exp( -abs( seen - 0.5 ) * 8.0 );
    float hi = clamp( audioHighSlow * 2.0, 0.0, 1.0 );
    vec3  rainbow = 0.5 + 0.5 * cos( 6.2831853 * ( seen * 2.0 + vec3( 0.0, 0.33, 0.66 ) ) );
    col += rainbow * fr * ( 0.08 + 0.35 * hi );
    // The ribs: a highlight where the lens surface faces the light; the
    // kick brightens it by at most 40 % (since 04.12.2026: 0.35 on a base of 0.06 lit all the sheet's ribs six-fold
    // on a kick).
    float rib = pow( 1.0 - abs( within ) * 2.0, 6.0 );
    col += imgPalette( hue * 0.159 + 0.9 ) * rib * ( 0.15 + 0.06 * audioKick );
    // Slight darkening at the rib edges (the lens seam).
    col *= 0.85 + 0.15 * ( 1.0 - pow( abs( within ) * 2.0, 8.0 ) );
    // Sheet vignette.
    col *= 0.7 + 0.3 * ( 1.0 - length( p ) * 0.6 );
    // the sheet's light on the swell (since 04.12.2026, the raw level until then: up to 67 % of the whole frame,
    // which a break and the slam-back after it put on the catalogue bench as two jumps a second apart)
    col *= 0.75 + 0.5 * clamp( audioSwell, 0.0, 1.0 );

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
