#version 330 core
/*****************************************************************************\
 *                              TextureSatelliteClouds.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE SATELLITE CLOUDS: a weather satellite's view drifting over the planet -- white cloud decks, cloud
 *  streets in long parallel rows, swirling cyclones with their spiral bands, and patches of clear sky where the
 *  ground below (the photograph as land and sea) shows through, with the clouds casting shadows on it; the whole
 *  scene drifts slowly and the cyclones turn.
 *
 *  Endless, mirrorable.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the drift and the cyclones' rotation (integrated, jump-free)
 *    audioSpread     -> cloud cover
 *    audioKick       -> lightning in the storm cells (light)
 *    audioMode       -> the sun: cool morning light in minor, warm evening in major
 *    audioRoughness  -> cloud texture detail
 *    audioSwell      -> the shadows (slow)
 *
 *  Knobs: cycloneP (cyclones), streetP (cloud streets), groundP (the photo as ground), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float cycloneP; ///< Cyclone knob: cyclones, 0..1.
uniform float streetP;  ///< Street knob: cloud streets, 0..1.
uniform float groundP;  ///< Ground knob: the photo as ground, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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
/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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

/** @{ */
float gT, gRough; ///< gT: The chain's (or scene's) time this frame; gRough: The music's roughness this frame, 0..1.
/** @} */
/**  Cloud cover at a point, swirled around drifting cyclones.
 *
 * @param x      The point. (in)
 * @param storm  Receives the storm strength there. (out)
 *
 * @return
 *   The cover, 0..1.
 **/
float cloudField( vec2 x, out float storm )
{
    // Cyclones: swirl the coordinates around a few drifting centres.
    storm = 0.0;
    vec2 q = x;
    for ( int i = 0; i < 3; ++i )
    {
        float fi = float( i );
        vec2  c = vec2( 0.9 * sin( 0.013 * sceneTime * ( 1.0 + 0.3 * fi ) + fi * 2.1 ),
                        0.5 * cos( 0.011 * sceneTime * ( 1.0 + 0.2 * fi ) + fi * 1.3 ) );
        vec2  d = q - c;
        float r = length( d );
        float fall = exp( -r * r * 6.0 );
        float ang = fall * ( 3.5 + 2.0 * sin( gT * 0.3 + fi ) );
        q = c + rot2( ang ) * d;
        storm = max( storm, fall );
    }
    float c = fbm( q * 2.2 + vec2( gT * 0.3, 0.0 ) ) * 0.7 + fbm( q * 5.0 - gT * 0.1 ) * 0.3 * ( 0.5 + gRough );
    return c;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float kick = clamp( audioKick, 0.0, 1.0 );
    float swell = clamp( audioSwell, 0.0, 1.0 );
    float mode = clamp( audioMode, 0.0, 1.0 );
    gRough = clamp( audioRoughness, 0.0, 1.0 );
    gT = 0.05 * sceneTime + 0.35 * audioAdvance;
    vec2  drift = vec2( 0.02, 0.005 ) * sceneTime + vec2( 0.1, 0.02 ) * audioAdvance;
    vec2  x = p + drift;
    float storm;
    float c = cloudField( x, storm );
    float cyc = clamp( cycloneP, 0.0, 1.0 );
    // Cloud streets: parallel rolls, stronger where there is no storm.
    float streets = 0.5 + 0.5 * sin( dot( x, vec2( 0.3, 1.0 ) ) * 60.0 + fbm3( x * 3.0 ) * 4.0 );
    c = mix( c, c * ( 0.8 + 0.3 * streets ), clamp( streetP, 0.0, 1.0 ) * ( 1.0 - storm ) * 0.6 );
    float cover = 0.45 - 0.2 * clamp( audioSpread, 0.0, 1.0 ) - 0.1 * cyc * storm;
    float cloud = smoothstep( cover, cover + 0.08, c );
    // Ground: the photo as land/sea, seen from orbit.
    vec2 uv = x * 0.4 + 0.5;
    vec3 ground = imgK( uv, 2.0 );
    ground = mix( vec3( 0.05, 0.15, 0.3 ), ground * vec3( 0.8, 0.9, 0.7 ), clamp( groundP + 0.2, 0.0, 1.2 ) * 0.8 );
    // Cloud shadows on the ground (offset toward the sun).
    float storm2;
    float cs = smoothstep( cover, cover + 0.2, cloudField( x + vec2( 0.03, -0.02 ), storm2 ) );
    ground *= 1.0 - ( 0.4 + 0.3 * swell ) * cs;
    vec3 sun = mix( vec3( 0.9, 0.95, 1.05 ), vec3( 1.1, 0.95, 0.8 ), mode );
    // Cloud tops: brightness from the density (thicker = whiter), soft grey edges.
    vec3 cloud_c = sun * ( 0.65 + 0.4 * smoothstep( cover + 0.1, cover + 0.5, c ) );
    vec3 col = mix( ground, cloud_c, cloud );
    // Lightning in storm cells.
    float flash = kick * storm * smoothstep( 0.7, 0.9, fbm3( x * 8.0 + sceneTime ) );
    col += vec3( 0.7, 0.8, 1.0 ) * flash * cloud;
    // Thin atmospheric haze.
    col = mix( col, vec3( 0.6, 0.75, 1.0 ), 0.06 );
    col = mix( col, col * glowColour( imgLod( uv, 6.0 ), p, hueP * 0.159 ) * 1.2, 0.04 );
    finish( col );
}
