#version 330 core
/*****************************************************************************\
 *                              FerrofluidLabyrinth.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  FERROFLUID LABYRINTH: a ferrofluid in a thin gap under a perpendicular field -- the drop cannot stay round: it
 *  fingers out into a labyrinth of black, glossy corridors that keeps rebuilding itself.
 *
 *  Tilt the field and the corridors comb into stripes along it.  The fluid is a mirror: the photo is reflected in
 *  its curved surface, with sharp highlights on every ridge.  An endless, periodic field.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass       -> the field strength: deeper, narrower fingers
 *    audioHarmAdvance -> each change of harmony tilts the field a little further (the stripes swing round, gliding)
 *    audioOnset      -> a drop of fluid lands at a wandering place (new fingers grow from it)
 *    audioKick       -> the highlights flash (light)
 *
 *  Knobs: tiltP (how strongly the tilt combs the corridors), widthP (corridor width), glossP (how mirror-like),
 *  hueP.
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
uniform float audioBass;        ///< Bass band level, 0..1.
uniform float audioKick;        ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioOnset;       ///< Onset envelope (any instrument), 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).
uniform float audioSwell;       ///< Slow loudness envelope, 0..1 (seconds).

uniform float tiltP;  ///< Tilt knob, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float glossP; ///< Gloss knob: how mirror-like, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 320 180 600
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

// ---- shared building blocks (texture pool, noise, shapes) ----
/**  Pseudo-random number 0..1 from a float.
 *
 * @param n  The input value. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash11( float n )
{
    return fract( sin( n * 127.1 ) * 43758.5453 );
}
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
/**  The house palette: a colour of the photo on an arc that turns with the music's hue.
 *
 * @param t  Position on the palette arc, 0..1 for one turn. (in)
 *
 * @return
 *   The palette colour (RGB).
 **/
vec3 imgPalette( float t )
{
    float ang = audioChromaHue + audioAdvance * 0.04 + t * 6.2831853;
    float rad = 0.16 + 0.08 * sin( audioAdvance * 0.013 );
    // the photo at a coarse mip (~64 texels): the point drifts with the key, and at full detail every fine line it
    // crossed flashed the palette for a few frames (the jump screening of 02.12.2026)
    vec3  pc = imgLod( clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 ), 4.0 );
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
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


/**  A cell wrapped into the field (the field is a torus).
 *
 * @param ip  The cell, anywhere. (in)
 *
 * @return
 *   The same cell inside 0..stateRes-1.
 *
 * The wrap uses floor, not %: GLSL leaves % undefined for a negative operand, and NVIDIA's -1 % 200 read a cell in
 * the middle of the field (a rotor-router grew four discs from one source).
 **/
ivec2 stWrap( ivec2 ip )
{
    vec2 s = stateRes;
    return ivec2( vec2( ip ) - s * floor( ( vec2( ip ) + 0.5 ) / s ) );
}
/**  The field at a cell, wrapped around.
 *
 * @param ip  The cell. (in)
 *
 * @return
 *   The cell's state from the last step.
 **/
