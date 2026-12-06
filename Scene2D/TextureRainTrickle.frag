#version 330 core
/*****************************************************************************\
 *                              TextureRainTrickle.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE RAIN TRICKLE: rain running down a window at night -- the photograph outside is blurred into soft
 *  coloured lights by the wet glass, and rivulets of water snake down it, each rivulet a sharp lens showing the
 *  scene clearly (flipped and bright) inside its narrow channel, with a fat drop at its head that pauses, gathers,
 *  and then runs on; tiny beads cover the rest of the pane.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drops run down (integrated, jump-free)
 *    audioSpread     -> the rivulets meander more
 *    audioKick       -> the drop highlights flash (light)
 *    audioMode       -> the night outside: cool in minor, warm in major (tint)
 *    audioHigh       -> the beads sparkle (light)
 *    audioSwell      -> the blur of the outside (slow)
 *
 *  Knobs: rivuletP (rivulet count), beadP (bead density), clarityP (sharpness in the channels), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;      ///< Seconds since this scene was activated.
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpread;    ///< Spectral spread, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float rivuletP; ///< Rivulet knob: rivulet count, 0..1.
uniform float beadP;    ///< Bead knob: bead density, 0..1.
uniform float clarityP; ///< Clarity knob: sharpness in the channels, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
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
/**  Fractal noise of three octaves, 0..1.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, 0..1.
 **/
float fbm3( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 3; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  A glowing colour for a place: the photo's own hue where it has one, a slowly wandering hue field (anchored on
 * hue0) where the photo is grey.
 *
 * @param photo  The photo's colour at the place. (in)
 * @param q      The place; drives the wandering hue field. (in)
 * @param hue0   Anchor hue, 0..1. (in)
 *
 * @return
 *   The glow colour (RGB, bright).
 **/
vec3 glowColour( vec3 photo, vec2 q, float hue0 )
{
    vec3 field = hsv2rgb( vec3( fract( hue0 + 0.55 * fbm3( q * 0.8 ) + 0.03 * audioAdvance ), 0.85, 1.0 ) );
    vec3 own = photo / max( max( photo.r, max( photo.g, photo.b ) ), 1e-3 );
    own = own * own * own;
    return mix( field, own, smoothstep( 0.12, 0.35, satOf( photo ) ) );
}
/**  The photo read through a turning kaleidoscope -- the trick of the original Kaleidoscope/Tunnel scenes: uv is
 * folded into mirrored wedges around a slowly wandering centre and turned with time and the integrated audio phase,
 * so the texture itself keeps changing (detailed, continuous, never repeating).
 *
 * @param uv     Coordinate in the photo. (in)
 * @param sides  Number of mirror wedges (whole). (in)
 *
 * @return
 *   The folded coordinate.
 *
 * The fold is continuous at every wedge border and at the atan cut (sides is a whole number); the explicit mip level
 * avoids seams.
 **/
vec2 kaleidoUV( vec2 uv, float sides )
{
    vec2  c = vec2( 0.5 ) + 0.2 * vec2( sin( 0.0107 * sceneTime ), cos( 0.0131 * sceneTime ) );
    vec2  d = uv - c;
    float r = length( d );
    float sec = 6.2831853 / sides;
    float a = abs( mod( atan( d.y, d.x ), sec ) - 0.5 * sec );
    a += 0.03 * sceneTime + 0.25 * audioPhase;
    return c + r * vec2( cos( a ), sin( a ) );
}
/**  The photo through the scene's kaleidoscope.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The photo colour through the kaleidoscope (RGB).
 **/
