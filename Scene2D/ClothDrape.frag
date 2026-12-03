#version 330 core
/*****************************************************************************\
 *                              ClothDrape.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A silk curtain whose folds are a real Verlet mass-spring simulation, printed with the current photo.
 *
 *  texCloth (from the CfxCloth compute pass) supplies a displacement field: its RGB warps the tex0 lookup so the
 *  printed
 *  photo rides with the fabric, and its gradient gives the surface normal used for diffuse, specular and rim-sheen
 *  lighting. audioKick punches up the specular highlight, audioBeat swells the silk sheen, audioHigh adds a bright
 *  glint
 *  on top of the specular term, and audioAmbient scales the overall exposure. The highlight and sheen tint comes
 *  from an
 *  imgPalette arc sampled from the photo, rotated by audioChromaHue and audioAdvance with audioValence controlling
 *  its
 *  saturation.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// ClothDrape.frag — a curtain of light.  Blend/CfxCloth.comp solves a Verlet
// mass-spring sheet on a grid, one particle per texel, so the displacement
// field can be sampled directly here: the surface normal comes from the
// simulated shape, and the photo is the fabric's print.

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D texCloth;      ///< <- requests the cloth sim (RGB = displacement)
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioAmbient;   ///< How ambient (sustained, beatless) the music is, 0..1.

uniform float     shineP;       ///< Shine knob, 0.3..0.8.
uniform float     printP;       ///< how much of the photo shows in the fabric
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 px = 1.0 / resolution;

    vec3 d = texture( texCloth, uv ).rgb;

    // The sheet's own displacement warps the UV lookup: the print rides WITH
    // the fabric, which is what makes it read as cloth and not a flat image
    // with a lighting overlay.
    vec2 warp = uv + d.xy * 0.35;

    // Normal from the displacement field.
    vec3 dxv = texture( texCloth, uv + vec2( px.x * 2.0, 0.0 ) ).rgb
               - texture( texCloth, uv - vec2( px.x * 2.0, 0.0 ) ).rgb;
    vec3 dyv = texture( texCloth, uv + vec2( 0.0, px.y * 2.0 ) ).rgb
               - texture( texCloth, uv - vec2( 0.0, px.y * 2.0 ) ).rgb;
    vec3 T = normalize( vec3( 2.0 * px.x + dxv.x, dxv.y, dxv.z * 18.0 ) );
    vec3 B = normalize( vec3( dyv.x, 2.0 * px.y + dyv.y, dyv.z * 18.0 ) );
    vec3 n = normalize( cross( T, B ) );
    if ( n.z < 0.0 )
        n = -n;

    vec3 V = vec3( 0.0, 0.0, 1.0 );
    vec3 L = normalize( vec3( 0.45 * sin( time * 0.11 ), 0.55, 0.75 ) );
    vec3 hv = normalize( L + V );

    float diff = max( dot( n, L ), 0.0 );
    float spec = pow( max( dot( n, hv ), 0.0 ), 18.0 + 45.0 * shineP );
    // Silk sheen: a broad anisotropic-ish rim rather than a point highlight.
    float sheen = pow( 1.0 - max( dot( n, V ), 0.0 ), 2.0 );

    // Mirrored at the photo's edges, not clamped: a clamp smears the edge row into stripes.
    // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
    // (02.12.2026, Tools/check_photo_fade.py)
    vec3 fabric = img( 1.0 - abs( 1.0 - 2.0 * fract( warp * 0.5 ) ) );
    fabric = mix( vec3( dot( fabric, vec3( 0.33 ) ) ), fabric, 0.4 + 0.6 * printP );

    vec3 tint = imgPalette( 0.0 ) * 1.35;

    // The kick's light at 0.5 and the beat's at 0.15: the envelope's peak is one frame, and at 2.2 that frame stood
    // 5 to 8 levels of 255 above both its neighbours in every channel (three flicker frames in 20 minutes of
    // Ambient, Tools/fade_screen.py, 02.12.2026); at 1.2 and 0.35 the scene alone on the calm bench still showed
    // 59 such frames in 78 s -- the whole fabric a fifth brighter for two frames (03.12.2026).
    float kp = clamp( audioKick, 0.0, 1.0 );
    vec3  col = fabric * ( 0.20 + 1.25 * diff )
                + tint * spec * ( 0.9 + 0.5 * kp )
                + tint * sheen * ( 0.18 + 0.15 * audioBeat );

    col += vec3( 0.9, 0.95, 1.0 ) * spec * audioHigh * 0.6;
    col *= 0.85 + 0.35 * audioAmbient;

    col = col / ( 1.0 + col * 0.30 );
    fragColor = vec4( col, interpolation );
}
