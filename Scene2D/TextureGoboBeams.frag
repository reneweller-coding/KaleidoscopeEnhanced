#version 330 core
/*****************************************************************************\
 *                              TextureGoboBeams.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GOBO BEAMS: spotlights project the photo through haze: cones of coloured light reach across the room,
 *  and where they land on the back wall the photo appears in their pools, cut by the gobo's shape; the beams pan
 *  with the music's phase, brighten as it swells, and every section changes the gobos.
 *
 *  Four projectors hang above and near the eye, each aimed at a point on the wall that wanders; a place on the wall
 *  inside a cone shows the photo as the gobo throws it, and the haze along the ray glows where it crosses a cone
 *  (twelve samples per ray), coloured by the photo at that spot of the beam.  A section's gobo -- a round, a star,
 *  rings or bars -- is cross-faded over six seconds.  The light is the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase         -> the beams pan over the wall (integrated)
 *    audioSectionId/Age -> every section changes the gobos (cross-faded over six seconds)
 *    audioSwell         -> the beams' brightness
 *
 *  Knobs: coneP (the cones' width), hazeP (how thick the haze is), hueP.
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
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev; ///< Slot of the previous song section.
uniform float audioSectionAge;  ///< Seconds since the current song section began (starts over at every change).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float coneP; ///< Cone knob: the cones' width, 0..1.
uniform float hazeP; ///< Haze knob: how thick the haze is, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A gobo's mask at a place in the beam.
 *
 * @param q     The place across the beam (1 at the cone's edge). (in)
 * @param kind  The gobo (0 round, 1 star, 2 rings, 3 bars). (in)
 *
 * @return
 *   How much light passes (0..1).
 **/
float gobo( vec2 q, float kind )
{
    float r = length( q ), a = atan( q.y, q.x );
    float edge = 1.0 - smoothstep( 0.92, 1.0, r );
    if ( kind < 0.5 )
        return edge;
    if ( kind < 1.5 )
        return edge * smoothstep( 0.0, 0.08, 0.35 + 0.5 * pow( abs( cos( 2.5 * a ) ), 3.0 ) - r );
    if ( kind < 2.5 )
        return edge * smoothstep( 0.3, 0.6, 0.5 + 0.5 * cos( r * 20.0 ) );
    return edge * smoothstep( 0.2, 0.5, 0.5 + 0.5 * cos( q.x * 14.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float F = 1.1, ZW = 6.0;
    float       ta = tan( 0.2 + 0.12 * clamp( coneP, 0.0, 1.0 ) ); // the cones' half-angle tangent
    float       pan = 0.04 * sceneTime + 0.5 * audioPhase;
    float       m = smoothstep( 0.0, 6.0, audioSectionAge );
    float       k_a = mod( max( audioSectionPrev, 0.0 ), 4.0 ), k_b = mod( max( audioSectionId, 0.0 ), 4.0 );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3        rd = vec3( p / F, 1.0 ); // the ray, z = 1 per unit along
    vec3        wall = rd * ZW;
    vec3        col = tone( imgLod( vec2( 0.5 ) + wall.xy * 0.08, 5.0 ), fh ) * 0.04; // the dark wall
    float       haze = 0.05 + 0.08 * clamp( hazeP, 0.0, 1.0 );
    for ( int k = 0; k < 4; ++k )
    {
        float fk = float( k );
        vec3  S = vec3( -1.5 + fk, 1.4, 0.6 ); // the projector
        vec2  tgt = vec2( 2.6 * sin( pan + 1.7 * fk ), 1.4 * sin( 0.7 * pan + 2.3 * fk + 1.0 ) - 0.1 );
        vec3  ax = normalize( vec3( tgt, ZW ) - S );
        vec3  u = normalize( cross( ax, vec3( 0.0, 1.0, 0.0 ) ) ), v = cross( u, ax );
        // the pool on the wall
        vec3  dw = wall - S;
        float along = dot( dw, ax );
        vec2  q = vec2( dot( dw, u ), dot( dw, v ) ) / ( along * ta );
        float mask = ( 1.0 - m ) * gobo( q, k_a ) + m * gobo( q, k_b );
        vec3  img = tone(
            imgLod( 1.0 - abs( fract( 0.5 * ( vec2( 0.5 ) + q * 0.35 + vec2( 0.23, 0.31 ) * fk ) ) * 2.0 - 1.0 ), 1.5 ),
            fh );
        col += img * mask * 0.8 * glow * step( 0.0, along );
        // the haze where the ray crosses the cone
        for ( int s = 0; s < 12; ++s )
        {
            float t = ZW * ( float( s ) + 0.5 + 0.5 * hash21( gl_FragCoord.xy + float( s ) ) ) / 12.0;
            vec3  x = rd * t - S;
            float al = dot( x, ax );
            if ( al <= 0.0 )
                continue;
            vec2  qs = vec2( dot( x, u ), dot( x, v ) ) / ( al * ta );
            float ms = ( 1.0 - m ) * gobo( qs, k_a ) + m * gobo( qs, k_b );
            vec3  c = tone(
                imgLod( 1.0 - abs( fract( 0.5 * ( vec2( 0.5 ) + qs * 0.35 + vec2( 0.23, 0.31 ) * fk ) ) * 2.0 - 1.0 ),
                        3.5 ),
                fh );
            col += c * ms * haze * glow / ( 0.6 + 0.15 * al );
        }
    }
    finish( famExpose( col, 1.45, 1.00, 0.00, fh ) );
}