vec3 imgK( vec2 uv, float lod )
{
    return imgLod( kaleidoUV( uv, 6.0 ), lod );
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float hi = clamp( audioHigh * 1.5, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    vec2  uv = p * 0.5 + 0.5;
    vec3  tint = mix( vec3( 0.8, 0.9, 1.1 ), vec3( 1.1, 0.9, 0.75 ), mode );
    vec3  outside = imgK( uv, 3.5 + 1.5 * swell ) * tint;
    vec3  col = outside * 0.8;
    float T = 0.15 * sceneTime + 1.0 * audioAdvance;
    // Rivulets: meandering vertical channels.
    float cw = 0.12 + 0.12 * ( 1.0 - clamp( rivuletP, 0.0, 1.0 ) );
    float ci = floor( p.x / cw );
    float chan = 0.0;
    vec2  lens_off = vec2( 0.0 );
    float head = 0.0;
    for ( int k = -1; k <= 1; ++k )
    {
        float c = ci + float( k );
        float h = hash11( c * 1.37 );
        if ( h > 0.6 )
            continue;
        float mea = ( 0.02 + 0.04 * clamp( audioSpread, 0.0, 1.0 ) );
        float x0 = ( c + 0.5 ) * cw + mea * ( sin( p.y * 7.0 + h * 20.0 ) + 0.5 * sin( p.y * 17.0 + h * 9.0 ) );
        float w = 0.004 + 0.004 * h;
        float d = abs( p.x - x0 );
        // The rivulet exists above its head; the head moves down in stop-and-go steps (smooth).
        float cyc = T * ( 0.3 + 0.3 * h ) + h * 5.0;
        float step_t = floor( cyc ) + smoothstep( 0.3, 1.0, fract( cyc ) ); // pause, then run (continuous)
        float run = mod( step_t * 0.35, 1.8 );
        float head_y = 0.8 - run;
        // The rivulet fades before its head wraps back to the top (no jump).
        float rv_fade = smoothstep( 1.8, 1.45, run ) * smoothstep( 0.0, 0.1, run );
        float above = smoothstep( head_y - 0.01, head_y + 0.02, p.y ) * smoothstep( 1.0, 0.7, p.y - head_y );
        float in_c = smoothstep( w, w * 0.5, d ) * above * rv_fade;
        if ( in_c > chan )
        {
            chan = in_c;
            lens_off = vec2( ( p.x - x0 ) / w, 0.0 );
        }
        // The drop at the head: a round lens.
        vec2  hd = vec2( p.x - x0, ( p.y - head_y ) * 0.8 );
        float R = w * 2.8;
        float hr = length( hd ) / R;
        float hdrop = smoothstep( 1.0, 0.85, hr ) * rv_fade;
        if ( hdrop > head )
        {
            head = hdrop;
            lens_off = hd / R;
        }
    }
    // Through the water: the scene sharp, flipped, brighter.
    float clar = clamp( clarityP, 0.0, 1.0 );
    vec3  sharp = imgK( uv - lens_off * 0.03, 1.5 - clar ) * tint * 1.3;
    col = mix( col, sharp, max( chan, head ) );
    // Head highlight.
    col += vec3( 1.0 ) * smoothstep( 0.35, 0.1, length( lens_off - vec2( -0.35, 0.35 ) ) ) * head
           * ( 0.4 + 1.0 * kick );
    col *= 1.0 - 0.3 * smoothstep( 0.7, 1.0, length( lens_off ) ) * head; // dark rim of the drop
    // Beads everywhere else.
    vec2  g = p * 60.0;
    vec2  gi = floor( g );
    vec2  bc = 0.25 + 0.5 * hash22( gi );
    float br = 0.1 + 0.2 * hash21( gi + 1.0 );
    float bd = length( fract( g ) - bc ) / br;
    float bead = step( hash21( gi + 2.0 ), 0.3 + 0.5 * clamp( beadP, 0.0, 1.0 ) ) * smoothstep( 1.0, 0.8, bd )
                 * ( 1.0 - max( chan, head ) );
    vec3  bv = imgK( uv - ( fract( g ) - bc ) * 0.02, 2.0 ) * tint * 1.2;
    col = mix( col, bv, bead * 0.7 );
    col += vec3( 1.0 ) * bead * smoothstep( 0.4, 0.1, length( ( fract( g ) - bc ) / br - vec2( -0.3, 0.3 ) ) )
           * ( 0.15 + 0.6 * hi );
    col = mix( col, col * glowColour( outside, p, hueP * 0.159 ) * 1.2, 0.05 );
    finish( col );
}
