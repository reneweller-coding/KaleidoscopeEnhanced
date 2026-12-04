#version 330 core
/*****************************************************************************\
 *                              KaleidoTimeEcho.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO TIME ECHO: a kaleidoscope tunnel in which every ring of the depth shows the kaleidoscope a moment
 *  earlier: the state field keeps the last eight frames of a turning photo kaleidoscope as eight tiles, the newest
 *  written each step; the frame shows them as rings, the newest outermost, so every movement runs as a spiral into
 *  the depth.
 *
 *  Between two rings the tiles are blended, so the echo has no steps.  The photo's own colours, calmed toward one
 *  colour family; deeper rings dimmer.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the kaleidoscope turns (integrated): what the rings echo
 *    audioSwell   -> the rings' light
 *    audioOnset   -> the newest ring flares (light)
 *
 *  Knobs: sidesP (the kaleidoscope's symmetry), depthP (how fast the rings shrink into the depth), hueP.  Distinct
 *  from FeedbackKaleidoscope, which reuses the whole last frame.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.

uniform float sidesP; ///< Sides knob: the kaleidoscope's symmetry, 0..1.
uniform float depthP; ///< Depth knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1536 144 10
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

/**  The kaleidoscope at this moment at a point of a tile (-1..1 square).
 *
 * @param q      The point. (in)
 * @param sides  The symmetry. (in)
 *
 * @return
 *   The photo's colour there.
 **/
vec3 kaleidoNow( vec2 q, float sides )
{
    float sec = 6.2831853 / sides;
    float th = atan( q.y, q.x ) + 0.05 * sceneTime + 0.3 * audioAdvance;
    float a = abs( mod( th, sec ) - 0.5 * sec );
    vec2  k = length( q ) * vec2( cos( a ), sin( a ) );
    return imgLod( k * 0.42 + vec2( 0.5, 0.42 ), 0.6 );
}

/**  One step of the state field: the tile at the head gets the kaleidoscope as it is now, the others keep theirs.
 *
 * @return
 *   The colour.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    int   tile = ip.x / 192;
    int   head = int( mod( stateFrame, 8.0 ) );
    if ( tile != head && stateFrame > 0.5 )
        return texelFetch( texState, ip, 0 );
    vec2 q = ( vec2( ip.x - tile * 192, ip.y ) + 0.5 ) / vec2( 192.0, 144.0 ) * 2.0 - 1.0;
    q.x *= 192.0 / 144.0;
    float sides = floor( 6.0 + 4.0 * clamp( sidesP, 0.0, 1.0 ) );
    return vec4( kaleidoNow( q, sides ), 1.0 );
}

/**  A ring's picture: tile number (age) n at a point of the tile.
 *
 * @param age  How many steps back (0 the newest). (in)
 * @param q    The point (-1..1, the tile's aspect). (in)
 *
 * @return
 *   The colour.
 **/
vec3 echoAt( float age, vec2 q )
{
    int  head = int( mod( stateFrame, 8.0 ) );
    int  tile = int( mod( float( head ) - age + 8.0, 8.0 ) );
    vec2 cell = vec2( float( tile ) * 192.0, 0.0 )
                + ( q / vec2( 192.0 / 144.0, 1.0 ) * 0.5 + 0.5 ) * vec2( 192.0, 144.0 );
    cell = clamp( cell, vec2( float( tile ) * 192.0 + 1.0, 1.0 ), vec2( float( tile ) * 192.0 + 191.0, 143.0 ) );
    return stLin( cell ).rgb;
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
    float shrink = 0.72 + 0.12 * clamp( depthP, 0.0, 1.0 ); // each ring this much smaller than the last
    float r = max( length( p ), 1e-4 );
    // which ring (age) a point lies in: rings shrink geometrically toward the middle
    float ring_f = log( r / 0.62 ) / log( shrink ); // 0 at the outer ring, growing inward
    ring_f = max( ring_f, 0.0 );
    float n = floor( ring_f ), fr = ring_f - n;
    // the point in the ring's own tile: scaled back to the tile's size
    vec2 q_a = p / ( 0.62 * pow( shrink, n ) ), q_b = p / ( 0.62 * pow( shrink, n + 1.0 ) );
    vec3 a = echoAt( min( n, 7.0 ), q_a ), b = echoAt( min( n + 1.0, 7.0 ), q_b );
    // outside the outer ring the kaleidoscope is shown as it is now (the newest ring is one step behind it)
    vec3 now = kaleidoNow( p / 0.62, floor( 6.0 + 4.0 * clamp( sidesP, 0.0, 1.0 ) ) );
    vec3 col = tone( mix( mix( a, b, smoothstep( 0.7, 1.0, fr ) ), now, smoothstep( 0.6, 0.66, r ) ), fh );
    col *= pow( 0.86, ring_f ) * ( 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 ) );
    col += famLight( fh, 0.6, 0.6 ) * exp( -ring_f * 3.0 ) * clamp( audioOnset, 0.0, 1.0 ) * 0.4
           * smoothstep( 0.62, 0.4, r );
    finish( col );
}
