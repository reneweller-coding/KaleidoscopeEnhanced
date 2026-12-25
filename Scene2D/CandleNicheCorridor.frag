#version 330 core
/*****************************************************************************\
 *                              CandleNicheCorridor.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CANDLE NICHE CORRIDOR: an endless corridor with arched niches in its walls, a flame burning in every one; the
 *  flames breathe with the music and the warm light pools on the stone around them and on the floor below, and when
 *  the music strikes, a draught runs down the corridor and the flames flare one after another into the distance.
 *
 *  The walls are the planes beside the eye; the niches stand at a fixed step, the two walls offset by half a step;
 *  each flame is a soft teardrop that sways steadily and lights the wall with a falloff from its niche.  The
 *  draught is the onset of as long ago as it needed to reach the flame (the scene keeps four seconds of onsets in a
 *  field of its own).  The stone is the photo, calmed toward one warm colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset   -> a draught: the flames flare one after another down the corridor (kept for four seconds)
 *    audioSwell   -> the flames breathe: their size and their light
 *    audioAdvance -> the walk down the corridor (integrated)
 *
 *  Knobs: stepP (the niches' spacing), flameP (the flames' size), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float stepP;  ///< Step knob: the niches' spacing, 0..1.
uniform float flameP; ///< Flame knob: the flames' size, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 256 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The field filtered at a coordinate in cells (linear, wrapped).
 *
 * @param c  The coordinate in cells (cell centres at .5). (in)
 *
 * @return
 *   The interpolated state.
 *
 * Outside the state pass it lies between the step before and the newest by the share of the next step already due
 * (stateFrac): the field takes its steps at its own rate, and shown as the newest alone it moved on unevenly -- one
 * step in one frame, two in the next (WaveSpeedPhotoTank, the shimmer measure 0.85 on the catalogue bench, 04.12.2026).
 **/
vec4 stLin( vec2 c )
{
    vec4 now = texture( texState, c / stateRes );
    return statePass == 1 ? now : mix( texture( texStatePrev, c / stateRes ), now, clamp( stateFrac, 0.0, 1.0 ) );
}
/**  The state pass: the onsets of the last four seconds, the newest in cell 0.
 *
 * @return
 *   x the onset, 0, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 c = stCell();
    if ( c.x == 0 )
        return vec4( clamp( audioOnset, 0.0, 1.0 ), 0.0, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( 0.0 );
    return texelFetch( texState, ivec2( c.x - 1, 0 ), 0 );
}

/**  The music's onset as it was a while ago.
 *
 * @param age  How long ago, in seconds. (in)
 *
 * @return
 *   The onset then (0 beyond four seconds).
 **/
float onsetAgo( float age )
{
    return stLin( vec2( clamp( age * 60.0 - stateFrac, 0.0, 254.0 ) + 0.5, 0.5 ) ).r
           * ( 1.0 - smoothstep( 3.6, 4.2, age ) );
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

/**  The signed distance to a niche's outline (an arch over a rectangle).
 *
 * @param dz  Along the wall from the niche's middle. (in)
 * @param ny  Up from the niche's foot. (in)
 * @param hw  The niche's half width. (in)
 *
 * @return
 *   The distance, negative inside.
 **/
float nicheD( float dz, float ny, float hw )
{
    return ny < 0.45 ? max( abs( dz ) - hw, -ny ) : length( vec2( dz, ny - 0.45 ) ) - hw;
}

/**  How big a flame burns: its breath and the draught that reaches it.
 *
 * @param dist  How far ahead the flame is. (in)
 * @param fs    The flames' size. (in)
 *
 * @return
 *   The flame's size.
 **/
float flameSize( float dist, float fs )
{
    return fs * ( 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) + 0.5 * onsetAgo( max( dist, 0.0 ) / 4.0 ) );
}

/**  A wall with its niches and flames.
 *
 * @param zw    The place along the corridor. (in)
 * @param y     The height (floor at 0). (in)
 * @param side  Which wall (-1 left, +1 right). (in)
 * @param S     The niches' spacing. (in)
 * @param walk  The walk so far. (in)
 * @param fs    The flames' size. (in)
 * @param px    A pixel on the wall. (in)
 * @param fh    The family's hue. (in)
 *
 * @return
 *   The wall's light.
 **/
