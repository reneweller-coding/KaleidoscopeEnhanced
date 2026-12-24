#version 330 core
/*****************************************************************************\
 *                              NeonRingTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  NEON RING TUNNEL: flying through a tunnel of neon tubes -- ring after ring of glowing tubes rush past, but the
 *  rings are not circles: each ring's outline is traced from the photograph's contours around the tunnel axis, so
 *  they buckle and notch like hand-bent neon, and every ring glows in its own colour from the photo, with a halo in
 *  the haze and a reflection smeared across the wet walls between.
 *
 *  Endless polar field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flight (integrated, jump-free)
 *    audioPhase      -> the rings turn (integrated)
 *    audioSpread     -> throat depth
 *    audioRoughness  -> the rings buckle more
 *    audioKick       -> a ring flares as it passes (light)
 *    audioSwell      -> the haze (slow)
 *    voiceP          -> the voices' roles (voiceRoles(), plan 26.11.2026): kick, snare, hi-hat, melody, stereo,
 *                       build-up and bar phase each light a part of the picture of their own; 0 = as before
 *
 *  Knobs: ringsP (ring spacing), bendP (how much the photo bends the rings),
 *  thickP (tube thickness), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;        ///< Seconds since this scene was activated.
uniform float sceneAdvance;     ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;     ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioLevel;       ///< Overall loudness, 0..1.
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;   ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioRoughness;   ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioSnare;       ///< Snare envelope, 0..1.
uniform float audioHat;         ///< Hi-hat / cymbal onset envelope, 0..1.
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioMelodyConf;  ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                ///< silence).
uniform float audioStereoBal;   ///< Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a
                                ///< second-long average.
uniform float audioBuildUp;     ///< Build-up toward a drop, 0..1.
uniform float audioBarPhase;    ///< Position within the current bar, 0..1.

uniform float ringsP; ///< Rings knob: ring spacing, 0..1.
uniform float bendP;  ///< Bend knob: how much the photo bends the rings, 0..1.
uniform float thickP; ///< Thick knob: tube thickness, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

/**  Pseudo-random number 0..1 from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash21( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
}
/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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
/**  Mirror-repeat in the shader (the engine's textures mirror, the editor's repeat -- doing it here makes both
 * identical).
 *
 * @param uv  The coordinate, any range. (in)
 *
 * @return
 *   The coordinate mirror-repeated into 0..1.
 *
 * Identity inside [0,1].
 **/
vec2 mirrorUV( vec2 uv )
{
    return 1.0 - abs( fract( uv * 0.5 ) * 2.0 - 1.0 );
}
/**  The photo at a mip level: lod 0 is full detail, ~4 a soft field, ~7 broad masses.
 *
 * @param uv   Coordinate in the photo (mirror-repeated outside 0..1). (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 imgLod( vec2 uv, float lod )
{
    uv = mirrorUV( uv );
    return ( interpolation * textureLod( tex0, uv, lod ) + ( 1.0 - interpolation ) * textureLod( tex1, uv, lod ) ).rgb;
}
/**  Luminance of a colour (Rec. 601 weights).
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The luminance.
 **/
float luma( vec3 c )
{
    return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
}
/**  Centred coordinates: y in -0.5..0.5, x scaled by the aspect.
 *
 * @return
 *   The pixel's centred coordinate (y in -0.5..0.5, x scaled by the aspect).
 **/
vec2 screenP()
{
    return ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( resolution.x / resolution.y, 1.0 );
}
/**  House finish: loudness brightness and the soft highlight roll-off.
 *
 * @param col  The scene's colour; written to fragColor after the finish. (in)
 **/
void finish( vec3 col )
{
    col *= 0.9 + 0.2 * audioLevel;
    vec3 t = max( col, 0.0 );
    t /= 1.0 + 0.35 * max( t.r, max( t.g, t.b ) );
    fragColor = vec4( clamp( t, 0.0, 1.0 ), 1.0 );
}


// ---- the voices of the music: one role each (plan 26.11.2026) ----
uniform float voiceP; ///< Strength of the voices' roles, 0..1 (0: the scene as it was; set by an expr element in the
                      ///< preset).

