#version 330 core
/*****************************************************************************\
 *                              AttractorLightRibbons.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ATTRACTOR LIGHT RIBBONS: hundreds of particles riding a strange attractor -- Thomas', Halvorsen's or Dadras' --
 *  each drawing a fading ribbon of light behind it, so that the attractor's sheets and loops are spun out in
 *  glowing threads round the eye, which circles slowly inside the figure.
 *
 *  The particles live in the state field's two bottom rows (where they are now, where they were a step ago); every
 *  other cell gathers the light of the segments between those two places, and lets the old light fade, so the
 *  ribbons are continuous.  One colour family from the photo, each particle a shade of its own.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId/Age -> every new section hands the particles to the next attractor; they drift over into its
 *    shape
 *    audioSwell         -> the particles' speed along their paths
 *    audioAdvance       -> the eye's slow circling (integrated)
 *    audioOnset         -> the ribbons' heads flare
 *
 *  Knobs: trailP (how long the ribbons last), widthP (the ribbons' width), hueP.  Distinct from the attractor
 *  scenes,
 *  which each show one curve.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;       ///< Seconds since this scene was activated.
uniform float sceneAdvance;    ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;    ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                               ///< backwards).
uniform float audioLevel;      ///< Overall loudness, 0..1.
uniform float audioValence;    ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;  ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSectionId;  ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge; ///< Seconds since the current song section began.
uniform float audioSwell;      ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;      ///< Onset envelope (any instrument), 0..1.

uniform float trailP; ///< Trail knob: how long the ribbons last, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 384 218 60 32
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


// ---- the scene's own field (state pass) ----
/**  An integer hash (Wellons' lowbias32).
 *
 * @param x  The input. (in)
 *
 * @return
 *   A well mixed 32-bit value.
 **/
uint stHashU( uint x )
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}
/**  A random number for this cell and this step (state pass): a different one for every k.
 *
 * @param k  Which of the cell's random streams. (in)
 *
 * @return
 *   A pseudo-random number 0..1, the same for the same cell, step and k.
 **/
