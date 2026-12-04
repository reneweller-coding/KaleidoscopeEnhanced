#version 330 core
/*****************************************************************************\
 *                              EdgeLitAcrylicStack.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  EDGE-LIT ACRYLIC STACK: a stack of clear acrylic plates, one behind the other, each lit from its edge and
 *  carrying an engraved pattern -- rings, a hexagon net, a spiral, waves, a dot field -- that glows where the light
 *  caught in the plate meets the engraving: the patterns hang at different depths, crossing in parallax as the
 *  stack turns slowly; each plate's light comes from one band of the music, reaching further in from its lit edge
 *  the louder its band.
 *
 *  The plates are tilted planes the view meets one by one; their glow adds up like light, their edges shine. The
 *  plates are shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpectrum[32] -> each plate listens to its own band: its light reaches further in from the edge
 *    audioAdvance      -> the stack turns slowly (integrated)
 *    audioSwell        -> how far the light reaches in on every plate
 *
 *  Knobs: plateP (how many plates), lineP (how fine the engravings are), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).

uniform float plateP; ///< Plate knob: how many plates, 0..1.
uniform float lineP;  ///< Line knob: how fine the engravings are, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

/**  How close a value lies to the nearest whole number, as a thin line.
 *
 * @param x  The value. (in)
 * @param w  The line's half width (in the value's units). (in)
 *
 * @return
 *   The line, 0..1.
 **/
float lineAt( float x, float w )
{
    float d = abs( x - floor( x + 0.5 ) );
    return exp( -pow( d / w, 2.0 ) );
}

/**  A plate's engraving.
 *
 * @param uv    The place on the plate (-1..1). (in)
 * @param kind  0 rings, 1 hexagon net, 2 spiral, 3 waves, 4 dot field. (in)
 * @param L     How fine the engraving is. (in)
 *
 * @return
 *   The engraving's glow, 0..1.
 **/
float engrave( vec2 uv, float kind, float L )
{
    if ( kind < 0.5 )
        return lineAt( length( uv ) * L, 0.06 );
    if ( kind < 1.5 )
    {
        vec2       q = uv * L * 0.8;
        const vec2 R = vec2( 1.0, 1.7320508 );
        vec2       a = mod( q, R ) - 0.5 * R, b = mod( q - 0.5 * R, R ) - 0.5 * R;
        vec2       h = abs( dot( a, a ) < dot( b, b ) ? a : b );
        float      hex = max( dot( h, vec2( 0.8660254, 0.5 ) ), h.y );
        return exp( -pow( ( 0.5 - hex ) / 0.04, 2.0 ) );
    }
    if ( kind < 2.5 )
        return lineAt( atan( uv.y, uv.x ) / 6.2831853 * 3.0 + length( uv ) * L * 0.6, 0.06 );
    if ( kind < 3.5 )
        return lineAt( uv.y * L * 0.8 + 0.3 * sin( 4.0 * uv.x ), 0.06 );
    vec2 f = fract( uv * L * 0.8 ) - 0.5;
    return smoothstep( 0.14, 0.08, length( f ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float N = floor( 4.0 + 2.0 * clamp( plateP, 0.0, 1.0 ) );
    float L = 6.0 + 6.0 * clamp( lineP, 0.0, 1.0 );
    float turn = 0.02 * sceneTime + 0.08 * audioAdvance;
    float sw = clamp( audioSwell, 0.0, 1.0 );
    vec3  rd = normalize( vec3( p, 1.4 ) );
    vec3  col = famCol( fh, 0.45 ) * 0.012;
    for ( int k = 0; k < 6; ++k )
    {
        float fk = float( k );
        if ( fk >= N )
            break;
        float z0 = 1.0 + 0.32 * fk;
        float yaw = 0.35 * sin( turn + 1.3 * fk ), pitch = 0.2 * sin( 0.7 * turn + 2.1 * fk );
        vec3  n = vec3( sin( yaw ) * cos( pitch ), sin( pitch ), cos( yaw ) * cos( pitch ) );
        vec3  o = vec3( 0.0, 0.0, z0 );
        float t = dot( o, n ) / dot( rd, n );
        vec3  x = rd * t - o;
        vec3  ax = normalize( cross( vec3( 0.0, 1.0, 0.0 ), n ) ), ay = cross( n, ax );
        vec2  uv = vec2( dot( x, ax ), dot( x, ay ) );
        vec2  hs = vec2( 1.0, 0.62 );
        float edge = min( hs.x - abs( uv.x ), hs.y - abs( uv.y ) );
        if ( edge < -0.01 )
            continue;
        // the plate's band: the light reaches in from the left edge
        int   b = 3 + 5 * k;
        float band = clamp( ( audioSpectrum[b] + audioSpectrum[b + 1] + audioSpectrum[b + 2] ) / 3.0, 0.0, 1.0 );
        // how far the light reaches in: the slow band (it places the light's front; the light itself keeps the
        // fast one -- rule V7d, 03.12.2026)
        float band_s = clamp( ( audioSpectrumSlow[b] + audioSpectrumSlow[b + 1] + audioSpectrumSlow[b + 2] ) / 3.0, 0.0,
                              1.0 );
        float reach = mix( sw, band_s, 0.6 ) * 1.3 + 0.1;
        float from = ( uv.x + hs.x ) / ( 2.0 * hs.x );
        float lit = smoothstep( reach + 0.2, reach - 0.2, from );
        float g = engrave( uv / hs.x, mod( fk, 5.0 ), L );
        vec3  c = famLight( fh, fk / max( N - 1.0, 1.0 ), 0.45 );
        float inside = smoothstep( -0.01, 0.01, edge );
        col += c * g * inside * ( 0.06 + 1.2 * lit ) / ( 0.6 + 0.4 * z0 );
        col += c * exp( -pow( edge / 0.006, 2.0 ) ) * ( 0.15 + 0.7 * band ) / ( 0.6 + 0.4 * z0 );
    }
    finish( col );
}
