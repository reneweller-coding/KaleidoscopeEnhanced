#version 330 core
/*****************************************************************************\
 *                              PrismBeamLattice.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PRISM BEAM LATTICE: a lattice of thin white beams of light along the three axes; at unseen prisms spaced along
 *  every beam it breaks -- a white core runs on, and beside it a narrow fan of coloured seams splays out and fades
 *  before the next prism -- and the eye flies through the crossing light.
 *
 *  The seams keep to a narrow band of hues round the photo's colour family, so the light stays white with only fine
 *  colour at its edges.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> the refraction angle glides with every chord change: the fans open and close
 *    audioSpread      -> a broad spectrum lights more of the lattice's beams
 *    audioAdvance     -> the flight and the light running down the beams (integrated)
 *    audioKick        -> the prisms flash (light)
 *
 *  Knobs: fanP (the fans' base width), beamP (the beams' brightness), hueP.  Distinct from DichroicPrismLaserField,
 *  which is a surface.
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
uniform float audioSpread;      ///< Spectral spread, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float fanP;  ///< Fan knob: the fans' base width, 0..1.
uniform float beamP; ///< Beam knob: the beams' brightness, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  One family of beams along an axis: the white core and the fan of seams after the last prism.
 *
 * @param s      The coordinate along the beams. (in)
 * @param w      The two coordinates across them. (in)
 * @param L      The beams' spacing across. (in)
 * @param P      The prisms' spacing along. (in)
 * @param ang    The fan's half angle. (in)
 * @param share  How many of the beams are lit (0..1). (in)
 * @param seed   The family's own offset. (in)
 * @param fan    Returns the seams' light (x) and their place across the fan (y, -1..1). (out)
 * @param dist   Returns the distance to the core or the nearest seam (for the step). (out)
 *
 * @return
 *   The core's light.
 **/
float beamFamily( float s, vec2 w, float L, float P, float ang, float share, float seed, out vec2 fan, out float dist )
{
    vec2  id = floor( w / L + 0.5 );
    vec2  q = w - id * L;
    float hb = fract( sin( dot( id, vec2( 12.9898, 78.233 ) ) + seed ) * 43758.5453 );
    float lit = smoothstep( hb - 0.1, hb + 0.1, share );
    float k = floor( s / P + hb );
    float u = s - ( k - hb ) * P;                            // distance past the last prism, 0..P
    float fan_a = 6.2831853 * fract( hb * 7.3 + k * 0.618 ); // the fan's plane round the beam
    vec2  fd = vec2( cos( fan_a ), sin( fan_a ) );
    float across = dot( q, fd ), off = dot( q, vec2( -fd.y, fd.x ) );
    float core = exp( -pow( length( q ) / 0.028, 2.0 ) ) + 0.1 * 0.0008 / ( 0.0008 + dot( q, q ) );
    float spread = u * tan( ang );
    float seams = 0.0, place = 0.0;
    dist = length( q );
    for ( int j = -2; j <= 2; ++j )
    {
        float y = spread * ( 0.6 + 0.2 * float( j ) ); // each seam a little further out
        float dj = length( vec2( across - y, off ) );
        dist = min( dist, dj );
        float g = exp( -pow( dj / 0.016, 2.0 ) ) * smoothstep( 0.0, 0.3, u ) * smoothstep( P, 0.6 * P, u );
        seams += g;
        place += g * float( j ) * 0.5;
    }
    fan = vec2( seams, place / max( seams, 1e-4 ) ) * lit;
    return core * lit;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float L = 1.8, P = 4.0;
    float       h = max( audioHarmAdvance, 0.0 );
    float       ang = ( 0.04 + 0.04 * clamp( fanP, 0.0, 1.0 ) )
                      * ( 1.0 + 0.5 * sin( 0.8 * h ) + 0.2 * sin( 0.33 * h + 1.0 ) );
    float       share = 0.45 + 0.5 * clamp( audioSpread, 0.0, 1.0 );
    float       beam_l = 0.6 + 0.6 * clamp( beamP, 0.0, 1.0 );
    float       kick = clamp( audioKick, 0.0, 1.0 );
    float       run = 0.6 * audioAdvance + 0.04 * sceneTime;
    float       fly = 0.4 * sceneTime + 1.6 * audioAdvance;
    vec3 ro = vec3( 0.25 * L + 0.15 * sin( 0.04 * fly ), 0.25 * L + 0.12 * cos( 0.035 * fly ), fly ); // clear of every
                                                                                                      // beam
    vec3 rd = normalize( vec3( p, 1.1 ) );
    rd.xz = rot2( 0.35 * sin( 0.021 * sceneTime ) ) * rd.xz;
    rd.yz = rot2( 0.25 * sin( 0.017 * sceneTime + 1.0 ) ) * rd.yz;
    rd.xy = rot2( 0.012 * sceneTime ) * rd.xy;
    vec3  col = vec3( 0.0 );
    float t = 0.1;
    for ( int i = 0; i < 140; ++i )
    {
        vec3  x = ro + rd * t;
        vec2  fx, fy, fz;
        float ex, ey, ez;
        float cx = beamFamily( x.x, x.yz, L, P, ang, share, 0.0, fx, ex );
        float cy = beamFamily( x.y, x.zx, L, P, ang, share, 1.7, fy, ey );
        float cz = beamFamily( x.z + 0.5 * L, x.xy + 0.5 * L, L, P, ang, share, 3.1, fz, ez );
        float pulse = 0.75 + 0.25 * sin( 0.9 * ( x.x + x.y + x.z ) - 6.2831853 * run );
        vec3  white = famLight( fh, 0.5, 0.85 );
        vec3  c = white * ( cx + cy + cz ) * pulse * beam_l;
        c += famLight( fh + 0.06 * fx.y, 0.5 + 0.4 * fx.y, 0.25 ) * fx.x * ( 1.0 + 2.0 * kick );
        c += famLight( fh + 0.06 * fy.y, 0.5 + 0.4 * fy.y, 0.25 ) * fy.x * ( 1.0 + 2.0 * kick );
        c += famLight( fh + 0.06 * fz.y, 0.5 + 0.4 * fz.y, 0.25 ) * fz.x * ( 1.0 + 2.0 * kick );
        float fade = exp( -0.06 * t ) * smoothstep( 0.1, 0.6, t );
        col += c * fade * 0.3 * clamp( 0.6 * min( ex, min( ey, ez ) ), 0.008, 0.35 ) / 0.05;
        t += clamp( 0.6 * min( ex, min( ey, ez ) ), 0.008, 0.35 );
        if ( t > 30.0 )
            break;
    }
    col += famCol( fh, 0.5 ) * 0.012;
    finish( col );
}
