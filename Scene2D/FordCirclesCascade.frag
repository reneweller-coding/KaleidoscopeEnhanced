#version 330 core
/*****************************************************************************\
 *                              FordCirclesCascade.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FORD CIRCLES CASCADE: above every fraction p/q stands a circle of diameter 1/q^2 touching the real line --
 *  Ford's circles, which touch but never overlap, a rain of circles growing ever denser toward the line.
 *
 *  The view flows toward the golden ratio along a hyperbolic motion of the modular group: after one period the
 *  picture is the same set of circles again, so the cascade falls forever without a seam.  Mirrored about the real
 *  line; each circle shows the photo, tinted by its denominator.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance    -> the flow toward the golden ratio (integrated)
 *    audioMelodyPitch -> a melody note lights the circles whose fraction is nearest its pitch (light)
 *    audioSwell      -> the circles' rims thicken
 *    audioKick       -> the rims flash (light)
 *
 *  Knobs: speedP (the flow's speed), viewP (how wide the view), photoP (photo share), hueP.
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
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioMelodyPitch; ///< Pitch of the melody, 0..1 over the tracked range.

uniform float speedP; ///< Speed knob, 0..1.
uniform float viewP;  ///< View knob: how wide the view, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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

/**  Complex division.
 *
 * @param a  The numerator. (in)
 * @param b  The denominator. (in)
 *
 * @return
 *   a / b.
 **/
vec2 cdivF( vec2 a, vec2 b )
{
    return vec2( a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y ) / max( dot( b, b ), 1e-12 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    const float phi = 1.6180340, phi_c = -0.6180340; // the fixed points of z -> (2z + 1) / (z + 1)
    float       wide = 0.25 + 0.5 * clamp( viewP, 0.0, 1.0 );
    vec2 w = vec2( phi + p.x * wide, abs( p.y ) * wide + 1e-4 ); // the view near phi, mirrored about the real line
    // the hyperbolic flow: in u = (z - phi) / (z - phi'), the map acts as u -> phi^-4 u; a fraction t of it
    float t = fract( ( 0.03 + 0.08 * clamp( speedP, 0.0, 1.0 ) ) * sceneTime + 0.01 * audioAdvance );
    vec2  u = cdivF( w - vec2( phi, 0.0 ), w - vec2( phi_c, 0.0 ) ) * exp( 4.0 * log( phi ) * t );
    vec2  z = cdivF( vec2( phi, 0.0 ) - phi_c * u, vec2( 1.0, 0.0 ) - u );
    // reduce z by the modular group, keeping the matrix: the cusp p/q whose horocycle (Ford circle) holds z
    float a = 1.0, b = 0.0, c = 0.0, d = 1.0; // z0 = (a z + b) / (c z + d) as we go
    vec2  zz = z;
    for ( int i = 0; i < 40; ++i )
    {
        float n = floor( zz.x + 0.5 );
        zz.x -= n; // z -> z - n
        a -= n * c;
        b -= n * d;
        if ( dot( zz, zz ) >= 1.0 )
            break;
        zz = cdivF( vec2( -1.0, 0.0 ), zz ); // z -> -1 / z
        float a2 = -c, b2 = -d;
        c = a;
        d = b;
        a = a2;
        b = b2;
    }
    // zz = M z with M = [[a, b], [c, d]]: z sits in the Ford circle of the cusp M^-1(inf) = -d / c when Im zz > 1
    float qd = abs( c ), pn = -d * sign( c + 1e-9 );
    bool  inside = zz.y > 1.0;
    float rim = inside ? smoothstep( 1.0, 1.0 + 0.05 + 0.15 * clamp( audioSwell, 0.0, 1.0 ), zz.y ) : 0.0;
    float qq = max( qd, 1.0 );
    // The cusp's key: its place within one turn of the zoom's flow.  In u = ( x - phi ) / ( x - phi' ) the zoom's
    // map multiplies by phi^-4, so the logarithm of |u| over 4 ln phi, taken modulo 1, is the same for a cusp and
    // for the cusp the map sends it to (and its side of phi stays).  Until 03.12.2026 a circle took its photo, its
    // tone and its note from the fraction p / q itself: after every turn of the zoom the same picture stood there
    // with every circle another colour -- a jump every 18 s at rest (the review bench with the scene alone for
    // 78 s; in 25 s it had not shown).
    float uc = ( pn / qq - phi ) / ( pn / qq - phi_c );
    float key = fract( log( abs( uc ) + 1e-9 ) / ( 4.0 * log( phi ) ) + ( uc < 0.0 ? 0.5 : 0.0 ) );
    vec2  uv = vec2( zz.x * 0.5 + 0.5, 1.0 / zz.y );
    vec3  photo = imgLod( uv * vec2( 1.0, 0.8 ) + vec2( fract( key * 3.7 ), 0.1 ), 0.5 );
    vec3  tone = imgPalette( fract( key * 2.3 ) + 0.03 * audioPhase );
    float note = exp( -pow( ( key - clamp( audioMelodyPitch, 0.0, 1.0 ) ) * 40.0, 2.0 ) );
    vec3  col = inside ? mix( tone * 1.1, photo, 0.4 + 0.5 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.5 + 0.6 * rim )
                       : imgLod( p * 0.7 + 0.5, 3.0 ) * 0.08;
    col += inside ? mix( tone, vec3( 1.0 ), 0.5 )
                        * ( ( 1.0 - rim ) * ( 0.4 + 0.6 * clamp( audioKick, 0.0, 1.0 ) ) + 0.5 * note )
                  : vec3( 0.0 );
    finish( col );
}