vec3 wall( float zw, float y, float side, float S, float walk, float fs, float px, float fh )
{
    const float YN = 0.55, HW = 0.16; // the niches' foot and half width
    float       off = side > 0.0 ? 0.0 : 0.5 * S;
    float       zo = zw - off;
    float       k = floor( zo / S + 0.5 );
    float       dz = zo - k * S, ny = y - YN;
    vec3        warm = famLight( fh, 0.75, 0.35 );
    vec3 stone = tone( imgLod( 1.0 - abs( fract( 0.5 * ( vec2( zw * 0.13, y * 0.4 + 0.3 ) ) ) * 2.0 - 1.0 ), 2.0 ), fh )
                 * 0.35;
    float       light_sum = 0.0;
    for ( int j = -1; j <= 1; ++j )
    {
        float kj = k + float( j );
        float f = flameSize( kj * S + off - walk, fs );
        vec2  fp = vec2( zo - kj * S, ny - 0.12 );
        light_sum += f * exp( -dot( fp, fp ) / ( 0.08 + 0.15 * f ) );
    }
    vec3 col = stone * 0.25 + stone * warm * light_sum * 3.0;
    // the niche: an arched recess, darker, warm inside, its rim catching the light
    float dn = nicheD( dz, ny, HW );
    col = mix( col, stone * 0.4 + warm * 0.25 * light_sum, 1.0 - smoothstep( -px, px, dn ) );
    col += warm * 0.3 * exp( -pow( dn / ( 2.0 * px + 0.004 ), 2.0 ) ) * light_sum;
    // the flame itself, swaying
    float f = flameSize( k * S + off - walk, fs );
    float sway = 0.015 * sin( 2.3 * sceneTime + 1.7 * k ) + 0.01 * sin( 5.1 * sceneTime + k );
    vec2  q = vec2( dz - sway * max( ny - 0.05, 0.0 ) * 6.0, ny - 0.06 );
    float tear = length( vec2( q.x * ( 1.0 + 2.5 * max( q.y, 0.0 ) / f ), q.y * ( q.y > 0.0 ? 0.45 : 1.0 ) ) )
                 / ( 0.05 * f );
    col += famLight( fh, 0.8, 0.8 ) * exp( -tear * tear ) * 1.6 + warm * exp( -tear ) * 0.3;
    return col;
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
    const float W = 0.8, Floor = -0.45, Ceil = 0.75, F = 1.2;
    float       walk = 0.22 * sceneTime + 0.8 * audioAdvance;
    float       S = 0.9 + 0.6 * clamp( stepP, 0.0, 1.0 );
    float       fs = 0.8 + 0.5 * clamp( flameP, 0.0, 1.0 );
    vec3        warm = famLight( fh, 0.75, 0.35 );
    float       z_wall = W * F / max( abs( p.x ), 1e-4 );
    float       z_floor = p.y < 0.0 ? -Floor * F / -p.y : 1e9;
    float       z_ceil = p.y > 0.0 ? Ceil * F / p.y : 1e9;
    vec3        col;
    if ( z_wall < min( z_floor, z_ceil ) )
    {
        float y = p.y * z_wall / F - Floor;
        float px = z_wall * z_wall / ( W * F ) / resolution.y;
        col = wall( z_wall + walk, y, sign( p.x ), S, walk, fs, px, fh ) * exp( -0.06 * z_wall );
    }
    else if ( z_floor < z_ceil )
    {
        // the floor: stone with pools of light under the niches of both walls
        float x = p.x * z_floor / F, zw = z_floor + walk;
        float pool = 0.0;
        for ( int s = 0; s < 2; ++s )
        {
            float side = s == 0 ? 1.0 : -1.0, off = s == 0 ? 0.0 : 0.5 * S;
            float k = floor( ( zw - off ) / S + 0.5 );
            float dz = zw - off - k * S;
            pool += flameSize( k * S + off - walk, fs ) * exp( -( dz * dz * 4.0 + pow( x - side * W, 2.0 ) * 6.0 ) );
        }
        vec3 stone = tone( imgLod( 1.0 - abs( fract( 0.5 * ( vec2( x * 0.3 + 0.5, zw * 0.11 ) ) ) * 2.0 - 1.0 ), 2.5 ),
                           fh )
                     * 0.2;
        col = ( stone * 0.3 + stone * warm * pool * 2.5 + warm * pool * 0.05 ) * exp( -0.06 * z_floor );
    }
    else
    {
        col = famCol( fh, 0.3 ) * 0.03 * exp( -0.05 * z_ceil );
    }
    col += warm * exp( -length( p - vec2( 0.0, 0.05 ) ) * 6.0 ) * 0.25;
    finish( famExpose( col, 1.25, 1.00, 0.00, fh ) );
}
