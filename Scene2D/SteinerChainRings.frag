#version 330 core
/*****************************************************************************\
 *                              SteinerChainRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STEINER CHAIN RINGS: Steiner chains: rings of circles rolling between two circles, each touching its two
 *  neighbours and both circles, the inner circle sitting off-centre so the rings swell on one side and shrink on
 *  the other -- and the same chain again inside every circle of the chain and inside the inner circle, all glowing;
 *  the whole figure is mirrored outward, so it fills the picture.
 *
 *  A Steiner chain is a concentric ring of circles moved by a Moebius map of the disc: the picture's point is
 *  mapped back into the concentric frame, measured there and the distance scaled by the map's stretch.  The number
 *  of circles changes with the chords (cross-faded).  The rings are shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance     -> the chains roll (integrated) and the inner circle wanders
 *    audioHarmAdvance -> the number of circles in the chain changes with the chords (cross-faded)
 *    audioSwell       -> the rings' glow
 *
 *  Knobs: offP (how far off-centre the inner circle sits), countP (the base number of circles), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float offP;   ///< Off knob: how far off-centre the inner circle sits, 0..1.
uniform float countP; ///< Count knob: the base number of circles, 0..1.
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

/**  The scene's light lifted toward a fuller picture (22.10.2026: the 400 new scenes were half as bright as the old
 * ones): a gain, a gamma below one that widens the glows' soft falloffs, and a faint haze of the colour family that
 * drifts slowly where the picture is dark.
 *
 * @param col   The scene's light. (in)
 * @param gain  The gain. (in)
 * @param gam   The gamma: 1 keeps the falloffs, below 1 widens them. (in)
 * @param haze  The haze's strength (0: none). (in)
 * @param h     The family's hue. (in)
 *
 * @return
 *   The light.
 *
 * The lift starts above a toe of 0.02, so a scene's flat dark ground stays dark instead of turning into a flat coloured
 * wash.  Each scene's values come from its catalogue frames.
 **/
vec3 famExpose( vec3 col, float gain, float gam, float haze, float h )
{
    const float Toe = 0.02;
    vec3        c = max( col, vec3( 0.0 ) );
    col = min( c, vec3( Toe ) ) + gain * pow( max( c - Toe, vec3( 0.0 ) ), vec3( gam ) );
    vec2  q = screenP();
    float n = fbm( 1.1 * q + vec2( 0.011, -0.007 ) * sceneTime );
    vec3  mist = famCol( h, 0.3 + 0.4 * n ) * haze * ( 0.45 + 0.55 * n );
    return col + mist * ( 1.0 - smoothstep( 0.0, 0.25, luma( col ) ) );
}

/**  The light of a concentric Steiner chain in the unit disc (and of its two bounding circles).
 *
 * @param w     The point in the chain's frame. (in)
 * @param n     The number of circles. (in)
 * @param roll  The chain's roll. (in)
 * @param px    One pixel in the chain's frame's units. (in)
 *
 * @return
 *   x the light, y the index of the nearest chain circle (z its inside: 1 inside), w the inner circle's inside.
 **/
vec4 chain( vec2 w, float n, float roll, float px )
{
    float s = sin( 3.14159265 / n );
    float d = 1.0 / ( 1.0 + s ), rho = s * d, r1 = d - rho;
    float k = mod( floor( ( atan( w.y, w.x ) - roll ) * n / 6.2831853 + 0.5 ), n ); // (one number per circle, all the
                                                                                    // way round)
    float ak = roll + 6.2831853 * k / n;
    vec2  c = d * vec2( cos( ak ), sin( ak ) );
    float dc = abs( length( w - c ) - rho );
    float di = abs( length( w ) - r1 ), dout = abs( length( w ) - 1.0 );
    float wd = 1.5 * px;
    float light = exp( -pow( dc / wd, 2.0 ) ) + 0.7 * exp( -pow( di / wd, 2.0 ) ) + 0.7 * exp( -pow( dout / wd, 2.0 ) );
    return vec4( light, k, step( length( w - c ), rho ), step( length( w ), r1 ) );
}

/**  A Moebius map of the unit disc: moves the point a to the centre.
 *
 * @param z  The point. (in)
 * @param a  The point that goes to the centre. (in)
 *
 * @return
 *   (z - a) / (1 - conj(a) z).
 **/
vec2 mobius( vec2 z, vec2 a )
{
    vec2 num = z - a;
    vec2 den = vec2( 1.0 - ( a.x * z.x + a.y * z.y ), -( a.x * z.y - a.y * z.x ) );
    return vec2( num.x * den.x + num.y * den.y, num.y * den.x - num.x * den.y ) / dot( den, den );
}

/**  The nested chains for one circle count.
 *
 * @param z     The point in the outer disc's frame. (in)
 * @param n     The number of circles. (in)
 * @param roll  The chains' roll. (in)
 * @param a     The point the Moebius map sends to the centre. (in)
 * @param px    One pixel in the disc's units. (in)
 *
 * @return
 *   The light.
 **/
float nested( vec2 z, float n, float roll, vec2 a, float px )
{
    vec2  w = mobius( z, a );
    vec2  den = vec2( 1.0 - ( a.x * z.x + a.y * z.y ), -( a.x * z.y - a.y * z.x ) );
    float stretch = ( 1.0 - dot( a, a ) ) / dot( den, den ); // |dw/dz|
    vec4  c1 = chain( w, n, roll, px * stretch );
    float light = c1.x;
    // the same chain inside the chain circle, or inside the inner circle
    float s = sin( 3.14159265 / n );
    float d = 1.0 / ( 1.0 + s ), rho = s * d, r1 = d - rho;
    if ( c1.z > 0.5 )
    {
        float ak = roll + 6.2831853 * c1.y / n;
        vec2  w2 = ( w - d * vec2( cos( ak ), sin( ak ) ) ) / rho;
        light += 0.75 * chain( w2, n, -1.7 * roll + c1.y, px * stretch / rho ).x;
    }
    else if ( c1.w > 0.5 )
    {
        light += 0.75 * chain( w / r1, n, -1.3 * roll, px * stretch / r1 ).x;
    }
    return light;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float rr = 0.62;
    float run = 0.03 * sceneTime + 0.12 * audioAdvance;
    float h = max( audioHarmAdvance, 0.0 );
    float hk = floor( h ), hm = smoothstep( 0.15, 0.85, h - hk );
    float n0 = 6.0 + floor( 3.0 * clamp( countP, 0.0, 1.0 ) );
    float n_a = n0 + mod( hk, 4.0 ), n_b = n0 + mod( hk + 1.0, 4.0 );
    float off = 0.15 + 0.3 * clamp( offP, 0.0, 1.0 );
    vec2  a = off * vec2( cos( 0.3 * run ), 0.7 * sin( 0.23 * run ) );
    vec2  z = p / rr;
    float px = 1.0 / ( resolution.y * rr );
    float outside = 0.0;
    float zz = dot( z, z );
    if ( zz > 1.0 )
    {
        px *= zz;
        z /= zz;
        outside = 1.0;
    } // mirrored outward by inversion
    float light = ( 1.0 - hm ) * nested( z, n_a, run, a, px ) + hm * nested( z, n_b, run, a, px );
    float glow = ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) ) * ( 1.0 - 0.35 * outside );
    vec3  col = famCol( fh, 0.45 ) * 0.02 + famLight( fh, 0.4 + 0.2 * outside, 0.6 ) * light * glow;
    finish( famExpose( col, 1.85, 0.80, 0.00, fh ) );
}
