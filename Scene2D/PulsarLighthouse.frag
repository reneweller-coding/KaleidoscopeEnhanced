#version 330 core
/*****************************************************************************\
 *                              PulsarLighthouse.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PULSAR LIGHTHOUSE: we stand on a dark plain under a pulsar.
 *
 *  Its beam cones sweep around once in two bars -- the phrase position IS the rotation angle, four turns a phrase,
 *  so the sweep is locked to the music without a single jump -- and as a cone crosses the camera the landscape is
 *  lit and fades again: the plain, the nebula, the dust in the air.  Three cones turn together: a kick cone, a snare
 *  cone and a hat cone, each in its own colour, each a little brighter while its instrument plays.  The camera never
 *  moves; only the light does.  (Once a beat until 04.12.2026: three narrow cones a beat lit every place of the
 *  plain for two frames at a time -- 35 frames of a blinking tile on the catalogue bench with the event piece.)
 *
 *  Audio Reactivity:
 *    audioPhrasePos        -> cone angle (continuous; cos/sin of four turns a phrase)
 *    audioKick/Snare/Hat   -> brightness of the three cones (light)
 *    audioLevel            -> nebula glow
 *    audioSwell            -> haze density (slow)
 *    sceneAdvance          -> slow drift of the nebula
 *
 *  Per-activation variety: heightP (pulsar height), tiltP (cone tilt), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1 (a clock that never jumps).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSnare;     ///< Snare envelope, 0..1.
uniform float audioHat;       ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.

uniform float heightP; ///< Height knob, 0..1.
uniform float tiltP;   ///< Tilt knob, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Smooth 2D value noise, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The noise value, 0..1.
 **/
float valueNoise2( vec2 p )
{
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 4; ++i )
    {
        v += a * valueNoise2( p );
        p = p * 2.03 + 7.0;
        a *= 0.5;
    }
    return v;
}

/**  How much a cone pointing along `axis` lights the direction `d`.
 *
 * @param d      The direction. (in)
 * @param axis   The cone's axis. (in)
 * @param width  Exponent: the larger, the narrower the cone. (in)
 *
 * @return
 *   The light, 0..1.
 **/
