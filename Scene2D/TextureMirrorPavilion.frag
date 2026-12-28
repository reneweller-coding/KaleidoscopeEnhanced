#version 330 core
/*****************************************************************************\
 *                              TextureMirrorPavilion.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE MIRROR PAVILION: inside a pavilion walled with mirror plates, each plate showing its own piece of the
 *  photo; the plates tilt in waves with the rhythm, so the pieces slide and the light glints across the walls.
 *
 *  The pavilion is seen as a deep room: the back wall and the side walls are grids of square plates in steel
 *  frames; a plate's tilt is a wave of the counted beats running over the grid, and the tilt shifts the reflected
 *  piece of the photo and turns a highlight on or off.  The photo is calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase -> the plates tilt in waves, one wave a beat (counted)
 *    audioSwell     -> the glints' strength
 *
 *  Knobs: plateP (the plates' size), tiltP (how far they tilt), hueP.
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
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float plateP; ///< Plate knob: the plates' size, 0..1.
uniform float tiltP;  ///< Tilt knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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


/**  The state pass: the beats counted by summing the beat phase's steps.
 *
 * @return
 *   x the beats so far, y the last beat phase, 0, 1.
 **/
vec4 stateStep()
{
    float bp = clamp( audioBeatPhase, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( 0.0, bp, 0.0, 1.0 );
    vec4  old = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float d = fract( bp - old.y + 1.0 );
    if ( d > 0.5 )
        d = 0.0;
    return vec4( mod( old.x + d, 4096.0 ), bp, 0.0, 1.0 );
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

/**  A wall of mirror plates at a place.
 *
 * @param q      The place on the wall (in wall units). (in)
 * @param S      A plate's size. (in)
 * @param wall   Which wall (for the pieces of the photo). (in)
 * @param beats  The beats so far. (in)
 * @param tilt   How far the plates tilt. (in)
 * @param px     A pixel on the wall. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The light.
 **/
vec3 plates( vec2 q, float S, float wall, float beats, float tilt, float px, float fh )
{
    vec2  g = q / S;
    vec2  cell = floor( g );
    vec2  l = fract( g ) - 0.5;
    float wave = sin( 6.2831853 * ( beats * 0.5 - 0.12 * ( cell.x + cell.y ) ) + wall );
    vec2  t = tilt * vec2( wave, cos( 6.2831853 * ( beats * 0.5 - 0.1 * cell.x ) + wall ) );
    vec2 uv = vec2( 0.5 ) + ( cell + 0.5 ) * S * vec2( 0.18, 0.3 ) + vec2( 0.31, 0.17 ) * wall + t * 0.35 + l * S * 0.3;
    vec3  piece = mix( tone( imgLod( uv, 2.5 ), fh ), richOf( uv, 2.5 ), 0.6 );
    float glint = pow( max( 1.0 - length( t - vec2( 0.25, 0.15 ) ) * 3.0, 0.0 ), 4.0 );
    float frame = 1.0 - smoothstep( 0.44 - px / S, 0.44 + px / S, max( abs( l.x ), abs( l.y ) ) );
    vec3  steel = famCol( fh, 0.4 ) * 0.12;
    return mix( steel,
                piece * ( 0.6 + 0.3 * wave * tilt * 3.0 )
                    + famLight( fh, 0.6, 0.85 ) * glint * ( 0.5 + 0.8 * clamp( audioSwell, 0.0, 1.0 ) ),
                frame );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2        p = screenP();
    float       fh = famHue();
    const float F = 1.0, WX = 1.1, WY = 0.7, ZB = 3.0;
    vec4        st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float       dl = fract( clamp( audioBeatPhase, 0.0, 1.0 ) - st.y + 1.0 );
    float       beats = st.x + ( dl < 0.5 ? dl : 0.0 ); // the count carried on to this frame
    float       S = 0.22 + 0.14 * clamp( plateP, 0.0, 1.0 );
    float       tilt = 0.08 + 0.12 * clamp( tiltP, 0.0, 1.0 );
    // which surface: the back wall, the side walls, the floor or the ceiling, whichever the ray meets first
    float zx = WX * F / max( abs( p.x ), 1e-4 ), zy = WY * F / max( abs( p.y ), 1e-4 );
    float z = min( min( zx, zy ), ZB );
    vec3  col;
    if ( z >= ZB )
    {
        vec2 q = p * ZB / F;
        col = plates( q + vec2( 5.0, 5.0 ), S, 0.0, beats, tilt, ZB / F / resolution.y, fh );
    }
    else if ( zx < zy )
    {
        vec2 q = vec2( z, p.y * z / F );
        col = plates( q + vec2( 5.0, 5.0 ), S, sign( p.x ) + 2.0, beats, tilt, z * z / ( WX * F ) / resolution.y, fh );
    }
    else
    {
        vec2 q = vec2( p.x * z / F, z );
        col = plates( q + vec2( 5.0, 5.0 ), S, sign( p.y ) + 5.0, beats, tilt, z * z / ( WY * F ) / resolution.y, fh )
              * 0.8;
    }
    col *= exp( -0.12 * z );
    finish( col );
}
