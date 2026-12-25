#version 330 core
/*****************************************************************************\
 *                              RubatoStretchTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  RUBATO STRETCH TUNNEL: a tunnel built of the music's beats: a glowing ring is set at the far end on every beat
 *  and travels toward the eye at a steady pace, so the sections between the rings are as long as the beats were --
 *  when the music hurries they crowd together, when it holds back they stretch; each section is painted with the
 *  photo, stretched with it.
 *
 *  A small field of the scene's own keeps the moments of the last thirty-two beats, written into the next slot when
 *  the beat phase wraps (at the start they hold a steady pace of half-second beats); a ring stands where its beat
 *  has travelled to by now, and a place on the wall finds the rings just nearer and just farther among them.  The
 *  walls are the photo, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase -> every beat sets a ring: the sections' lengths are the beats' lengths, the tempo made space
 *    audioAdvance   -> the tunnel turns slowly (integrated)
 *    audioSwell     -> the rings' glow
 *
 *  Knobs: paceP (how fast the rings travel), ringP (the rings' width), hueP.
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

uniform float paceP; ///< Pace knob: how fast the rings travel, 0..1.
uniform float ringP; ///< Ring knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 33 1 60 32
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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The rings' pace, the same in both passes.
 *
 * @return
 *   The pace (depth a second).
 **/
float pace()
{
    return 1.6 + 1.0 * clamp( paceP, 0.0, 1.0 );
}

/**  The state pass: thirty-two beat slots and a thirty-third that remembers the last beat phase and the beats so far.
 *
 * @return
 *   A beat: its moment (s); or the bookkeeping: last beat phase, beats so far, 0, 1.
 **/
vec4 stateStep()
{
    int   j = stCell().x;
    float bp = clamp( audioBeatPhase, 0.0, 1.0 );
    // (The slots start long past, so the tunnel fills with the music's own beats from the far end, since 04.12.2026:
    // seeded with made-up beats of the last sixteen seconds it flew through them once and, where the music had no
    // beat yet, emptied within a few frames -- up to eleven times the motion around it on the bench.)
    if ( stateFrame < 0.5 )
        return j == 32 ? vec4( bp, 0.0, 0.0, 1.0 ) : vec4( -1000.0 + float( j ), float( j ) - 32.0, 0.0, 1.0 );
    vec4 book = texelFetch( texState, ivec2( 32, 0 ), 0 );
    bool beat = bp < book.x - 0.5;
    if ( j == 32 )
        return vec4( bp, beat ? mod( book.y + 1.0, 3200.0 ) : book.y, 0.0, 1.0 );
    if ( beat && j == int( mod( book.y, 32.0 ) ) )
        return vec4( stateFrame / 60.0, book.y, 0.0, 1.0 );
    return texelFetch( texState, ivec2( j, 0 ), 0 );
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
    const float R0 = 0.4, ZF = 9.0;
    float       r = max( length( p ), 1e-3 ), a = atan( p.y, p.x ) + 0.02 * sceneTime + 0.15 * audioAdvance;
    float       z = R0 / r;
    float       now = ( stateFrame - 1.0 + stateFrac ) / 60.0; // the newest step's time carried on
    float       V = pace();
    // the rings just nearer and just farther than this place
    float z_n = -1.0, z_fr = 1e9, n_n = 0.0;
    float px = R0 / ( r * r * resolution.y );
    float rw = ( 0.015 + 0.02 * clamp( ringP, 0.0, 1.0 ) ) + 1.5 * px;
    // A ring comes in from nothing at the far end and goes at the near one, and so does the section it bounds.
    // Born at full light and cut at z = 0, the ring stood in the frame at once each beat, and when the nearest one
    // passed the eye the whole rim of the frame -- the section it had bounded -- went dark in one frame (25 flicker
    // frames in 21 s on the catalogue bench, 03.12.2026).
    float ring_l = 0.0;
    // Each ring blurred over the depth it travels in a frame of thirty a second, its light spread with it: it moves
    // two or three of its widths in depth a frame, and near the eye -- where depth is stretched over the frame's rim
    // -- it leapt across a corner in one frame (83 frames of a blinking tile on the bench with the event piece,
    // 04.12.2026).
    float rwb = sqrt( rw * rw + pow( V / 30.0, 2.0 ) ), rwk = rw / rwb;
    for ( int j = 0; j < 32; ++j )
    {
        vec4  b = texelFetch( texState, ivec2( j, 0 ), 0 );
        float zr = ZF - V * ( now - b.x ); // where this beat's ring stands now
        if ( zr < 0.0 || zr > ZF )
            continue;
        float d = abs( z - zr );
        // (a tenth of its light at the frame's corners since 04.12.2026: they lie at a depth of about 0.4, and a ring
        // at three quarters of its light crossed a corner tile within one or two frames on every beat -- 23 frames of a
        // blinking tile in 22 s on the bench with the event piece)
        float on = smoothstep( 0.2, 1.2, zr ) * ( 1.0 - smoothstep( ZF - 1.5, ZF, zr ) );
        ring_l = max( ring_l, ( exp( -pow( d / rwb, 2.0 ) ) + 0.2 * exp( -d / ( 4.0 * rwb ) ) ) * rwk * on );
        if ( zr <= z && zr > z_n )
        {
            z_n = zr;
            n_n = b.y;
        }
        if ( zr > z && zr < z_fr )
            z_fr = zr;
    }
    vec3 col = famCol( fh, 0.4 ) * 0.03;
    if ( z_n >= 0.0 && z_fr < 1e8 )
    {
        float u = ( z - z_n ) / max( z_fr - z_n, 1e-3 ); // across the section, stretched with it
        vec2  puv = vec2( 0.5 + 0.32 * cos( a ), 0.5 + 0.32 * sin( a ) ) * vec2( 1.0, 0.6 ) + vec2( 0.0, 0.4 * u );
        puv = 1.0 - abs( fract( 0.5 * ( puv + vec2( 0.37, 0.21 ) * mod( n_n, 7.0 ) ) ) * 2.0 - 1.0 ); // there and back:
                                                                                                      // no edge
        // (from a depth of one, not 0.6, since 04.12.2026: the photo's edge of the nearest section swept past the
        // frame's rim within a frame or two -- 51 frames of a blinking tile after the rings were blurred)
        float sec_on = smoothstep( 0.1, 1.0, z_n ) * ( 1.0 - smoothstep( ZF - 1.5, ZF, z_fr ) );
        col = mix( col, tone( imgLod( puv, 2.0 ), fh ) * ( 0.35 + 0.3 * u ) * exp( -0.06 * z ), sec_on );
    }
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    col += famLight( fh, 0.6, 0.6 ) * ring_l * glow * exp( -0.05 * z );
    col = mix( col, famCol( fh, 0.5 ) * 0.3, smoothstep( 10.0, ZF + 4.0, z ) );
    col += famLight( fh, 0.5, 0.6 ) * exp( -r * 9.0 ) * 0.3;
    finish( col );
}
