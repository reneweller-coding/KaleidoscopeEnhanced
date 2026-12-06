#version 330 core
/*****************************************************************************\
 *                              TextureMoldBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE MOLD BLOOM: colonies of mould and lichen spreading over the photograph like over an old print -- round
 *  colonies grow outward in rings of different colour (a dense centre, a fuzzy hyphal margin, spore-darkened
 *  zones), meet each other and stop at sharp borders, velvety in texture; old colonies fade back into the picture
 *  while new ones sprout.
 *
 *  Oddly beautiful, like a petri dish of art.  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the colonies grow (integrated, jump-free)
 *    audioSwell      -> colony size (the spectral spread until 04.12.2026: a shape on a fast value)
 *    audioMode       -> palette: blue-green-grey in minor, ochre-orange-pink in major (tint)
 *    audioRoughness  -> the margins get fuzzier
 *    audioKick       -> the margins glow (light)
 *    audioSwell      -> how much of the picture shows through (slow)
 *
 *  Knobs: colonyP (colony density), ringP (ring zones), fuzzP (margin fuzz), hueP.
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
uniform float audioMode;      ///< Mode of the music: 0 minor .. 1 major.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float colonyP; ///< Colony knob: colony density, 0..1.
uniform float ringP;   ///< Ring knob, 0..1.
uniform float fuzzP;   ///< Fuzz knob: margin fuzz, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    float rough = clamp( audioRoughness, 0.0, 1.0 );
    vec2  uv = p * 0.6 + 0.5;
    vec3  ph = imgLod( uv, 0.8 );
    float S = 2.0 + 2.5 * clamp( colonyP, 0.0, 1.0 );
    vec2  g = p * S;
    vec2  gi = floor( g );
    float T = 0.04 * sceneTime + 0.3 * audioAdvance;
    // The colony that reaches this point first wins (additively weighted Voronoi
    // by radius); growth follows each colony's own life cycle.
    float best = 1e3, second = 1e3;
    vec2  bid = vec2( 0.0 );
    float b_r = 0.0, bd = 0.0, b_age = 0.0;
    float fuzz = ( 0.02 + 0.06 * clamp( fuzzP, 0.0, 1.0 ) ) * ( 0.6 + 0.8 * rough );
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2  id = gi + vec2( i, j );
            float h = hash21( id );
            float cyc = T * ( 0.6 + 0.6 * h ) + h * 4.0;
            float age = fract( cyc );
            float gen = floor( cyc );
            vec2  c = id + 0.2 + 0.6 * hash22( id + gen * 1.37 );
            // (the colony shrinks to nothing over the last eighth of its life since 04.12.2026: at the end of its cycle
            // it vanished from three quarters of its size in one frame, and its neighbours took its place at once -- a
            // jump of 5.4 on the catalogue bench with the event piece; its size on the swell, not the fast spectral
            // spread)
            float R = ( 0.25 + 0.5 * age ) * ( 0.7 + 0.5 * clamp( audioSwell, 0.0, 1.0 ) ) * smoothstep( 0.0, 0.1, age )
                      * smoothstep( 1.0, 0.88, age );
            vec2  dv = g - c;
            float ang = atan( dv.y, dv.x );
            vec2  u = vec2( cos( ang ), sin( ang ) );
            float d = length( dv ) * ( 1.0 + fuzz * 3.0 * ( valueNoise2( u * 8.0 + h * 20.0 ) - 0.5 ) ) - R;
            if ( d < best )
            {
                second = best;
                best = d;
                bid = id + gen * 0.013;
                b_r = R;
                bd = length( dv );
                b_age = age;
            }
            else if ( d < second )
                second = d;
        }
    vec3 col = ph;
    if ( best < 0.0 )
    {
        float h = hash21( bid );
        float t = bd / max( b_r, 1e-3 ); // 0 centre .. 1 margin
        float n_z = 2.0 + 3.0 * clamp( ringP, 0.0, 1.0 );
        float zone = 0.5 + 0.5 * cos( t * n_z * 6.2831853 - T * 3.0 );
        vec3  cool[3];
        vec3  warm[3];
        cool[0] = vec3( 0.35, 0.55, 0.5 );
        cool[1] = vec3( 0.2, 0.3, 0.35 );
        cool[2] = vec3( 0.7, 0.8, 0.75 );
        warm[0] = vec3( 0.85, 0.6, 0.3 );
        warm[1] = vec3( 0.9, 0.45, 0.45 );
        warm[2] = vec3( 0.95, 0.85, 0.6 );
        int  k = int( floor( h * 3.0 ) );
        vec3 a = cool[0], b = warm[0];
        if ( k == 1 )
        {
            a = cool[1];
            b = warm[1];
        }
        else if ( k == 2 )
        {
            a = cool[2];
            b = warm[2];
        }
        vec3 cc = mix( a, b, mode );
        cc = mix( cc, glowColour( ph, bid, hueP * 0.159 ), 0.2 );
        vec3 colony = mix( cc, cc * 0.6, zone * 0.6 );
        colony *= 0.85 + 0.15 * valueNoise2( g * 40.0 ); // velvety
        // Fuzzy bright margin.
        float margin = smoothstep( -fuzz * 2.0, 0.0, best );
        colony = mix( colony, mix( cc, vec3( 1.0 ), 0.5 ), margin * 0.6 );
        colony += cc * margin * kick * 0.3; // (0.6 until 04.12.2026: 80 % of the margin's light, V7d)
        // Old colonies fade back into the picture.
        float fade = smoothstep( 1.0, 0.7, b_age );
        float show = ( 0.5 + 0.3 * swell );
        col = mix( ph, mix( colony, colony * ( 0.6 + 0.6 * luma( ph ) ), show ),
                   fade * smoothstep( 0.0, -fuzz, best ) );
        // Sharp dark border where two colonies meet.
        col *= 1.0 - 0.5 * exp( -( second - best ) / 0.02 ) * step( second, 0.0 );
    }
    finish( col );
}
