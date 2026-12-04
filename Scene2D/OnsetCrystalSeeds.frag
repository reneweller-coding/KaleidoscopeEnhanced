#version 330 core
/*****************************************************************************\
 *                              OnsetCrystalSeeds.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  ONSET CRYSTAL SEEDS: every onset in the music sows a crystal -- a seed somewhere in the frame from which a
 *  polygonal crystal grows outward, its own cut of the photo inside it, until the next ones grow over it.
 *
 *  The newest crystal lies on top, so the frame is a living patchwork of overlapping crystal faces, the busy
 *  passages scattering many small ones, the quiet passages letting a few grow large.  The seeds are kept on the
 *  state pass.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset      -> each onset sows a crystal (on the state pass); its strength sets the crystal's facets
 *    audioKick       -> the youngest crystals' faces flash (light)
 *
 *  Knobs: growthP (how fast the crystals grow), facetP (the crystals' facets), photoP (photo share), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float growthP; ///< Growth knob: how fast the crystals grow, 0..1.
uniform float facetP;  ///< Facet knob: the crystals' facets, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 65 1 60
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

/**  2D rotation matrix.
 *
 * @param a  The angle in radians. (in)
 *
 * @return
 *   The rotation matrix.
 **/
mat2 rot2( float a )
{
    float c = cos( a ), s = sin( a );
    return mat2( c, -s, s, c );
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
/**  The state pass: texel 64 detects onsets (at most four a second) and counts them; texel j, when its turn comes,
 * takes a new seed: place, birth time, facets.
 *
 * @return
 *   Texel 64: the count (r), the time of the last onset (g); texel j: the place (rg), the birth (b), the facets
 *   (a).
 **/
vec4 stateStep()
{
    int   i = int( gl_FragCoord.x );
    float now = stateFrame / 60.0;
    vec4  ctl = texelFetch( texState, ivec2( 64, 0 ), 0 );
    bool  onset = clamp( audioOnset, 0.0, 1.0 ) > 0.45 && now - ctl.g > 0.25;
    if ( stateFrame < 0.5 )
    {
        if ( i == 64 )
            return vec4( 0.0, -10.0, 0.0, 1.0 );
        return vec4( ( stRand( 0 ) - 0.5 ) * vec2( 1.78, 1.0 ), -0.6 * float( 64 - i ),
                     4.0 + floor( 4.0 * stRand( 1 ) ) ); // a patchwork to start from
    }
    if ( i == 64 )
        return onset ? vec4( ctl.r + 1.0, now, 0.0, 1.0 ) : ctl;
    vec4 me = texelFetch( texState, ivec2( i, 0 ), 0 );
    if ( onset && i == int( mod( ctl.r + 1.0, 64.0 ) ) )
    {
        float facets = 3.0 + floor( 5.0 * clamp( audioOnset, 0.0, 1.0 ) ) + floor( 2.0 * stRand( 1 ) );
        return vec4( ( stRand( 0 ) - 0.5 ) * vec2( 1.78, 1.0 ), now, facets );
    }
    return me;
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
    float now = stateFrame / 60.0 + stateFrac / 60.0;
    float v = 0.04 + 0.08 * clamp( growthP, 0.0, 1.0 );
    float best_b = -1e9;
    vec4  best = vec4( 0.0 );
    int   best_i = 0;
    for ( int i = 0; i < 64; ++i )
    {
        vec4  s = texelFetch( texState, ivec2( i, 0 ), 0 );
        float age = now - s.b;
        if ( age < 0.0 || s.b < best_b )
            continue;
        // the crystal's polygonal reach (its facets set by the seed, its turn by its index)
        vec2  d = p - s.xy;
        float n = s.a + floor( 3.0 * clamp( facetP, 0.0, 1.0 ) );
        float th = atan( d.y, d.x ) + float( i ) * 1.37;
        float sec = 6.2831853 / n;
        float poly = length( d ) * cos( mod( th, sec ) - 0.5 * sec ) / cos( 0.5 * sec );
        if ( poly < v * age )
        {
            best_b = s.b;
            best = s;
            best_i = i;
        }
    }
    vec3 col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    if ( best_b > -1e8 )
    {
        float age = now - best.b;
        float hc = hash11( float( best_i ) * 7.13 + floor( best.b * 3.0 ) );
        vec2  uv = 0.5 + 0.3 * vec2( cos( 6.2831853 * hc ), sin( 6.2831853 * hc ) )
                   + rot2( 6.2831853 * hc ) * ( p - best.xy ) * 0.7;
        vec3  photo = imgLod( uv, 0.5 );
        vec3  tone = imgPalette( hc + 0.03 * audioPhase );
        // the face: a facet shading by angle, the fresh edge glowing
        vec2  d = p - best.xy;
        float n = best.a + floor( 3.0 * clamp( facetP, 0.0, 1.0 ) );
        float th = atan( d.y, d.x ) + float( best_i ) * 1.37;
        float facet = floor( mod( th, 6.2831853 ) / ( 6.2831853 / n ) );
        float shade = 0.75 + 0.25 * hash11( facet + hc * 10.0 );
        vec3  c = mix( tone * 1.2, photo * 1.4, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * shade;
        float sec = 6.2831853 / n;
        float poly = length( d ) * cos( mod( th, sec ) - 0.5 * sec ) / cos( 0.5 * sec );
        float front = smoothstep( 0.012, 0.0, v * age - poly ) * exp( -age / 6.0 );
        c += mix( tone, vec3( 1.0 ), 0.6 ) * front * ( 0.5 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
        col = c;
    }
    finish( col * 1.05 );
}
