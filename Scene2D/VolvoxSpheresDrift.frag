#version 330 core
/*****************************************************************************\
 *                              VolvoxSpheresDrift.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VOLVOX SPHERES DRIFT: a field of green Volvox colonies drifting at many depths, each a clear turning sphere
 *  studded with tiny cells, carrying daughter spheres inside it and granddaughters inside those; over each phrase
 *  the daughters divide in two and close up again.
 *
 *  A sphere is seen as a disc whose surface points are turned by its spin; its cells are a latitude-longitude grid
 *  of dots on the turned surface, its rim glows like a thin shell; the daughters circle inside it and split along
 *  their own axis as the phrase goes on.  The spheres are drawn far to near, each a little clear.  The green is
 *  pulled a little toward the photo's hue.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the spheres turn and drift (integrated)
 *    audioPhrasePos -> the daughters divide in two over each phrase and close up again
 *    audioSwell     -> the colonies' glow
 *
 *  Knobs: sphereP (how many spheres), cellP (how fine the surface cells are), hueP.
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
uniform float audioChromaHue; ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                              ///< 0..1 level.
uniform float audioPhase;     ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sphereP; ///< Sphere knob: how many spheres, 0..1.
uniform float cellP;   ///< Cell size knob, 0..1.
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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float N = floor( 8.0 + 4.0 * clamp( sphereP, 0.0, 1.0 ) );
    float cells = 8.0 + 6.0 * clamp( cellP, 0.0, 1.0 );
    float spin = 0.06 * sceneTime + 0.25 * audioAdvance;
    float drift = 0.02 * sceneTime + 0.08 * audioAdvance;
    float split = 0.5 - 0.5 * cos( 6.2831853 * clamp( audioPhrasePos, 0.0, 1.0 ) );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float gh = fract( 0.33 + 0.25 * ( fract( fh - 0.33 + 0.5 ) - 0.5 ) );
    vec3  col = famCol( gh, 0.45 ) * 0.02;
    for ( int i = 0; i < 12; ++i )
    {
        float fi = float( i );
        if ( fi >= N )
            break;
        float near = ( fi + 1.0 ) / N; // far to near
        float R = 0.09 + 0.24 * near * near;
        vec2  c = vec2( 1.6 * ( fract( fi * 0.7548777 + 0.3 ) - 0.5 ), 0.9 * ( fract( fi * 0.5698403 + 0.1 ) - 0.5 ) );
        c += vec2( 0.1 * sin( drift * ( 0.6 + 0.2 * near ) + 2.0 * fi ), 0.06 * cos( drift * 0.7 + 3.0 * fi ) );
        vec2  q = ( p - c ) / R;
        float r = length( q );
        if ( r > 1.05 )
            continue;
        float z = sqrt( max( 1.0 - r * r, 0.0 ) );
        vec3  n = vec3( q, z );
        float sp = spin * ( 0.7 + 0.5 * fract( fi * 0.37 ) ) + fi;
        n.xz = rot2( sp ) * n.xz;
        float lat = asin( clamp( n.y, -1.0, 1.0 ) ), lon = atan( n.z, n.x );
        // whole cells round the ball, between two numbers the one pattern melts into the other
        float n0 = floor( 2.0 * cells );
        vec2  cx = fract( lon / 6.2831853 * vec2( n0, n0 + 1.0 ) ) - 0.5;
        vec2  dd2 = smoothstep( 0.32, 0.18, sqrt( cx * cx + pow( fract( lat / 3.14159265 * cells ) - 0.5, 2.0 ) ) );
        float dots = mix( dd2.x, dd2.y, smoothstep( 0.25, 0.75, 2.0 * cells - n0 ) );
        float rim = pow( 1.0 - z, 2.0 );
        vec3  sc = famCol( gh, 0.5 ) * ( 0.06 + 0.5 * rim + 0.35 * dots * ( 0.4 + 0.6 * z ) );
        // the daughters circle inside, each splitting in two over the phrase; a granddaughter glows inside each half
        for ( int k = 0; k < 4; ++k )
        {
            float fk = float( k );
            float ak = sp * 0.7 + 1.5707963 * fk;
            vec2  dc = 0.45 * vec2( cos( ak ), 0.8 * sin( ak ) );
            vec2  ax = vec2( -sin( ak ), cos( ak ) );
            for ( int s = 0; s < 2; ++s )
            {
                vec2  hc = dc + ( float( s ) - 0.5 ) * 0.24 * split * ax;
                float dd = length( q - hc ) / ( 0.2 - 0.05 * split );
                sc += famCol( gh, 0.6 )
                      * ( smoothstep( 1.0, 0.85, dd ) * 0.25 + exp( -pow( ( dd - 0.9 ) / 0.1, 2.0 ) ) * 0.3 );
                sc += famLight( gh, 0.5, 0.4 ) * exp( -dd * dd / 0.05 ) * 0.5;
            }
        }
        float alpha = smoothstep( 1.02, 0.96, r ) * ( 0.45 + 0.4 * near );
        col = mix( col, sc * glow * ( 0.5 + 0.6 * near ), alpha );
    }
    finish( famExpose( col, 2.10, 1.00, 0.00, fh ) );
}
