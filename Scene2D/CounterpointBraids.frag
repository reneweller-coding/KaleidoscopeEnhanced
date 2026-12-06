#version 330 core
/*****************************************************************************\
 *                              CounterpointBraids.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COUNTERPOINT BRAIDS: the bass, the middle voice and the melody as three glowing strands braiding away into the
 *  depth: each strand's place round the braid's axis is its voice's pitch, so when two voices cross their strands
 *  cross, and the last two seconds of the music lie stretched out into the distance.
 *
 *  A small field of the scene's own keeps the three pitches over the last sixty-four steps (the bass and the middle
 *  voice as the centroids of the low and the middle bands, the melody from the analysis); each strand is drawn
 *  through those steps, newest nearest, as a curve in perspective, inside faint rings that move away with the
 *  steps.  Three shades of one colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpectrumSlow[32] -> the bass's and the middle voice's pitch (the bands' centroids): the strands' places
 *    audioMelodyPitch   -> the melody's pitch (where the analysis is sure of it)
 *    audioAdvance       -> the braid turns slowly (integrated)
 *    audioSwell         -> the strands' glow
 *
 *  Knobs: widthP (the braid's width), lineP (the strands' width), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).
uniform float audioMelodyPitch;      ///< Pitch of the melody, 0..1 over the tracked range.
uniform float audioMelodyConf;       ///< How sure the analysis is that a melody sounds, 0..1 (0 for drums, noise and
                                     ///< silence).
uniform float audioSwell;            ///< Slow loudness envelope, 0..1 (seconds).

uniform float widthP; ///< Width knob, 0..1.
uniform float lineP;  ///< Line knob: the strands' width, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 64 1 30 32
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
/**  The state pass: the three voices' pitches over the last sixty-four steps, the newest in cell 0.
 *
 * @return
 *   x the bass, y the middle voice, z the melody, 1.
 **/
vec4 stateStep()
{
    int j = stCell().x;
    if ( j > 0 )
        return stateFrame < 0.5 ? vec4( 0.5, 0.5, 0.5, 1.0 ) : texelFetch( texState, ivec2( j - 1, 0 ), 0 );
    float sb = 0.0, wb = 0.0, sm = 0.0, wm = 0.0;
    // (the slowed spectrum since 04.12.2026: the bands' centres from the fast one moved the braids on every kick and
    // snare -- blinking tiles on the bench with the event piece, on the drums)
    for ( int i = 0; i < 8; ++i )
    {
        float e = audioSpectrumSlow[i];
        sb += e * float( i );
        wb += e;
    }
    for ( int i = 8; i < 20; ++i )
    {
        float e = audioSpectrumSlow[i];
        sm += e * float( i - 8 );
        wm += e;
    }
    vec4  old = stateFrame < 0.5 ? vec4( 0.5, 0.5, 0.5, 1.0 ) : texelFetch( texState, ivec2( 0, 0 ), 0 );
    float bass = wb > 0.01 ? sb / wb / 7.0 : old.x;
    float mid = wm > 0.01 ? sm / wm / 11.0 : old.y;
    float mel = mix( old.z, clamp( audioMelodyPitch, 0.0, 1.0 ), clamp( audioMelodyConf, 0.0, 1.0 ) );
    return vec4( mix( old.xyz, vec3( bass, mid, mel ), 0.08 ), 1.0 ); // (0.25 until 04.12.2026)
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
    float rb = 0.35 + 0.15 * clamp( widthP, 0.0, 1.0 );
    float lw = 0.0025 + 0.003 * clamp( lineP, 0.0, 1.0 );
    float spin = 0.03 * sceneTime + 0.12 * audioAdvance;
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec3  col = famCol( fh, 0.45 ) * 0.015;
    // the braid's frames: a faint ring every eight steps, moving away with the music
    float r = max( length( p ), 1e-3 );
    float zr = rb * 0.8 / r;
    float S8 = mod( stateFrame - 1.0, 8.0 ) + stateFrac;
    float u = ( ( zr - 0.45 ) / 0.06 - S8 ) / 8.0;
    float du = rb * 0.8 / ( r * r ) / 0.06 / 8.0 / resolution.y;
    float frame = exp( -pow( ( 0.5 - abs( fract( u ) - 0.5 ) ) / ( 1.5 * du ), 2.0 ) );
    col += famCol( fh, 0.5 ) * frame * 0.12 * smoothstep( 0.45, 0.6, zr ) * ( 1.0 - smoothstep( 3.6, 4.3, zr ) )
           * exp( -0.3 * zr );
    for ( int v = 0; v < 3; ++v )
    {
        float fv = float( v );
        float best = 9.0, near_z = 1.0;
        vec2  prev = vec2( 0.0 );
        for ( int j = 0; j < 64; ++j )
        {
            vec4  s = texelFetch( texState, ivec2( j, 0 ), 0 );
            float pitch = v == 0 ? s.x : v == 1 ? s.y
                                                : s.z;
            float fj = float( j ) + stateFrac; // the steps move on smoothly
            float th = 6.2831853 * pitch * 1.5 + spin + 0.15 * fj;
            float z = 0.45 + 0.06 * fj;
            vec2  sp = rb * vec2( cos( th ), sin( th ) ) / z * 0.8;
            // The newest point grows out of the one before it with the step's fraction (since 04.12.2026): it stood
            // there at once with each step, and the braid's tip leapt a whole segment -- 28 frames of a blinking
            // tile in 22 s at the tip, on the bench with the event piece.
            if ( j == 0 )
            {
                vec4  s1 = texelFetch( texState, ivec2( 1, 0 ), 0 );
                float p1 = v == 0 ? s1.x : v == 1 ? s1.y
                                                  : s1.z;
                float f1 = 1.0 + stateFrac;
                float t1 = 6.2831853 * p1 * 1.5 + spin + 0.15 * f1;
                sp = mix( rb * vec2( cos( t1 ), sin( t1 ) ) / ( 0.45 + 0.06 * f1 ) * 0.8, sp, stateFrac );
            }
            if ( j > 0 )
            {
                vec2  ab = sp - prev, ap = p - prev;
                float d = length( ap - ab * clamp( dot( ap, ab ) / max( dot( ab, ab ), 1e-8 ), 0.0, 1.0 ) );
                if ( d < best )
                {
                    best = d;
                    near_z = z;
                }
            }
            prev = sp;
        }
        float w = lw / near_z;
        float g = exp( -pow( best / w, 2.0 ) ) + 0.25 * exp( -best / ( 5.0 * w ) );
        col += famLight( fh, 0.2 + 0.3 * fv, 0.4 ) * g * exp( -0.4 * near_z ) * glow;
    }
    finish( famExpose( col, 5.24, 0.70, 0.05, fh ) );
}
