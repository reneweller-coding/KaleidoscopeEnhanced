#version 330 core
/*****************************************************************************\
 *                              RaymarchTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  A ray-marched wormhole papered with the SOURCE IMAGE, mirror-folded around the bore so the picture radiates in
 *  symmetric wedges.
 *
 *  Now with:
 *
 *    * a per-activation SPIRAL TWIST of the fold (the wedges corkscrew away),
 *    * corrugated rib shading so the walls have depth,
 *    * TEMPO-LOCKED LIGHT RINGS racing down the bore on the continuous beat
 *      phase (they land ON the beat, travelling smoothly - no snapping),
 *    * a warm light at the end of the tunnel breathing with the slow swell,
 *    * image-driven hue variance (imgPal/hueRot) + a per-bar hue sweep.
 *  Camera flight via audioAdvance/audioPhase (jump-free).
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioBeatPhase; ///< continuous beat phase -> travelling light rings
uniform float audioBarPhase;  ///< 0..1 per bar -> gentle hue sweep
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).

// Per-activation variety (re-rolled each activation; 0 = default):
uniform int   sidesP;         ///< mirror fold count (0 -> 6; 4..10)
uniform float twistP;         ///< spiral twist of the fold per depth unit (0 -> none)
uniform float snakeP;         ///< tunnel snaking amplitude (0 -> 0.35; 0.15..0.55)
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

const float Pi = 3.14159265358979; ///< Pi.

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv )
             + ( 1.0 - interpolation ) * texture( tex1, uv ) )
        .rgb;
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

/**  A colour of the photo along a slowly wandering arc (palette lookup).
 *
 * @param x  Position along the arc (radians). (in)
 *
 * @return
 *   The photo's colour there (RGB).
 **/
vec3 imgPal( float x )
{
    vec2 cc = vec2( 0.5 )
              + 0.32 * vec2( cos( time * 0.045 + audioPhase * 0.12 ), sin( time * 0.033 + audioPhase * 0.09 ) );
    return img( 1.0 - abs( fract( 0.5 * ( cc + 0.24 * vec2( cos( x ), sin( x * 1.31 ) ) ) ) * 2.0 - 1.0 ) );
}

/**  Rotates a colour's hue by an angle (about the grey axis).
 *
 * @param c  The colour. (in)
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The colour with its hue turned.
 **/
vec3 hueRot( vec3 c, float a )
{
    vec3  k = vec3( 0.57735026919 );
    float cs = cos( a ), sn = sin( a );
    return c * cs + cross( k, c ) * sn + k * dot( k, c ) * ( 1.0 - cs );
}

/**  Overall level of the photo currently on the texture units, from a fixed 5-tap grid.
 *
 * @return
 *   The photo's average level, 0..1.
 *
 * The bore is papered with the picture itself, so a bright photo left the tempo-locked rings and the light at the end
 * of the tunnel no headroom at all. The probe rides the tex0/tex1 crossfade, so the gain it feeds can never pop, and
 * being one number for the whole frame it rescales exposure without touching local contrast.
 **/
float photoLevel()
{
    vec3 s = img( vec2( 0.25, 0.25 ) ) + img( vec2( 0.75, 0.25 ) )
             + img( vec2( 0.25, 0.75 ) ) + img( vec2( 0.75, 0.75 ) )
             + img( vec2( 0.50, 0.50 ) );
    return dot( s * 0.2, vec3( 0.299, 0.587, 0.114 ) );
}

/**  Distance to the inside of a wobbling cylindrical tunnel wall.
 *
 * @param p      The point. (in)
 * @param snake  Snaking of the tunnel. (in)
 * @param widen  Widening of the radius. (in)
 *
 * @return
 *   The distance (positive inside).
 **/