float coneLight( vec3 d, vec3 axis, float width )
{
    float c = dot( d, axis );
    return pow( clamp( c, 0.0, 1.0 ), width );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float hgt = 1.6 + 1.2 * clamp( heightP, 0.0, 1.0 );
    float tilt = 0.25 + 0.35 * clamp( tiltP, 0.0, 1.0 );

    // The pulsar hangs above and ahead; its beams rotate about a tilted axis
    // with the phrase (four turns a phrase: continuous across the wrap).
    vec3  pulsar = vec3( 0.0, hgt, 5.0 );
    float ph = audioPhrasePos * 4.0 * 6.2831853;
    // Beam axes: three cones sharing the rotation, offset around the axis.
    vec3 spin_axis = normalize( vec3( sin( tilt ), cos( tilt ), 0.0 ) );
    vec3 u = normalize( cross( spin_axis, vec3( 0.0, 0.0, 1.0 ) ) );
    vec3 w = cross( spin_axis, u );
    // Cones lean well down so they sweep the plain around the tower.
    vec3 beam_k = normalize( u * cos( ph ) + w * sin( ph ) - spin_axis * 1.1 );
    vec3 beam_s = normalize( u * cos( ph + 2.094 ) + w * sin( ph + 2.094 ) - spin_axis * 1.1 );
    vec3 beam_h = normalize( u * cos( ph + 4.189 ) + w * sin( ph + 4.189 ) - spin_axis * 1.1 );
    // (each drum at 40 % of its cone's own light since 04.12.2026)
    vec3 col_k = imgPalette( hue * 0.159 + 0.05 ) * ( 0.75 + 0.3 * audioKick );
    vec3 col_s = imgPalette( hue * 0.159 + 0.4 ) * ( 0.7 + 0.28 * audioSnare );
    // Hat gain 0.4 (was 1.2 until 27.11.2026): the hat envelope follows the hats since then (DrumSeparator) and
    // blinked the light on every eighth -- the limiter's flash-on samples rose 1 -> 20 of 120; at 0.4 none.
    vec3 col_h = imgPalette( hue * 0.159 + 0.75 ) * ( 0.55 + 0.22 * audioHat );

    // Camera on the plain, looking slightly up at the pulsar.
    vec3 ro = vec3( 0.0, 0.6, 0.0 );
    vec3 rd = normalize( vec3( p.x, p.y + 0.05, 1.2 ) );

    vec3 col = vec3( 0.0 );
    // Ground plane y = 0: lit where a beam points at the hit point.
    if ( rd.y < -0.001 )
    {
        float t = -ro.y / rd.y;
        vec3  hit = ro + rd * t;
        vec3  to_hit = normalize( hit - pulsar );
        float lit = 0.0;
        vec3  light_col = vec3( 0.0 );
        // (cones of 12, not 40: with the slower turn a cone passes a place in a third of a second)
        light_col += col_k * ( coneLight( to_hit, beam_k, 12.0 ) + 0.3 * coneLight( to_hit, beam_k, 4.0 ) );
        light_col += col_s * ( coneLight( to_hit, beam_s, 12.0 ) + 0.3 * coneLight( to_hit, beam_s, 4.0 ) );
        light_col += col_h * ( coneLight( to_hit, beam_h, 12.0 ) + 0.3 * coneLight( to_hit, beam_h, 4.0 ) );
        float dist2 = dot( hit - pulsar, hit - pulsar );
        vec2  guv = hit.xz * 0.12 + vec2( 0.5, sceneAdvance * 0.01 );
        vec3  ground = img( fract( guv ) ) * 0.9 + 0.1;
        float rough = 0.6 + 0.4 * fbm( hit.xz * 0.8 );
        col = ground * rough * ( light_col * 140.0 / ( dist2 + 4.0 ) + 0.08 ); // (220 with the narrow cones)
        float fog = 1.0 - exp( -t * 0.05 );
        col = mix( col, imgPalette( hue * 0.159 + 0.6 ) * 0.03, fog );
    }
    else
    {
        // Sky: nebula, stars, and the beams themselves as haze-lit cones.
        vec2  sk = rd.xy / max( rd.z, 0.05 );
        float neb = fbm( sk * 1.5 + vec2( sceneAdvance * 0.02, 0.0 ) );
        col = imgPalette( hue * 0.159 + 0.6 ) * neb * neb * ( 0.12 + 0.3 * audioLevel );
        vec2  cell = floor( sk * 80.0 );
        vec2  f = fract( sk * 80.0 ) - 0.5;
        float hs = hash21( cell );
        col += vec3( step( 0.984, hs ) * exp( -dot( f, f ) * 9.0 ) ) * 0.6;
        // Beams in the haze: a ray through the sky is lit where it passes
        // close to a cone (a cheap volumetric: the angle between the ray and
        // the cone as seen from the pulsar, integrated along the ray).
        float haze = 0.25 + 0.5 * clamp( audioSwell, 0.0, 1.0 );
        vec3  acc = vec3( 0.0 );
        for ( int i = 1; i <= 24; ++i )
        {
            float t = float( i ) * 0.6;
            vec3  pt = ro + rd * t;
            vec3  dv = normalize( pt - pulsar );
            float dd = dot( pt - pulsar, pt - pulsar );
            acc += ( col_k * coneLight( dv, beam_k, 80.0 ) + col_s * coneLight( dv, beam_s, 80.0 )
                     + col_h * coneLight( dv, beam_h, 80.0 ) )
                   / ( dd + 1.0 );
        }
        col += acc * haze * 5.0; // (8 with the narrow cones)
        // The pulsar itself.
        vec3  to_p = normalize( pulsar - ro );
        float core = exp( -acos( clamp( dot( rd, to_p ), -1.0, 1.0 ) ) * 80.0 );
        col += vec3( 1.0, 0.95, 0.85 ) * core * 2.0
               + imgPalette( hue * 0.159 + 0.9 ) * exp( -acos( clamp( dot( rd, to_p ), -1.0, 1.0 ) ) * 12.0 ) * 0.4;
    }

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
