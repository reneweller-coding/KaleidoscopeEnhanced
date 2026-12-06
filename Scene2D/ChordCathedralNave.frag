#version 330 core
/*****************************************************************************\
 *                              ChordCathedralNave.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  CHORD CATHEDRAL NAVE: every chord builds a bay of light -- a pair of columns and a pointed arch whose
 *  proportions are the chord's intervals -- and the view moves down the nave of the chords played so far: the
 *  newest bay still glowing as it is built, the older ones behind it in a long perspective.
 *
 *  A bay remembers its chord: a small field of the scene's own keeps one slot per recent bay, written while its
 *  chord sounds and frozen when the harmony moves on; the arch's radius against its width comes from the interval
 *  between the two strongest pitch classes, its height from the third.  The newest bay is built at the nave's far
 *  end and the view stands ten bays before it, so it glides on with every chord change; bays from before the first
 *  chord stand in plain proportions, dimmer.  Every bay's window glows faintly, the column feet stand on a floor
 *  line that runs down the nave.  The light is shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioHarmAdvance -> every chord change builds a new bay, and the view glides on down the nave
 *    audioChroma[12]  -> the bay's proportions: its arch from the chord's intervals
 *    audioSwell       -> the arches' glow
 *
 *  Knobs: bayP (the bays' spacing), lineP (the lines' width), hueP.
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
uniform float audioChroma[12];  ///< Pitch-class energies (12 values).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float bayP;  ///< Bay knob: the bays' spacing, 0..1.
uniform float lineP; ///< Line knob: the lines' width, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 32 1 30 32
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
/**  The state pass: each slot keeps one bay's proportions; the current bay's slot follows its chord.
 *
 * @return
 *   x the arch's radius over its width, y its height, z the bay's number, 1.
 **/
vec4 stateStep()
{
    int   j = stCell().x;
    float k = floor( max( audioHarmAdvance, 0.0 ) );
    vec4  old = stateFrame < 0.5 ? vec4( 1.6, 1.0, -1.0, 1.0 ) : texelFetch( texState, ivec2( j, 0 ), 0 );
    if ( j != int( mod( k, 32.0 ) ) )
        return old;
    // the two (and three) strongest pitch classes
    int   a = 0, b = 1, c = 2;
    float ca = -1.0, cb = -1.0, cc = -1.0;
    for ( int i = 0; i < 12; ++i )
    {
        float v = audioChroma[i];
        if ( v > ca )
        {
            cc = cb;
            c = b;
            cb = ca;
            b = a;
            ca = v;
            a = i;
        }
        else if ( v > cb )
        {
            cc = cb;
            c = b;
            cb = v;
            b = i;
        }
        else if ( v > cc )
        {
            cc = v;
            c = i;
        }
    }
    float i1 = float( abs( a - b ) ), i2 = float( abs( a - c ) );
    i1 = min( i1, 12.0 - i1 );
    i2 = min( i2, 12.0 - i2 );
    vec2 want = vec2( 1.0 + 0.16 * i1, 0.8 + 0.07 * i2 );
    vec2 now = old.z == k ? mix( old.xy, want, 0.1 ) : want; // smoothly while the chord sounds
    return vec4( now, k, 1.0 );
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
    float       D = 0.8 + 0.4 * clamp( bayP, 0.0, 1.0 );
    float       lw = 1.2 + 1.2 * clamp( lineP, 0.0, 1.0 );
    float       h = max( audioHarmAdvance, 0.0 );
    float       glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    float       zc = ( h - 10.0 ) * D;
    const float W = 0.9, Y0 = -0.15, Focal = 1.2;
    vec3        col = famCol( fh, 0.45 ) * 0.015;
    // the floor line under the column feet, running down the nave
    float y_end = ( Y0 - 1.0 ) * Focal / ( 10.0 * D ); // where the newest bay stands
    col += famCol( fh, 0.5 ) * 0.04 * exp( -pow( abs( abs( p.x ) * ( Y0 - 1.0 ) / W - p.y ) / 0.004, 2.0 ) )
           * smoothstep( 0.0, 0.01, y_end - p.y );
    float k_new = floor( h );
    for ( int i = 0; i < 12; ++i )
    {
        float k = k_new - float( i );
        float dz = k * D - zc;
        if ( dz < 0.15 )
            continue;
        vec4  bay = texelFetch( texState, ivec2( int( mod( k, 32.0 ) ), 0 ), 0 );
        bool  built = bay.z == k;
        vec2  prop = built ? bay.xy : vec2( 1.45, 1.0 ); // before the first chord: a plain bay
        float R = W * prop.x, apex_h = prop.y;
        // the pixel taken to the bay's plane, in world units
        vec2  w = p * dz / Focal;
        float px = lw * dz / Focal / resolution.y;
        float ax = abs( w.x );
        float y = w.y - Y0;
        float cx = W - R; // the right arc's centre lies left of the middle
        float rr = length( vec2( ax - cx, y / apex_h ) );
        float arc = y >= 0.0 && ax <= W ? abs( rr - R ) : 9.0;
        float col1 = abs( ax - W ) + max( -1.0 - y, 0.0 ) + max( y, 0.0 ) * 9.0;
        float d = min( arc, col1 );
        float inside = step( ax, W ) * step( -1.0, y ) * ( y < 0.0 ? 1.0 : step( rr, R ) );
        float fresh = 1.0 - smoothstep( 0.0, 1.0, h - k ); // the bay being built glows brighter
        float fade = exp( -0.12 * dz ) * smoothstep( 0.15, 0.6, dz ) * ( built ? 1.0 : 0.45 );
        vec3  tone = famLight( fh, 0.3 + 0.4 * fract( k * 0.17 ), 0.4 + 0.4 * fresh );
        col += tone * exp( -pow( d / px, 2.0 ) ) * fade * ( 0.6 + 1.2 * fresh ) * glow;
        col += tone * inside * 0.012 * fade * ( 1.0 + 3.0 * fresh ) * glow; // the bay's window light
    }
    finish( famExpose( col, 3.35, 0.70, 0.03, fh ) );
}
