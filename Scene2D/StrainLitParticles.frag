#version 330 core
/*****************************************************************************\
 *                              StrainLitParticles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  STRAIN LIT PARTICLES: a sea of tiny particles that light up where the water shears them, like bioluminescent
 *  plankton in an eddy field: the stirring vortices themselves stay dark, but round their cores and between
 *  neighbouring vortices, where the flow pulls the water apart, the particles glow.
 *
 *  The flow is a set of point vortices with soft cores (Lamb-Oseen); its strain rate at each particle -- the size
 *  of the velocity gradient's symmetric part, from the stream function's second derivatives -- is the particle's
 *  light.  The particles sit on a jittered grid and drift a little with the flow.  Their light is shades of one
 *  colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance   -> the vortices wander (integrated) and the particles drift
 *    audioOnset     -> the glow flares where the vortices shear (light; it surged the vortices' strength, and
 *                      the particles, which drift with the flow, jerked on every beat -- 02.12.2026)
 *    audioSwell      -> the vortices' strength
 *    audioRoughness -> the cores' size (the water's viscosity): rough sound, tighter vortices
 *
 *  Knobs: vortexP (how many vortices), grainP (the particles' density), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float vortexP; ///< Vortex knob: how many vortices, 0..1.
uniform float grainP;  ///< Grain knob: the particles' density, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  The strain rate of the vortex field at a point.
 *
 * @param x     The point. (in)
 * @param n     How many vortices. (in)
 * @param t     The vortices' wander. (in)
 * @param core  The cores' radius. (in)
 * @param gain  The vortices' strength. (in)
 * @param vel   Returns the velocity there. (out)
 *
 * @return
 *   The strain rate.
 **/
float strain( vec2 x, float n, float t, float core, float gain, out vec2 vel )
{
    float sxx = 0.0, sxy = 0.0;
    vel = vec2( 0.0 );
    for ( int k = 0; k < 8; ++k )
    {
        float fk = float( k );
        if ( fk >= n )
            break;
        vec2  c = vec2( 0.8 * sin( t * ( 0.3 + 0.07 * fk ) + 2.1 * fk ),
                        0.45 * cos( t * ( 0.25 + 0.05 * fk ) + 1.3 * fk ) );
        float G = gain * ( mod( fk, 2.0 ) > 0.5 ? -1.0 : 1.0 ) * ( 0.6 + 0.4 * fract( fk * 0.618 ) );
        vec2  d = x - c;
        float r2 = dot( d, d ) + 1e-5;
        float e = 1.0 - exp( -r2 / ( core * core ) );
        // the velocity of a Lamb-Oseen vortex: G / (2 pi r) (1 - e^(-r^2/a^2)), round the centre
        vel += G / 6.2831853 * e / r2 * vec2( -d.y, d.x );
        // its strain: grows like G / r^2 outside the core, vanishes at the centre
        float s = G / 6.2831853 * ( 2.0 * e / r2 - 2.0 * exp( -r2 / ( core * core ) ) / ( core * core ) ) / r2;
        sxx += s * d.x * d.y;
        sxy += s * 0.5 * ( d.y * d.y - d.x * d.x );
    }
    return sqrt( sxx * sxx + sxy * sxy );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float n = floor( 4.0 + 4.0 * clamp( vortexP, 0.0, 1.0 ) );
    float S = 0.03 - 0.012 * clamp( grainP, 0.0, 1.0 );
    float t = 0.05 * sceneTime + 0.2 * audioAdvance;
    float core = 0.05 + 0.08 * ( 1.0 - clamp( audioRoughness, 0.0, 1.0 ) );
    float gain = 0.12 * ( 1.0 + 1.2 * clamp( audioSwell, 0.0, 1.0 ) );
    vec3  col = famCol( fh, 0.45 ) * 0.012;
    vec2  g0 = floor( p / S );
    for ( int k = 0; k < 9; ++k )
    {
        vec2  cid = g0 + vec2( float( k % 3 ) - 1.0, float( k / 3 ) - 1.0 );
        float hc = fract( sin( dot( cid, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        vec2  base = ( cid + vec2( fract( hc * 7.3 ), fract( hc * 3.1 ) ) ) * S;
        vec2  vel;
        float s = strain( base, n, t, core, gain, vel );
        vec2  at = base + vel * 0.15; // a little drift with the flow
        float d = length( p - at );
        float size = 0.0035 + 0.002 * fract( hc * 5.7 );
        float lit = smoothstep( 0.1, 1.2, s * 3.0 * ( 1.0 + 0.8 * clamp( audioOnset, 0.0, 1.0 ) ) );
        col += famLight( fh, 0.3 + 0.4 * hc, 0.5 * lit )
               * ( smoothstep( size, size * 0.5, d ) + 0.2 * exp( -d / ( size * 2.0 ) ) ) * ( 0.06 + 2.2 * lit );
    }
    finish( col );
}
