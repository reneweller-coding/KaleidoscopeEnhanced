#version 330 core
/*****************************************************************************\
 *                              LightBrushStrokes3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIGHT BRUSH STROKES 3D: broad strokes of light painted into empty space, sweeping arcs with bristle streaks,
 *  hang around the eye while the view circles slowly round them with the music's phase; every bar paints a new
 *  stroke, every phrase a big one, and the oldest fade away.
 *
 *  A small field of the scene's own keeps the last twelve strokes -- each its birth, its size and its seed --
 *  written into the next slot when the bar phase wraps (or a phrase begins); a stroke is an arc in its own tilted
 *  plane, painted out along its length over a second and a half after its birth, drawn as a line through
 *  twenty-four points with a width that swells and tapers and bristles along it.  Shades of one colour family from
 *  the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBarPhase  -> every bar paints a new stroke
 *    audioPhrasePos -> every phrase paints a big one
 *    audioPhase     -> the view circles round the strokes (integrated)
 *    audioSwell     -> the strokes' glow
 *
 *  Knobs: widthP (the strokes' width), lifeP (how long they stay), hueP.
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
uniform float audioBarPhase;  ///< Position within the current bar, 0..1.
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float widthP; ///< Width knob, 0..1.
uniform float lifeP;  ///< Life knob: how long they stay, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 13 1 60 32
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
    // //@light: the light above white is kept (16-bit intermediates); an 8-bit target cuts it at 1.
    fragColor = vec4( clamp( t, 0.0, 3.0 ), 1.0 );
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
/**  The state pass: twelve stroke slots and a thirteenth that remembers the last bar phase, the strokes so far and
 * the phrase position.
 *
 * @return
 *   A stroke: its birth (s), its size, its seed, 1; or the bookkeeping: last bar phase, strokes so far, last phrase
 *   position, 1.
 **/
vec4 stateStep()
{
    int   j = stCell().x;
    float bp = clamp( audioBarPhase, 0.0, 1.0 ), pp = clamp( audioPhrasePos, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return j == 12 ? vec4( bp, 0.0, pp, 1.0 )
                       : vec4( -1.5 * float( 12 - j ), 0.6, fract( float( j ) * 0.618034 ), 1.0 );
    vec4 book = texelFetch( texState, ivec2( 12, 0 ), 0 );
    bool phrase = pp < book.z - 0.5;
    bool paint = bp < book.x - 0.5 || phrase;
    if ( j == 12 )
        return vec4( bp, paint ? mod( book.y + 1.0, 1200.0 ) : book.y, pp, 1.0 );
    if ( paint && j == int( mod( book.y, 12.0 ) ) )
        return vec4( stateFrame / 60.0, phrase ? 1.0 : 0.6, fract( book.y * 0.618034 + 0.1 ), 1.0 );
    return texelFetch( texState, ivec2( j, 0 ), 0 );
}

/**  A point of a stroke in view space.
 *
 * @param s     Along the stroke, 0..1. (in)
 * @param seed  The stroke's seed. (in)
 * @param size  The stroke's size. (in)
 * @param orb   The view's orbit. (in)
 *
 * @return
 *   The point.
 **/
vec3 strokeAt( float s, float seed, float size, float orb )
{
    vec3  c = vec3( ( seed - 0.5 ) * 2.6, ( fract( seed * 7.3 ) - 0.5 ) * 1.4, ( fract( seed * 3.1 ) - 0.5 ) * 1.4 );
    float R = ( 0.6 + 0.6 * fract( seed * 11.7 ) ) * size;
    float a0 = 6.2831853 * fract( seed * 5.9 ), sweep = 2.0 + 2.0 * fract( seed * 13.1 );
    float an = a0 + sweep * s;
    vec3  u = normalize( vec3( cos( seed * 19.0 ), 0.4 * sin( seed * 23.0 ), sin( seed * 19.0 ) ) );
    vec3  v = normalize( cross( u, vec3( 0.3, 1.0, 0.2 ) ) );
    vec3  x = c + R * ( cos( an ) * u + sin( an ) * v );
    float co = cos( orb ), so = sin( orb );
    x = vec3( co * x.x + so * x.z, x.y, -so * x.x + co * x.z );
    return x + vec3( 0.0, 0.0, 2.2 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2  p = screenP();
    float fh = famHue();
    float now = ( stateFrame - 1.0 + stateFrac ) / 60.0; // the newest step's time carried on
    float orb = 0.03 * sceneTime + 0.35 * audioPhase;
    float w_w = 0.03 + 0.04 * clamp( widthP, 0.0, 1.0 );
    float life = 10.0 + 14.0 * clamp( lifeP, 0.0, 1.0 );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.4 ) * 0.02;
    for ( int j = 0; j < 12; ++j )
    {
        vec4  st = texelFetch( texState, ivec2( j, 0 ), 0 );
        float age = now - st.x;
        if ( age < 0.0 || age > life )
            continue;
        float painted = smoothstep( 0.0, 1.5, age ); // how far along it has been painted
        float fade = smoothstep( 0.0, 0.2, age ) * ( 1.0 - smoothstep( 0.6 * life, life, age ) );
        float best = 9.0, bs = 0.0, bz = 1.0;
        vec3  prev = strokeAt( 0.0, st.z, st.y, orb );
        vec2  pv = prev.xy / prev.z;
        for ( int k = 1; k <= 24; ++k )
        {
            float s = float( k ) / 24.0;
            if ( s > painted + 0.04 )
                break;
            vec3  cur = strokeAt( s, st.z, st.y, orb );
            vec2  cv = cur.xy / cur.z;
            vec2  ab = cv - pv, ap = p - pv;
            float h = clamp( dot( ap, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 );
            float d = length( ap - ab * h );
            if ( d < best )
            {
                best = d;
                bs = ( float( k - 1 ) + h ) / 24.0;
                bz = mix( prev.z, cur.z, h );
            }
            pv = cv;
            prev = cur;
        }
        float w = w_w * st.y / bz * sin( 3.14159265 * clamp( bs, 0.0, 1.0 ) )
                  * smoothstep( 0.0, 0.05, painted - bs + 0.05 );
        float across = best / max( w, 1e-4 );
        float bristle = 0.6 + 0.4 * sin( across * 9.0 + st.z * 40.0 ) * sin( bs * 70.0 + st.z * 9.0 );
        float g = exp( -pow( across, 4.0 ) ) * bristle + 0.15 * exp( -best / ( 2.0 * max( w, 1e-4 ) ) );
        col += famLight( fh, 0.2 + 0.6 * st.z, 0.35 + 0.3 * ( 1.0 - across ) ) * g * fade * glow;
    }
    finish( famExpose( col, 4.14, 0.70, 0.03, fh ) );
}