float mapTunnel( vec3 p, float snake, float widen )
{
    p.xy += snake * vec2( sin( p.z * 0.30 ), cos( p.z * 0.25 ) ); // tunnel snakes
    float radius = 1.0 + widen;
    return radius - length( p.xy ); // >0 inside
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = ( gl_FragCoord.xy - 0.5 * resolution.xy ) / resolution.y;

    // Per-activation character (constant during the scene):
    float sides = float( ( sidesP >= 3 ) ? sidesP : 6 );
    float snake_v = ( snakeP <= 0.01 ) ? 0.35 : snakeP;
    // (03.12.2026: the frame follows the slow swell, V7d)
    // Bore width breathes slowly with the swell (+ a whisper of bass).
    float widen = 0.10 * audioSwell + 0.08 * audioSwell;

    float fly = time * 1.2 + audioAdvance * 4.0;
    vec3  ro = vec3( 0.0, 0.0, fly );
    float roll = audioPhase * 0.3 + time * 0.05;
    mat2  rot = mat2( cos( roll ), -sin( roll ), sin( roll ), cos( roll ) );
    vec3  rd = normalize( vec3( rot * uv, 1.0 ) );

    float t = 0.0;
    for ( int i = 0; i < 48; ++i )
    {
        vec3  p = ro + rd * t;
        float d = mapTunnel( p, snake_v, widen );
        if ( d < 0.01 || t > 25.0 )
            break;
        t += max( d * 0.6, 0.02 );
    }

    vec3 hit = ro + rd * t;
    // Spiral twist: the fold angle advances with depth -> corkscrew wedges.
    // The twist of the way already flown at a fixed 0.135, the knob's twist ahead of the eye: the presets breathe
    // twistP with the swell, and hit.z grows with the flight -- the whole tunnel turned by the flight times every
    // change of it (03.12.2026).
    float ang = atan( hit.y, hit.x ) + ( hit.z - fly ) * twistP + fly * 0.135;

    // Mirror-fold the angle so the image radiates in symmetric wedges (count
    // fixed per activation - audio-stepped folds snap).
    float seg = 2.0 * Pi / sides;
    float fang = abs( mod( ang + Pi, seg ) - 0.5 * seg ) / ( 0.5 * seg ); // 0..1 mirrored
    vec2  wuv = vec2( fang, hit.z * 0.15 );

    vec3  pic = img( 1.0 - abs( fract( 0.5 * ( wuv ) ) * 2.0 - 1.0 ) );
    float fog = exp( -0.06 * t );

    // Corrugated ribs give the wall depth (static geometry shading).
    float rib = 0.86 + 0.14 * cos( fang * Pi * 3.0 + hit.z * 2.0 );

    // Hold the wall back to a fixed exposure. The bore fills the frame with one
    // sample of the picture, so a light photo pinned the whole tunnel near 1.0
    // and both the rings and the end-of-tunnel light were clipped off the top
    // of it. Rings and glow ride the SAME gain (they are imgPalette samples),
    // so their relationship to the wall is unchanged -- only the level moves.
    float exp_gain = clamp( 0.28 / max( 0.05, photoLevel() ), 0.28, 2.4 );

    // (the level, the beat and the drums at 40 % since 04.12.2026: the whole bore went to twice its light with the
    // level and flashed with the beat -- 12 frames of a blinking tile on the bench with the event piece)
    vec3 col = pic * exp_gain * fog * rib * ( 0.85 + 0.3 * audioLevel );

    // Tempo-locked light rings racing down the bore: positioned by the
    // CONTINUOUS beat phase, so they travel smoothly and land on the beat.
    float ring = pow( 0.5 + 0.5 * cos( 2.0 * Pi * ( hit.z * 0.25 - audioBeatPhase - fly * 0.25 ) ), 12.0 );
    // A ring is born at the eye with every beat and runs into the bore: it comes in over its first five units --
    // born at full light, it swept from the frame's corners to the middle within a few frames (85 frames of a
    // blinking tile on the bench with the event piece, 04.12.2026).
    ring *= smoothstep( 1.0, 5.0, t );
    vec3 ring_col = imgPalette( 0.30 * audioValence ) * exp_gain * 1.7;
    col += min( ring_col * ring * fog * ( 0.6 + 0.24 * audioBeat ), vec3( 0.75 ) );

    // Warm light at the end of the tunnel, breathing with the slow swell.
    float glow = exp( -2.6 * dot( uv, uv ) / ( 0.4 + fog ) );
    col += min( imgPalette( 0.30 * audioValence ) * exp_gain * 1.7 // (on the centroid until 04.12.2026)
                    * glow * ( 1.0 - fog ) * ( 0.25 + 0.45 * audioSwell ),
                vec3( 0.70 ) );

    col += fog * audioBeat * 0.07;

    // Image-driven hue variance + per-bar sweep (continuous at the wrap).
    // (from the photo's brightness, not the frame's: with the frame's, every pulse of light above turned the hue of
    // the whole frame by up to a radian -- 04.12.2026)
    float himg = dot( imgPal( dot( pic, vec3( 0.333 ) ) * 6.0 + fang * 2.0 ), vec3( 0.333 ) );
    col = hueRot( col, ( himg - 0.5 ) * 2.0 + time * 0.04
                           + 0.35 * sin( audioBarPhase * 2.0 * Pi ) );

    vec3 cat_tone = clamp( col, 0.0, 1.0 );
    cat_tone /= 1.0 + 0.26 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( cat_tone, 1.0 );
}
