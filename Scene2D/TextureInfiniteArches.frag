#version 330 core
/*****************************************************************************\
 *                              TextureInfiniteArches.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE INFINITE ARCHES: an endless row of arches receding into the distance, their soffits and faces laid with
 *  the photo, and bands of light running through them -- one arch further with every beat; the arches' form turns
 *  from round to pointed and back as the harmony moves.
 *
 *  Every arch is a thick frame across the flight, between an inner and an outer curve, drawn from the nearest: a
 *  place inside an arch's opening looks on to the next.  The light bands stand every twelve arches and move away by
 *  one arch a beat (the beats counted in a small field of the scene's own). A chord change cross-fades the form, as
 *  light.  The stone is the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase   -> bands of light run through the arches, one arch a beat (counted)
 *    audioHarmAdvance -> the arches' form: round, pointed or keel (cross-faded)
 *    audioAdvance     -> the walk through the arches (integrated)
 *    audioSwell       -> the bands' brightness
 *
 *  Knobs: gapP (the arches' spacing), thickP (the arches' thickness), hueP.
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
uniform float audioBeatPhase;   ///< Position within the current beat, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float gapP;   ///< Gap knob: the arches' spacing, 0..1.
uniform float thickP; ///< Thick knob: the arches' thickness, 0..1.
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
    return vec4( mod( old.x + d, 4092.0 ), bp, 0.0, 1.0 );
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

/**  How far a place lies inside an arch's opening, for a form.
 *
 * @param w     The place on the arch's plane. (in)
 * @param W     The opening's half width. (in)
 * @param form  The form (0 round, 1 pointed, 2 keel). (in)
 *
 * @return
 *   The distance inside (positive) or outside.
 **/
float opening( vec2 w, float W, float form )
{
    const float Y0 = 0.0;
    float       ax = abs( w.x ), y = w.y - Y0;
    float       side = W - ax;
    float       top;
    if ( form < 0.5 )
        top = W - length( vec2( ax, max( y, 0.0 ) ) );
    else if ( form < 1.5 )
        top = 1.45 * W - length( vec2( ax + 0.45 * W, max( y, 0.0 ) / 1.1 ) );
    else
        top = 1.3 * W - length( vec2( ax + 0.3 * W, max( y, 0.0 ) ) )
              - 0.15 * W * smoothstep( 0.5 * W, 1.1 * W, y ) * ( 1.0 - ax / W );
    return min( side, y < 0.0 ? 9.0 : top );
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
    const float F = 1.1, W = 0.75, Floor = -0.7;
    float       D = 0.8 + 0.5 * clamp( gapP, 0.0, 1.0 );
    float       T = 0.12 + 0.12 * clamp( thickP, 0.0, 1.0 );
    float       walk = 0.25 * sceneTime + 0.9 * audioAdvance;
    vec4        st = texelFetch( texState, ivec2( 0, 0 ), 0 );
    float       dl = fract( clamp( audioBeatPhase, 0.0, 1.0 ) - st.y + 1.0 );
    float       beats = st.x + ( dl < 0.5 ? dl : 0.0 ); // the count carried on to this frame
    float       h = max( audioHarmAdvance, 0.0 ), hk = floor( h ), m = smoothstep( 0.3, 0.7, fract( h ) );
    float       f_a = mod( hk, 3.0 ), f_b = mod( hk + 1.0, 3.0 );
    float       glow = 0.5 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    vec3        col = vec3( 0.0 );
    bool        hit = false;
    float       k0 = floor( walk / D ) + 1.0;
    for ( int i = 0; i < 14; ++i )
    {
        float k = k0 + float( i );
        float dz = k * D - walk;
        vec2  w = p * dz / F;
        if ( w.y < Floor )
            break; // the floor below
        float px = dz / F / resolution.y;
        float d_in = mix( opening( w, W, f_a ), opening( w, W, f_b ), m );
        if ( d_in > 0.0 )
            continue; // through the opening to the next arch
        float d_out = mix( opening( w, W + T, f_a ), opening( w, W + T, f_b ), m );
        float fade = exp( -0.07 * dz );
        // the band of light: every twelve arches, one arch further each beat
        float band = exp( -pow( mod( k - beats + 6.0, 12.0 ) - 6.0, 2.0 ) / 0.6 );
        vec3  stone = tone( imgLod( vec2( 0.5 ) + w * vec2( 0.35, 0.3 ) + vec2( 0.17, 0.09 ) * mod( k, 5.0 ), 1.5 ),
                            fh );
        if ( d_out > 0.0 )
        {
            float edge = exp( -pow( d_in / ( 1.5 * px + 0.003 ), 2.0 ) )
                         + exp( -pow( d_out / ( 1.5 * px + 0.003 ), 2.0 ) );
            col = stone * ( 0.45 + 1.2 * band * glow ) * fade
                  + famLight( fh, 0.6, 0.6 ) * edge * ( 0.25 + band * glow ) * fade;
        }
        else
        {
            col = stone * 0.12 * fade + famLight( fh, 0.5, 0.4 ) * band * glow * 0.12 * fade; // the wall beside
        }
        hit = true;
        break;
    }
    if ( !hit )
    {
        if ( p.y < 0.0 )
        {
            float zf = -Floor * F / max( -p.y, 1e-4 );
            vec2  fw = vec2( p.x * zf / F, zf + walk );
            col = tone( imgLod( 1.0 - abs( fract( 0.5 * ( fw * 0.15 ) ) * 2.0 - 1.0 ), 2.0 ), fh ) * 0.15
                  * exp( -0.07 * zf );
        }
        else
        {
            col = famCol( fh, 0.5 ) * 0.25 * glow;
        }
    }
    finish( col );
}
