#version 330 core
/*****************************************************************************\
 *                              ZoetropeRingCorridor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ZOETROPE RING CORRIDOR: open rings of neon stand on the line of flight, close behind each other, each turned a
 *  little further than the one before; their gaps line up into spirals that run as the eye flies through, like the
 *  slits of a zoetrope.
 *
 *  Three nested corridors of rings, each with its own gap count, fill the frame.  One colour family from the photo,
 *  a shade per ring.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> each chord change glides the number of gaps per ring (3, 4, 5, 6): the spirals split and
 *    join
 *    audioAdvance     -> the flight and the spirals' run (integrated): faster music, faster run
 *    audioBeatPhase   -> a brightness wave down the corridor, one ring per beat
 *    audioSwell       -> how wide the gaps open
 *
 *  Knobs: twistP (how far each ring is turned against the last), gapP (the gaps' base width), hueP.  Distinct from
 *  NeonRingTunnel, whose rings are closed.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float twistP; ///< Twist knob, 0..1.
uniform float gapP;   ///< Gap knob: the gaps' base width, 0..1.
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

/**  The gap count of a step in the cycle 3, 4, 5, 6.
 *
 * @param k  The step. (in)
 *
 * @return
 *   The number of gaps.
 **/
float gapCount( float k )
{
    float m = mod( k, 4.0 );
    return m < 0.5 ? 3.0 : m < 1.5 ? 4.0
                       : m < 2.5   ? 5.0
                                   : 6.0;
}

/**  The distance to an open ring: a circle of radius R in the plane z = 0 with n gaps, the arcs filling the share
 * duty of the circle.
 *
 * @param q     The point in the ring's frame. (in)
 * @param R     The ring's radius. (in)
 * @param n     The number of gaps. (in)
 * @param duty  The arcs' share of the circle. (in)
 * @param rot   The ring's turn. (in)
 *
 * @return
 *   The distance to the arcs' centre line.
 **/
float openRing( vec3 q, float R, float n, float duty, float rot )
{
    float a = atan( q.y, q.x ) - rot;
    float u = fract( a * n / 6.2831853 );                        // place within one arc + gap
    float out_ = max( abs( u - 0.5 * duty ) - 0.5 * duty, 0.0 ); // beyond the arc's ends, as a share
    float arc = out_ * 6.2831853 / n * R;
    return length( vec3( length( q.xy ) - R, q.z, arc ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    float       h = max( audioHarmAdvance, 0.0 );
    float       hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float       n_a = gapCount( hk ), n_b = gapCount( hk + 1.0 );
    float       twist = 0.18 + 0.2 * clamp( twistP, 0.0, 1.0 );
    float       duty = clamp( 0.78 - 0.18 * clamp( gapP, 0.0, 1.0 ) - 0.12 * clamp( audioSwell, 0.0, 1.0 ), 0.4, 0.9 );
    float       fly = 0.45 * sceneTime + 2.2 * audioAdvance;
    float       run = 0.6 * audioAdvance + 0.03 * sceneTime;
    const float Gap = 0.55; // the rings' spacing along the corridor
    vec3        rd = normalize( vec3( p, 1.0 ) );
    rd.xz = rot2( 0.1 * sin( 0.03 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.08 * sin( 0.025 * sceneTime + 1.0 ) ) * rd.yz;
    vec3  col = vec3( 0.0 );
    float t = 0.05;
    for ( int i = 0; i < 110; ++i )
    {
        vec3  x = rd * t;
        float zw = x.z + fly;
        float k = floor( zw / Gap + 0.5 );
        vec3  q = vec3( x.xy, zw - k * Gap );
        float best = 1e9;
        float beat = 0.6 + 0.6 * pow( 0.5 + 0.5 * cos( 6.2831853 * ( k * 0.25 - audioBeatPhase ) ), 6.0 );
        float fade = exp( -0.12 * t ) * smoothstep( 0.05, 0.4, t );
        for ( int j = 0; j < 3; ++j )
        {
            float R = 1.2 * ( 1.0 + 0.9 * float( j ) );
            float rot = twist * k * ( 1.0 - 0.35 * float( j ) ) + run * ( j == 1 ? -1.0 : 1.0 ) + 1.3 * float( j );
            float tube = 0.03 * ( 1.0 + 0.6 * float( j ) );
            float da = openRing( q, R, n_a + float( j ), duty, rot ) - tube;
            float db = openRing( q, R, n_b + float( j ), duty, rot ) - tube;
            // the two gap counts cross-fade in light (a blend of their distances would show neither)
            float g = ( 1.0 - hm ) / ( 1.0 + pow( max( da, 0.0 ) * 30.0, 2.0 ) )
                      + hm / ( 1.0 + pow( max( db, 0.0 ) * 30.0, 2.0 ) );
            float shade = fract( k * 0.137 + float( j ) * 0.31 );
            col += famLight( fh, 0.15 + 0.7 * shade, 0.1 + 0.25 * g ) * g * beat * fade * 0.075;
            best = min( best, min( da, db ) );
        }
        t += clamp( 0.6 * best, 0.02, 0.3 );
        if ( t > 22.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
