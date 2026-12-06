#version 330 core
/*****************************************************************************\
 *                              PolaroidDevelopSquare.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TRANSITION POLAROID DEVELOP SQUARE: the incoming scene arrives as an integral print that clears from its edges
 *  inward and takes its dyes on in the order the chemistry actually releases them.
 *
 *  Two details carry the whole thing.  First the clearing runs from the border
 *  inward, because the opacifier thins first where the sheet is thinnest -- a
 *  uniform fade would look like an ordinary dissolve.  Second the dyes arrive
 *  yellow, then magenta, then cyan, and a dye removes its own complementary
 *  channel, so the picture passes through a warm, then a rosy stage before it
 *  settles.  Ramping all three channels together would skip exactly the part
 *  everybody recognises.
 *
 *  The white border grows in at the start and runs off the frame at the end, so
 *  the last frame is the incoming scene full bleed with nothing left over.
 *
 *  The sheet veils the outgoing scene slowly (over the first 42 % of the fade),
 *  clears from the border over the whole depth of the picture, and the card and
 *  the milky sheet take their brightness from the two scenes, so the print is
 *  never brighter than both of them (the calm genres measure this).
 *
 *  Audio Reactivity:
 *    audioSwell  -> how soft the clearing front is (slow)
 *    audioValence -> how strong the early warm cast reads (colour)
 *    audioHigh    -> the gloss across the print's surface (light)
 *    audioKick    -> the light on the card (light)
 *
 *  Per-activation variety: clearP, dyeP, hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioSwell;     ///< slow loudness swell: the only envelope allowed to shape geometry
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioCentroid;  ///< Spectral centroid (brightness of the sound), 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioSubBass;   ///< Sub-bass band level, 0..1.
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioMid;       ///< Mid band level, 0..1.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioFlux;      ///< Spectral flux (how fast the spectrum changes), 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float clearP; ///< Clear knob, 0.7..1.4.
uniform float dyeP;   ///< Dye knob, 0.8..1.3.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

const float Pi = 3.14159265358979; ///< Pi.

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

/**  The mean brightness of a scene, estimated from nine fixed points (the card and the milky sheet follow it, so the
 * print is never brighter than both scenes and the change reads as a development, not as a flash).
 *
 * @param s  The scene's texture. (in)
 *
 * @return
 *   The mean luminance, 0..1.
 **/
float meanLuma( sampler2D s )
{
    float sum = 0.0;
    for ( int j = 0; j < 3; ++j )
        for ( int i = 0; i < 3; ++i )
            sum += dot( texture( s, ( vec2( float( i ), float( j ) ) + 0.5 ) / 3.0 ).rgb, vec3( 0.299, 0.587, 0.114 ) );
    return sum / 9.0;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float clr = ( clearP > 0.0 ) ? clearP : 1.0;
    float dye = ( dyeP > 0.0 ) ? dyeP : 1.0;
    float hue = ( hueP > 0.0 ) ? hueP : 0.0;

    float aspect = resolution.x / resolution.y;
    vec2  uv = gl_FragCoord.xy / resolution;
    vec2  p = ( uv - 0.5 ) * vec2( aspect, 1.0 );

    float d = clamp( 1.0 - interpolation, 0.0, 1.0 );

    vec3 src0 = texture( tex0, uv ).rgb;
    vec3 src1 = texture( tex1, uv ).rgb;

    // The card: border in at the start, off the frame at the end, so nothing
    // of it survives into the last frame.
    float grow = smoothstep( 0.0, 0.42, d );
    // (the card leaves over the last third, not the last fifth, since 04.12.2026: its bright border and tab -- a
    // quarter of the frame -- went in fifteen frames of a 2.5 s fade, six times the motion around it on the bench)
    float leave = 1.0 - smoothstep( 0.62, 1.0, d );
    float bw = 0.055 * grow * leave; // border width
    float tab = bw * 2.6;            // the wide bottom tab

    float half_w = aspect * 0.5, half_h = 0.5;
    // Distance INTO the image area, measured from its nearest edge.
    float dx = min( half_w - bw - abs( p.x ), 0.0 + half_h - bw - p.y );
    float dyv = p.y + half_h - tab;
    float inset = min( dx, dyv );
    float area = smoothstep( -0.004, 0.004, inset ); // 1 inside the picture

    // Normalised depth into the picture, 0 at its edge, 1 deepest.
    float depth = smoothstep( 0.0, 1.0, clamp( inset / max( 0.42 * clr, 0.12 ), 0.0, 1.0 ) );

    // The opacifier clears from the border inward.
    float soft = 0.10 + 0.16 * clamp( audioSwell, 0.0, 1.0 );
    float front = ( d * ( 1.0 + 2.0 * soft ) - soft - 0.02 ) / 0.66;
    float cleared = smoothstep( front + soft, front - soft, depth );

    // The dyes, in the order they are released.  Each removes its own
    // complementary channel, so blue drops first, then green, then red.
    float p_b = smoothstep( 0.06, 0.40 * dye + 0.08, d ); // yellow dye
    float p_g = smoothstep( 0.14, 0.52 * dye + 0.12, d ); // magenta dye
    float p_r = smoothstep( 0.22, 0.64 * dye + 0.12, d ); // cyan dye

    // The opacifier is grey, not white: a near-white sheet across the whole
    // frame reads as a flash, which is exactly what this catalogue avoids.
    float mA = meanLuma( tex0 );
    float mB = meanLuma( tex1 );
    float milkTone = clamp( 0.5 * ( mA + mB ) * 0.95 + 0.03, 0.06, 0.44 );
    vec3  milk = milkTone * vec3( 1.0, 0.989, 0.977 );
    vec3  dev = vec3( mix( milk.r, src1.r, p_r ),
                      mix( milk.g, src1.g, p_g ),
                      mix( milk.b, src1.b, p_b ) );
    // The early stage carries the warm cast the emulsion really has.
    float cast_amt = ( 1.0 - p_r ) * ( 0.25 + 0.45 * clamp( audioValence, 0.0, 1.0 ) );
    // hueP swings the early cast between the warm and the cold emulsion.
    vec3 cast_col = mix( vec3( 1.12, 1.02, 0.80 ), vec3( 1.04, 0.98, 1.12 ), fract( hue * 0.159 ) );
    dev = mix( dev, dev * cast_col, cast_amt );

    vec3 picture = mix( milk, dev, cleared );
    // Emulsion grain, strongest while the sheet is still milky.
    picture *= 0.95 + 0.10 * valueNoise2( p * 420.0 ) * ( 1.0 - cleared * 0.7 );

    // The card stock around the picture.
    vec3 card = min( 0.74, max( mA, mB ) * 1.15 + 0.06 ) * vec3( 1.0, 0.993, 0.973 );
    card *= 0.97 + 0.05 * valueNoise2( p * 120.0 );
    card *= 1.0 + 0.10 * clamp( audioKick, 0.0, 1.0 );

    vec3 print = mix( card, picture, area );
    // A gloss band across the whole print.
    float gloss = exp( -pow( ( p.x * 0.5 + p.y - 0.16 ) / 0.34, 2.0 ) );
    print += vec3( 1.0 ) * gloss * 0.05 * ( 0.8 + 0.32 * clamp( audioHigh * 2.0, 0.0, 1.0 ) ) * grow * leave;

    // The card covers the outgoing scene, and at the end the picture is the
    // whole frame, so this lands exactly on the incoming scene.
    vec3 col = mix( src0, print, grow );
    col = mix( col, src1, smoothstep( 0.70, 1.0, d ) );

    fragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