vec4 stAt( ivec2 ip )
{
    return texelFetch( texState, stWrap( ip ), 0 );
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
/**  Where the screen shows the field: a screen point (screenP()) mapped to field cells, the field's height filling
 * the screen's height divided by zoom; the field repeats beyond it.
 *
 * @param p     The screen point. (in)
 * @param zoom  How many field heights the screen shows. (in)
 *
 * @return
 *   The coordinate in cells.
 **/
vec2 stView( vec2 p, float zoom )
{
    return ( p * zoom + vec2( 0.5 * stateRes.x / stateRes.y, 0.5 ) ) * stateRes.y;
}
/**  One explicit FitzHugh-Nagumo step for this cell with diffusion combed along the field's tilt (the state pass).
 *
 * @return
 *   u (fluid > 0), v, 0, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    if ( stateFrame < 0.5 )
    {
        // a spray of droplets to start from: they finger out and join into the labyrinth within seconds
        return vec4( hash21( floor( vec2( ip ) / 6.0 ) + 2.3 ) < 0.35 ? 1.0 : -1.0, 0.0, 0.0, 1.0 );
    }
    vec4  c = stAt( ip );
    vec2  e = stAt( ip + ivec2( 1, 0 ) ).rg, w = stAt( ip - ivec2( 1, 0 ) ).rg;
    vec2  n = stAt( ip + ivec2( 0, 1 ) ).rg, s = stAt( ip - ivec2( 0, 1 ) ).rg;
    vec2  ne = stAt( ip + ivec2( 1, 1 ) ).rg, nw = stAt( ip + ivec2( -1, 1 ) ).rg;
    vec2  se = stAt( ip + ivec2( 1, -1 ) ).rg, sw = stAt( ip - ivec2( 1, 1 ) ).rg;
    vec2  uxx = e + w - 2.0 * c.rg, uyy = n + s - 2.0 * c.rg, uxy = 0.25 * ( ne - nw - se + sw );
    float ang = 0.35 * audioHarmAdvance + 0.01 * sceneTime;
    vec2  t = vec2( cos( ang ), sin( ang ) );
    float an = 0.85 * clamp( tiltP, 0.0, 1.0 );
    vec2  dtt = t.x * t.x * uxx + 2.0 * t.x * t.y * uxy + t.y * t.y * uyy;
    vec2  diff = ( 1.0 - 0.5 * an ) * ( uxx + uyy ) + an * dtt;
    float sc = ( 0.6 + 0.8 * clamp( widthP, 0.0, 1.0 ) ) * ( 1.2 - 0.5 * clamp( audioSwell, 0.0, 1.0 ) );
    float eps = 0.04, a1 = 2.0, a0 = -0.05, delta = 4.0, dt = 0.022; // stable with the combed diffusion
    float u = c.r, v = c.g;
    float u2 = u + dt * ( u - u * u * u - v + sc * diff.x );
    float v2 = v + dt * ( eps * ( u - a1 * v - a0 ) + delta * sc * diff.y );
    // an onset: a drop at a place drawn every 40 steps
    float slot = floor( stateFrame / 40.0 );
    vec2  at = vec2( hash11( slot * 2.6 + 0.3 ), hash11( slot * 4.4 + 0.6 ) ) * stateRes;
    vec2  d = vec2( ip ) - at;
    d -= stateRes * floor( d / stateRes + 0.5 );
    if ( mod( stateFrame, 40.0 ) < 1.0 && clamp( audioOnset, 0.0, 1.0 ) > 0.6 && length( d ) < 6.0 )
        u2 = 1.0;
    return vec4( clamp( u2, -2.0, 2.0 ), clamp( v2, -2.0, 2.0 ), 0.0, 1.0 );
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
    vec2  cc = stView( p, 0.6 );
    float u = stLin( cc ).r;
    float hgt = smoothstep( -0.6, 0.6, u );
    vec2  g = vec2( smoothstep( -0.6, 0.6, stLin( cc + vec2( 1.0, 0.0 ) ).r )
                        - smoothstep( -0.6, 0.6, stLin( cc - vec2( 1.0, 0.0 ) ).r ),
                    smoothstep( -0.6, 0.6, stLin( cc + vec2( 0.0, 1.0 ) ).r )
                        - smoothstep( -0.6, 0.6, stLin( cc - vec2( 0.0, 1.0 ) ).r ) );
    vec3  nrm = normalize( vec3( -g * 1.6, 1.0 ) );
    // the fluid mirrors the photo: the reflected ray reads it a little way off
    vec3  refl = reflect( vec3( 0.0, 0.0, -1.0 ), nrm );
    vec2  uv = p * 0.7 + 0.5 + 0.004 * sceneTime * vec2( 1.0, 0.4 );
    vec3  mirror = imgLod( uv + refl.xy * 0.15, 1.2 );
    vec3  plate = imgLod( uv, 0.6 );
    vec3  l = normalize( vec3( -0.4, 0.5, 0.8 ) );
    float spec = pow( max( dot( reflect( -l, nrm ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 40.0 );
    float gloss = 0.4 + 0.5 * clamp( glossP, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    // a black mirror: the photo seen in it, brighter where the surface tilts toward the view's edge (Fresnel)
    float fres = 0.35 + 0.65 * pow( 1.0 - nrm.z, 0.6 );
    vec3  fluid = mirror * gloss * fres * 1.2 + vec3( 0.015 );
    vec3  col = mix( plate * 0.85, fluid, hgt );
    col += mix( tone, vec3( 1.0 ), 0.6 ) * spec * hgt * ( 0.6 + 0.9 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