/**  The voices of the music as light on parts of the picture, one role each, the same in every scene: the kick pulses
 * the bright form, the snare lights a ring of the picture, the hi-hat a fine glitter on its light parts, the
 * melody's height a soft band across it, the stereo balance the weight of left against right, the build-up the
 * tension (contrast up, the light closing in), the bar phase a beam that wanders once round per bar.
 *
 * @param col  The scene's colour before the house finish. (in)
 * @param p    The centred screen position (screenP()). (in)
 *
 * @return
 *   The colour with the voices' light; col itself while voiceP is 0.
 *
 * Every role scales the picture's own colours -- no colour, line or edge of its own -- so the chain labs stay "only the
 * photo" (the user's decision of 17.10.2026, chain_classes.PHOTO_ONLY).
 **/
vec3 voiceRoles( vec3 col, vec2 p )
{
    if ( voiceP <= 0.0 )
        return col;
    float k = clamp( voiceP, 0.0, 1.0 );
    float l = luma( max( col, 0.0 ) );
    float r = length( p );
    // kick: the bright form pulses (the highlights more than the shadows)
    col *= 1.0 + 0.12 * k * clamp( audioKick, 0.0, 1.0 ) * smoothstep( 0.15, 0.7, l );
    // snare: a ring of the picture lights up in its own colours; the ring wanders slowly with the music's advance. Wide
    // and soft since 24.12.2026 (0.035 of the height at 55 % until then): in calm music, where audioSnare follows the
    // notes that begin and stands for seconds, the narrow one lay on the picture like a drawn circle.
    float rr = 0.27 + 0.05 * sin( 0.21 * sceneAdvance + 0.4 );
    float ring = exp( -( r - rr ) * ( r - rr ) / ( 0.11 * 0.11 ) );
    col *= 1.0 + 0.30 * k * clamp( audioSnare, 0.0, 1.0 ) * ring;
    // hi-hat: a fine glitter -- the picture glints at round, jittered points (cells of 1/90 of the height), so it
    // sparkles where it is light; every point with a weight of its own that changes slowly, the field drifting with
    // the music's advance
    vec2  g = p * 90.0 + vec2( 0.37, 0.11 ) * sceneAdvance;
    vec2  gc = floor( g );
    vec2  gf = fract( g ) - 0.5 - 0.5 * ( hash22( gc ) - 0.5 );
    float pt = step( 0.84, hash21( gc + 17.0 ) ) * smoothstep( 0.24, 0.06, length( gf ) );
    float tw = 0.5 + 0.5 * sin( 6.2831853 * hash21( gc + 5.0 ) + 0.9 * sceneAdvance );
    col *= 1.0 + 0.9 * k * clamp( audioHat, 0.0, 1.0 ) * pt * tw;
    // melody: a soft band of light whose height follows the melody (high notes high), while a melody sounds
    float by = mix( -0.32, 0.32, clamp( audioMelodyPitch, 0.0, 1.0 ) );
    float band = exp( -( p.y - by ) * ( p.y - by ) / ( 0.09 * 0.09 ) );
    col *= 1.0 + 0.16 * k * clamp( audioMelodyConf, 0.0, 1.0 ) * band;
    // stereo: the side the sound leans to is the heavier, brighter side (the balance is a second-long average)
    float sx = clamp( p.x / ( 0.5 * resolution.x / resolution.y ), -1.0, 1.0 );
    col *= 1.0 + 0.14 * k * clamp( audioStereoBal, -1.0, 1.0 ) * sx;
    // build-up: the tension rises towards the drop -- more contrast, and the light closes in on the middle
    float bu = k * clamp( audioBuildUp, 0.0, 1.0 );
    col = max( mix( vec3( 0.3 ), col, 1.0 + 0.35 * bu ), 0.0 ) * ( 1.0 - 0.3 * bu * smoothstep( 0.2, 0.75, r ) );
    // bar phase: a beam of light wanders once round the middle per bar (only while music plays)
    float beam = pow( 0.5 + 0.5 * cos( atan( p.y, p.x + 1e-6 ) - 6.2831853 * audioBarPhase ), 8.0 )
                 * smoothstep( 0.05, 0.35, r );
    col *= 1.0 + 0.12 * k * beam * smoothstep( 0.03, 0.2, audioLevel );
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP() * 3.0;
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float r = length( p );
    float a = atan( p.y, p.x ) + 0.02 * sceneTime + 0.3 * audioPhase;
    vec2  dir = vec2( cos( a ), sin( a ) );
    float throat = 0.5 * ( 0.8 + 0.4 * clamp( audioSpread, 0.0, 1.0 ) );
    float z = throat / max( r, 1e-3 );
    float u = z + 0.5 * sceneTime + 2.0 * audioAdvance;
    float sp = 0.12 + 0.18 * clamp( ringsP, 0.0, 1.0 );
    vec3  col = vec3( 0.01, 0.01, 0.02 );
    // Rings near this depth: the current one and its neighbours.
    for ( int k = -1; k <= 2; ++k )
    {
        float ri = floor( u / sp ) + float( k );
        // The ring's bend: the photo's brightness around a circle, per ring.
        vec2  buv = dir * 0.2 + vec2( ri * 0.137, ri * 0.071 ) + 0.5;
        float bend = ( luma( imgLod( buv, 5.5 ) ) - 0.5 ) * ( 0.8 + 2.0 * clamp( bendP, 0.0, 1.0 ) );
        bend += 0.08 * clamp( audioRoughness, 0.0, 1.0 ) * ( valueNoise2( dir * 3.0 + ri ) - 0.5 );
        float du = ( u - ( ri + 0.5 ) * sp ) - bend * sp;
        // Distance on screen: du in depth units -> screen via r^2/throat.
        float ds = abs( du ) * r * r / throat;
        float fade = smoothstep( 0.03, 0.25, r );
        float w = ( 0.004 + 0.008 * clamp( thickP, 0.0, 1.0 ) ) * ( r + 0.1 );
        vec3  ph = imgLod( vec2( ri * 0.213, ri * 0.117 ) + 0.5, 5.0 );
        // The photo's hue where the photo has one, the knob's where it is grey -- mixed as colours over a band of
        // the saturation.  Chosen by `satOf( ph ) > 0.2` the colour flipped in one frame when a photo's cross-fade
        // carried the sample across the threshold (the calm bench, 03.12.2026; TextureSpillBloom had the same).
        vec3 nc = mix( hsv2rgb( vec3( fract( hueP * 0.159 + ri * 0.13 ), 0.85, 1.0 ) ),
                       hsv2rgb( vec3( fract( hueOf( ph ) + ri * 0.13 ), 0.85, 1.0 ) ),
                       smoothstep( 0.12, 0.28, satOf( ph ) ) );
        // (the kick's flare at 40 % since 04.12.2026, 1.2 until then)
        float flare = 1.0 + 0.4 * kick * exp( -pow( ( u - ( ri + 0.5 ) * sp ) * 3.0, 2.0 ) );
        // A ring sweeps outward at r^2 v / throat (v ~ 1 depth unit a second with the flight): in the corners some 65
        // pixels a frame of 1/30 s at 360 lines, against its width of four or five -- there it was in one frame and
        // gone in the next (21 tile frames in the corners on the catalogue bench with the event piece, 04.12.2026).  It
        // is drawn as wide as half its path in a frame and as much dimmer: a streak where it is fast, unchanged where
        // not.
        float m = 0.5 * r * r / ( throat * 30.0 );
        float wc = sqrt( w * w + m * m );
        float wh = sqrt( 25.0 * w * w + m * m );
        col += mix( nc, vec3( 1.0 ), 0.5 ) * exp( -ds * ds / ( wc * wc ) ) * ( w / wc ) * 1.4 * flare * fade;
        col += nc * exp( -ds / wh ) * ( 5.0 * w / wh ) * 0.35 * ( 0.6 + 0.8 * swell ) * flare * fade;
        // the wet wall between the rings catches their light
        col += nc * exp( -abs( du ) / sp * 2.0 ) * 0.05 * ( 0.5 + 0.8 * swell ) * fade;
    }
    // Far rings melt into a glow; near the rim the tunnel wall reflects them.
    col += vec3( 0.2, 0.15, 0.3 ) * exp( -r * 4.0 ) * ( 0.3 + 0.5 * swell );
    finish( voiceRoles( col, screenP() ) );
}