float stRand( int k )
{
    uvec2 c = uvec2( gl_FragCoord.xy );
    uint  h = stHashU( c.x + stHashU( c.y + stHashU( uint( stateFrame ) * 8u + uint( k ) ) ) );
    return float( h >> 8u ) / 16777216.0;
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
/**  The flow of the attractor of a kind: Thomas (0), Halvorsen (1), Dadras (2).
 *
 * @param x     The point. (in)
 * @param kind  The attractor. (in)
 *
 * @return
 *   The velocity.
 **/
vec3 flow( vec3 x, float kind )
{
    if ( kind < 0.5 )
        return vec3( sin( x.y ) - 0.19 * x.x, sin( x.z ) - 0.19 * x.y, sin( x.x ) - 0.19 * x.z );
    if ( kind < 1.5 )
        return vec3( -1.89 * x.x - 4.0 * x.y - 4.0 * x.z - x.y * x.y,
                     -1.89 * x.y - 4.0 * x.z - 4.0 * x.x - x.z * x.z,
                     -1.89 * x.z - 4.0 * x.x - 4.0 * x.y - x.x * x.x );
    return vec3( x.y - 3.0 * x.x + 2.7 * x.y * x.z, 1.7 * x.y - x.x * x.z + x.z, 2.0 * x.x * x.y - 9.0 * x.z );
}

/**  The attractor's size, to bring every kind to the same scale on screen.
 *
 * @param kind  The attractor. (in)
 *
 * @return
 *   One over its rough radius.
 **/
float kindScale( float kind )
{
    return kind < 0.5 ? 0.3 : kind < 1.5 ? 0.14
                                         : 0.11;
}

/**  The eye: a slow circle round the figure's centre, looking a little past it.
 *
 * @param eye  Returns the eye's place. (out)
 * @param fw   Returns the view direction. (out)
 * @param rt   Returns the screen's right. (out)
 * @param up   Returns the screen's up. (out)
 **/
void camera( out vec3 eye, out vec3 fw, out vec3 rt, out vec3 up )
{
    float orbit = 0.03 * sceneTime + 0.12 * audioAdvance;
    eye = 1.5 * vec3( cos( orbit ), 0.35 * sin( 0.7 * orbit ), sin( orbit ) );
    fw = normalize( vec3( 0.15 * sin( 0.05 * sceneTime ), 0.0, 0.15 * cos( 0.04 * sceneTime ) ) - eye );
    rt = normalize( cross( fw, vec3( 0.0, 1.0, 0.0 ) ) );
    up = cross( rt, fw );
}

/**  One step of the state field: the particle rows move their particles, the other cells gather the ribbons' light.
 *
 * @return
 *   Particle rows: the place (row 0: now, row 1: a step ago) and the kind it last moved under; light cells: the
 *   light (r) and its shade (g, weighted).
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    float kind = mod( max( audioSectionId, 0.0 ), 3.0 );
    if ( ip.y < 2 )
    {
        vec4 now = texelFetch( texState, ivec2( ip.x, 0 ), 0 );
        if ( stateFrame < 0.5 || dot( now.xyz, now.xyz ) > 1e6 || now != now )
        {
            // seed near the figure, the particle's own random place
            vec3 seed = vec3( stRand( 0 ), stRand( 1 ), stRand( 2 ) ) * 2.0 - 1.0;
            now = vec4( seed * ( kind < 0.5 ? 3.0 : 1.5 ), kindScale( kind ) );
        }
        if ( ip.y == 1 )
            return now; // the place a step ago
        // (a fifth of the pace right after a section's change, the full pace four seconds on: the new attractor's flow
        // took the particles from where the old one had left them at full pace, and they shot across the frame --
        // 03.12.2026)
        float dt = ( 0.006 + 0.014 * clamp( audioSwell, 0.0, 1.0 ) ) * ( kind < 0.5 ? 2.5 : 1.0 )
                   * mix( 0.2, 1.0, smoothstep( 0.0, 4.0, audioSectionAge ) );
        vec3  x = now.xyz;
        for ( int i = 0; i < 3; ++i )
        {
            vec3 k1 = flow( x, kind );
            vec3 k2 = flow( x + 0.5 * dt * k1, kind );
            x += dt * k2;
        }
        // the display scale eases toward the new attractor's, so a change of attractor never jumps
        return vec4( x, mix( now.w, kindScale( kind ), 0.02 ) );
    }
    // a light cell: gather the segments every particle drew this step
    vec2 here = vec2( ip ) + 0.5;
    vec3 eye, fw, rt, up;
    camera( eye, fw, rt, up );
    vec2  to_cell = vec2( stateRes.x, stateRes.y - 2.0 );
    float aspect = stateRes.x / ( stateRes.y - 2.0 );
    float sig = 0.7 + 1.3 * clamp( widthP, 0.0, 1.0 );
    float light = 0.0, shade = 0.0;
    float flare = 1.0 + 1.5 * clamp( audioOnset, 0.0, 1.0 );
    for ( int i = 0; i < 384; ++i )
    {
        vec4  a = texelFetch( texState, ivec2( i, 0 ), 0 ), b = texelFetch( texState, ivec2( i, 1 ), 0 );
        vec3  va = a.xyz * a.w - eye, vb = b.xyz * b.w - eye;
        float za = max( dot( va, fw ), 0.05 ), zb = max( dot( vb, fw ), 0.05 );
        vec2  pa = ( vec2( dot( va, rt ), dot( va, up ) ) / za * 0.9 / vec2( aspect, 1.0 ) + 0.5 ) * to_cell
                   + vec2( 0.0, 2.0 );
        vec2  pb = ( vec2( dot( vb, rt ), dot( vb, up ) ) / zb * 0.9 / vec2( aspect, 1.0 ) + 0.5 ) * to_cell
                   + vec2( 0.0, 2.0 );
        vec2  ab = pb - pa;
        float t = clamp( dot( here - pa, ab ) / max( dot( ab, ab ), 1e-4 ), 0.0, 1.0 );
        vec2  d = here - pa - ab * t;
        float w = sig * ( 1.2 / za );
        // (a segment at or behind the eye is not drawn: its depth was held at 0.05, and a particle passing the eye drew
        // a streak across the frame that was gone in the next -- the calm bench over Cinematic and Downtempo,
        // 03.12.2026)
        // ... and a long segment spreads its light along its length (a moving light's exposure): where a new section
        // handed the particles to the next attractor, they shot off for a few steps, and every one drew a streak
        // across the frame at full light -- the frame's light up by three quarters in four frames, at the same place
        // of the music on every recheck of the catalogue bench (03.12.2026).
        float g = exp( -dot( d, d ) / ( w * w ) ) / za * smoothstep( 0.05, 0.3, min( za, zb ) )
                  * ( 24.0 / max( length( ab ), 24.0 ) );
        light += g;
        shade += g * fract( float( i ) * 0.618034 );
    }
    vec4  old = stateFrame < 0.5 ? vec4( 0.0 ) : texelFetch( texState, ip, 0 );
    float keep = exp( -1.0 / ( 60.0 * ( 0.8 + 3.0 * clamp( trailP, 0.0, 1.0 ) ) ) );
    return vec4( old.r * keep + light * flare * 0.15, old.g * keep + shade * flare * 0.15, 0.0, 1.0 );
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
    vec2  cc = ( p / vec2( stateRes.x / ( stateRes.y - 2.0 ), 1.0 ) + 0.5 ) * vec2( stateRes.x, stateRes.y - 2.0 )
               + vec2( 0.0, 2.0 );
    cc.y = max( cc.y, 2.5 ); // never show the particle rows
    vec4  s = stLin( cc );
    float lit = 1.0 - exp( -s.r * 1.2 );
    float shade = s.g / max( s.r, 1e-4 );
    vec3  col = famLight( fh, shade, 0.5 * lit * lit ) * lit;
    col += famCol( fh, 0.5 ) * 0.012;
    finish( famExpose( col, 2.10, 1.00, 0.03, fh ) );
}
