#version 330 core
/*****************************************************************************\
 *                              SandpileIdentityMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SANDPILE IDENTITY MANDALA: the identity of the abelian sandpile on a rectangle -- the one stable pile that,
 *  added to any other, changes nothing -- a razor-sharp fractal mandala.
 *
 *  It is built live: grains rain in at the border (the burning configuration, which is the same as adding nothing),
 *  cells holding four topple to their neighbours, and avalanches sweep inward; once the centre has toppled every
 *  cell has (Dhar's burning test), the rain stops, and the pile settles into the mandala.  The rectangle is
 *  mirrored at its edges across the frame.  Each height shows its own cut of the photo; toppling cells glow.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioDrop       -> the border is fed once more: every cell topples exactly once, an avalanche runs in from the
 *                       edges and the mandala forms again (structure)
 *    audioPhrasePos  -> the same at the start of every phrase
 *    audioPhase      -> the palette turns through the photo (integrated)
 *    audioKick       -> the toppling cells flash (light)
 *
 *  Knobs: sizeP (the rectangle: small and coarse or large and fine), aspectP (its proportions), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioDrop;      ///< Drop envelope: high after a detected drop, decaying.
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP;   ///< Size knob, 0..1.
uniform float aspectP; ///< Aspect knob: its proportions, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 144 144 960 32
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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/**  The rectangle's size in cells.
 *
 * @return
 *   Width and height.
 **/
ivec2 rectSize()
{
    float w = floor( 80.0 + 60.0 * clamp( sizeP, 0.0, 1.0 ) );
    float h = floor( w * ( 0.5 + 0.45 * clamp( aspectP, 0.0, 1.0 ) ) );
    return ivec2( int( w ), int( h ) );
}
/**  A cell's height, 0 outside the rectangle (the sink).
 *
 * @param ip  The cell. (in)
 * @param r   The rectangle's size. (in)
 *
 * @return
 *   The grains on the cell.
 **/
float heightAt( ivec2 ip, ivec2 r )
{
    if ( ip.x < 0 || ip.y < 0 || ip.x >= r.x || ip.y >= r.y )
        return 0.0;
    return texelFetch( texState, ip, 0 ).r;
}

/**  One parallel toppling step for this cell (the state pass): a cell with z grains fires floor(z / 4) times at once
 * (the result is the same in any order -- the pile is abelian); the border is fed while the mandala builds and
 * again on a drop.
 *
 * @return
 *   Grains, toppling glow, 1 once the cell has toppled, 1.
 **/
vec4 stateStep()
{
    ivec2 ip = stCell();
    ivec2 r = rectSize();
    if ( stateFrame < 0.5 || ip.x >= r.x || ip.y >= r.y )
        return vec4( 0.0 );
    vec4  c = texelFetch( texState, ip, 0 );
    float z = c.r;
    float fire = floor( z / 4.0 );
    float z2 = z - 4.0 * fire;
    z2 += floor( heightAt( ip + ivec2( 1, 0 ), r ) / 4.0 ) + floor( heightAt( ip - ivec2( 1, 0 ), r ) / 4.0 )
          + floor( heightAt( ip + ivec2( 0, 1 ), r ) / 4.0 ) + floor( heightAt( ip - ivec2( 0, 1 ), r ) / 4.0 );
    // the burning configuration: one grain per edge to the sink
    float beta = float( ip.x == 0 ) + float( ip.x == r.x - 1 ) + float( ip.y == 0 ) + float( ip.y == r.y - 1 );
    bool  build = texelFetch( texState, r / 2, 0 ).b < 0.5; // until the centre has toppled: then every cell has
    bool  phrase = audioPhrasePos > 0.001 && audioPhrasePos < 0.03;
    bool  feed = mod( stateFrame, 480.0 ) < 1.0 && ( clamp( audioDrop, 0.0, 1.0 ) > 0.5 || phrase );
    if ( build )
        z2 += 4.0 * beta; // four burning configurations a step: the same in the end
    else if ( feed )
        z2 += beta;
    // (a toppling cell glows up over a few steps: lit at once, an avalanche lit half the mandala in one frame --
    // the catalogue bench, 03.12.2026)
    // (at 0.012 a step up and 0.994 down: the pile takes 32 steps a frame, and at 0.3 and 0.96 a toppling cell was
    // at full glow within the frame and dark three frames later -- an avalanche lit a third of the mandala for five
    // frames, 11 times its neighbourhood on the recheck of the catalogue bench, 03.12.2026)
    float glow = fire > 0.5 ? mix( c.g, 1.0, 0.012 ) : c.g * 0.994;
    // a: the cell's height averaged over about a fifth of a second (200 of the 960 steps a second) -- what the
    // picture shows.  The pile topples 32 steps a frame, and shown as it stood, every cell of an avalanche had
    // another height in every frame: half the mandala another picture 30 times a second (the rechecks of the
    // catalogue bench, 03.12.2026).
    return vec4( z2, glow, max( c.b, fire > 0.5 ? 1.0 : 0.0 ), mix( c.a, min( z2, 4.0 ), 0.005 ) );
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
    ivec2 r = rectSize();
    vec2  rs = vec2( r );
    // the rectangle mirrored at its edges across the frame, its height filling 0.95 of the screen
    vec2  q = p / 0.95 * rs.y + 0.5 * rs;
    vec2  m = rs - abs( mod( q, 2.0 * rs ) - rs );
    ivec2 cell = clamp( ivec2( floor( m ) ), ivec2( 0 ), r - 1 );
    vec4  c = texelFetch( texState, cell, 0 );
    // the averaged height (the state's a): the looks of the two whole heights about it, mixed
    float hs = clamp( c.a, 0.0, 4.0 );
    float h0 = floor( hs ), h1 = min( h0 + 1.0, 4.0 ), hw = hs - h0;
    vec2  f = abs( fract( m ) - 0.5 );
    float bevel = 1.0 - 0.3 * smoothstep( 0.32, 0.5, max( f.x, f.y ) );
    vec2  uv = q / rs.y * 0.7 + 0.012 * sceneTime * vec2( 1.0, 0.6 ); // the photo drifts under the mandala
    // every height its own cut of the photo
    vec3 tone0 = imgPalette( h0 * 0.17 + 0.03 * audioPhase ), tone1 = imgPalette( h1 * 0.17 + 0.03 * audioPhase );
    vec3 tone = mix( tone0, tone1, hw );
    vec3 col = mix( mix( imgLod( uv + vec2( 0.31, 0.53 ) * h0, 0.4 ), tone0, 0.45 ) * ( 0.15 + 0.3 * h0 ),
                    mix( imgLod( uv + vec2( 0.31, 0.53 ) * h1, 0.4 ), tone1, 0.45 ) * ( 0.15 + 0.3 * h1 ), hw )
               * bevel;
    col += mix( tone, vec3( 1.0 ), 0.4 ) * c.g * ( 0.5 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    col += mix( tone, vec3( 1.0 ), 0.5 ) * min( max( c.r - 3.5, 0.0 ) * 0.05, 0.6 ); // piles above three glow
    finish( col );
}
