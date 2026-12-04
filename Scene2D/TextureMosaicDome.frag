#version 330 core
/*****************************************************************************\
 *                              TextureMosaicDome.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE MOSAIC DOME: looking up into a dome of mosaic: rings of small stones in the photo's colours set in gold
 *  joints, gold ribs running from the crown to the windows at its base, and light falling in through the windows as
 *  it wanders round with the music's phase -- the stones on the lit side sparkle; the number of ribs changes with
 *  the harmony.
 *
 *  The dome is seen from below: the distance from the middle is the height in the dome, the angle the way round;
 *  the stones sit in rings, each ring with a whole number of stones for its girth, each stone the photo's colour at
 *  its middle and tilted a little its own way, so it catches the light when the light comes round.  The rib count
 *  steps with the harmony's advance and is cross-faded as light.  The stones take the photo's colours, calmed
 *  toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase       -> the light from the windows wanders round the dome (integrated)
 *    audioHarmAdvance -> the ribs: a chord change brings more or fewer (cross-faded)
 *    audioSwell       -> the light's strength
 *
 *  Knobs: stoneP (the stones' size), goldP (how much the gold shines), hueP.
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
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float stoneP; ///< Stone knob: the stones' size, 0..1.
uniform float goldP;  ///< Gold knob: how much the gold shines, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/**  The gold ribs' glow.
 *
 * @param a   The angle round. (in)
 * @param r   The distance from the crown. (in)
 * @param nr  The number of ribs. (in)
 * @param px  A pixel. (in)
 *
 * @return
 *   The glow.
 **/
float ribs( float a, float r, float nr, float px )
{
    float sec = 6.2831853 / nr;
    float d = abs( mod( a + 0.5 * sec, sec ) - 0.5 * sec ) * r;
    return exp( -pow( d / ( 0.006 + 1.5 * px ), 2.0 ) ) * smoothstep( 0.08, 0.15, r );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float r = length( p ), a = atan( p.y, p.x );
    float S = 0.022 + 0.018 * clamp( stoneP, 0.0, 1.0 ); // a stone's size
    float px = 1.0 / resolution.y;
    // the stones: rings of stones, each ring with a whole number for its girth
    float ring = floor( r / S );
    float rc = ( ring + 0.5 ) * S;
    float n_s = max( floor( 6.2831853 * rc / S ), 1.0 );
    float sa = ( a / 6.2831853 + 0.5 ) * n_s;
    float si = floor( sa );
    vec2  l = vec2( fract( sa ) - 0.5, r / S - ring - 0.5 );
    float gap = 0.42 - max( abs( l.x ), abs( l.y ) ); // inside the stone (positive)
    float ac = ( si + 0.5 ) / n_s * 6.2831853 - 3.14159265;
    vec3  stone = tone( imgLod( vec2( 0.5 ) + 0.42 * rc * vec2( cos( ac ), sin( ac ) ), 2.0 ), fh );
    vec2  tilt = hash22( vec2( mod( si, n_s ), ring ) ) - 0.5;
    float la = 0.03 * sceneTime + 0.4 * audioPhase;
    vec2  L = vec2( cos( la ), sin( la ) );
    float facing = dot( normalize( vec2( cos( ac ), sin( ac ) ) + tilt * 1.4 ), L );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float lit = ( 0.35 + 0.65 * max( facing, 0.0 ) ) * glow;
    float sparkle = pow( max( facing, 0.0 ), 12.0 ) * 1.5 * glow;
    vec3  gold = famLight( fh, 0.8, 0.45 ) * vec3( 1.0, 0.85, 0.55 );
    float sw = max( 1.5 * px / S, 0.02 );
    vec3  col = mix( gold * ( 0.25 + 0.35 * clamp( goldP, 0.0, 1.0 ) ) * lit, stone * lit + stone * sparkle * 0.6,
                     smoothstep( -sw, sw, gap ) );
    // the ribs, cross-faded with the harmony
    float h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    float rb = mix( ribs( a, r, 8.0 + 4.0 * mod( hk, 3.0 ), px ), ribs( a, r, 8.0 + 4.0 * mod( hk + 1.0, 3.0 ), px ),
                    m );
    col = mix( col, gold * ( 0.6 + 0.6 * max( dot( vec2( cos( a ), sin( a ) ), L ), 0.0 ) ) * glow, rb );
    // the crown's medallion and the windows' light at the base
    col = mix( col, gold * 0.8 * glow, 1.0 - smoothstep( 0.06, 0.06 + 2.0 * px, r ) );
    float win = pow( max( cos( a * 12.0 ), 0.0 ), 8.0 ) * smoothstep( 0.75, 0.95, r );
    col += famLight( fh, 0.6, 0.7 ) * win * ( 0.3 + 0.9 * max( dot( vec2( cos( a ), sin( a ) ), L ), 0.0 ) ) * glow;
    finish( col );
}
