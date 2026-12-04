#version 330 core
/*****************************************************************************\
 *                              BuildUpPressureChamber.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  BUILD-UP PRESSURE CHAMBER: a corridor whose walls close in as the music builds.
 *
 *  The camera flies down it on the music's pace; the build-up envelope (seconds-slow) narrows the walls and ceiling
 *  and reddens the light, so the space itself tightens toward the drop -- and on the drop the far end floods with
 *  light and the walls glow, then release.  The walls never jump: build-up and release are slew-limited envelopes,
 *  and the drop is light.  The regie as a scene, without a cut.
 *
 *  Audio Reactivity:
 *    audioBuildUp  -> light colour and the stress lines (light)
 *    audioSwell    -> wall distance (the walls close in as the music swells)
 *    audioDropSlow -> the flood of light at the far end (light)
 *    sceneAdvance  -> flight (continuous)
 *    audioBass     -> floor glow (light)
 *    audioKick     -> wall lamps flash (light)
 *
 *  Per-activation variety: widthP, speedP, hueP.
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
uniform float audioBuildUp;   ///< Build-up toward a drop, 0..1.
uniform float audioDropSlow;  ///< The drop envelope through two more stages: rises over half a second, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float widthP; ///< Width knob, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float build = clamp( audioBuildUp, 0.0, 1.0 );
    // (the drop slowed since 04.12.2026: the flood stood at full within five frames of the drop)
    float drop = clamp( audioDropSlow, 0.0, 1.0 );
    // Walls close in as the music swells: from wide to tight.  (With the build-up until 04.12.2026, which rises in
    // half a second: the whole corridor narrowed by half within it -- whole-frame geometry only on the swell,
    // rule V7d; two jumps on the catalogue bench with the event piece.)
    float sw = clamp( audioSwell, 0.0, 1.0 );
    float W = ( widthP > 0.3 ? widthP : 1.0 ) * mix( 1.15, 0.75, sw );
    float H = 0.8 * mix( 1.0, 0.75, sw );
    float travel = sceneAdvance * 1.6 * ( speedP > 0.05 ? speedP : 1.0 ) + sceneTime * 0.3;

    vec3  dir = normalize( vec3( p.x, p.y, 1.3 ) );
    float tx = W / max( abs( dir.x ), 1e-4 );
    float ty = H / max( abs( dir.y ), 1e-4 );
    float t = min( tx, ty );
    vec3  hit = dir * t;
    float wall = ( tx < ty ) ? 0.0 : ( ( dir.y < 0.0 ) ? 1.0 : 2.0 );
    float wz = hit.z + travel;

    // Light: cool and open when relaxed, red and close under pressure; the
    // drop floods the far end.
    vec3 calm_col = imgPalette( hue * 0.159 + 0.55 );
    vec3 tense_col = imgPalette( hue * 0.159 + 0.02 ) * 1.3 + vec3( 0.3, 0.0, 0.0 );
    vec3 light_col = mix( calm_col, tense_col, build );

    // Ribs every 2 units, lamps on them flashing with the kick.
    float rib = pow( 0.5 + 0.5 * cos( wz * 3.14159265 ), 14.0 );
    // (The level, the bass and the kick at about 40 % of what each of them lights, here and below: with 0.4 / 0.8 /
    // 1.2 on bases of 0.35 / 0.15 / 0.4 the frame stood at three times its light four frames after the music came
    // back from a stop -- the bench with the event piece, 03.12.2026.)
    float lamp = rib * ( 0.7 + 0.28 * audioKick ); // (0.6 + 0.5 until 04.12.2026)
    vec3  col;
    if ( wall < 0.5 )
    {
        vec2 uv = vec2( fract( wz * 0.1 ), hit.y / H * 0.5 + 0.5 );
        col = img( uv ) * light_col * 1.6 * ( 0.5 + 0.25 * audioLevel );
        // Pressure lines: the walls show stress fractures as the build rises.
        float stress = pow( 0.5 + 0.5 * sin( hit.y * 40.0 + wz * 2.0 ), 20.0 ) * build;
        col += tense_col * stress * 0.6;
    }
    else if ( wall < 1.5 )
    {
        vec2 uv = vec2( fract( hit.x / W * 0.5 + 0.5 ), fract( wz * 0.1 ) );
        col = img( uv ) * light_col * 0.9 * ( 0.4 + 0.2 * audioLevel );
        col += light_col * ( 0.35 + 0.4 * clamp( audioBass, 0.0, 1.0 ) ) * exp( -abs( hit.x ) / W * 2.5 ) * 0.5;
    }
    else
    {
        col = light_col * 0.25 * ( 0.55 + 0.3 * audioLevel );
    }
    col += light_col * lamp * 0.9;

    // The far end: a bright opening that floods on the drop and glows with
    // the build (the pressure has somewhere to go).
    float far = exp( -hit.z * 0.12 );
    float ahead = exp( -dot( p, p ) * 6.0 );
    col += mix( calm_col, vec3( 1.0, 0.95, 0.9 ), drop ) * ahead * ( 0.15 + 0.4 * build + 1.2 * drop ); // (2.5 until
                                                                                                        // 04.12.2026)
    // Fog toward the far end, colour of the current light.
    float fog = 1.0 - exp( -hit.z * 0.16 );
    col = mix( col, light_col * ( 0.03 + 0.3 * drop ), clamp( fog, 0.0, 0.95 ) );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
