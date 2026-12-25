#version 330 core
/*****************************************************************************\
 *                              SongFormRings.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SONG FORM RINGS: the song's form laid down as the growth rings of a tree -- every section of the music adds a
 *  ring, growing outward while the section lasts, and a section that comes back (the chorus again) wears the same
 *  cut of the photo as before, so the form reads in the rings: verse, chorus, verse, chorus, bridge.
 *
 *  As the rings pile up the trunk draws back so the newest ring stays in view; each ring shades darker toward its
 *  edge like latewood, and the rings wander a little, as wood does.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSectionId  -> every new section starts a ring; its label picks the ring's photo (counted on the state
 *    pass)
 *    audioSectionAge -> the ring grows while its section lasts
 *    audioKick       -> the growing ring's edge flashes (light)
 *
 *  Knobs: widthP (the rings' width), wobbleP (how much the rings wander), photoP (photo share), hueP.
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
uniform float audioChromaHue;  ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                               ///< 0..1 level.
uniform float audioPhase;      ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSectionId;  ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionAge; ///< Seconds since the current song section began (starts over at every change).
uniform float audioKick;       ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float widthP;  ///< Width knob, 0..1.
uniform float wobbleP; ///< Wobble knob: how much the rings wander, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 64 2 30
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


/**  The state pass: row 1, texel 0 counts the sections (and remembers the last id), texel 1 is the growth, gliding
 * toward the count plus the current ring's share; row 0 holds each ring's section label.
 *
 * @return
 *   Row 0: the label (r); row 1: the count (r) and last id (g) in texel 0, the growth (r) in texel 1.
 **/
vec4 stateStep()
{
    ivec2 ip = ivec2( gl_FragCoord.xy );
    float sid = max( audioSectionId, 0.0 );
    vec4  cnt = texelFetch( texState, ivec2( 0, 1 ), 0 );
    if ( stateFrame < 0.5 )
    {
        if ( ip.y == 1 && ip.x == 0 )
            return vec4( 0.0, sid, 0.0, 1.0 );
        return vec4( ip.y == 0 ? sid : 0.0, 0.0, 0.0, 1.0 );
    }
    bool  changed = abs( sid - cnt.g ) > 0.5;
    float count = cnt.r + ( changed ? 1.0 : 0.0 );
    if ( ip.y == 1 )
    {
        if ( ip.x == 0 )
            return vec4( count, sid, 0.0, 1.0 );
        if ( ip.x == 1 )
        {
            float g = texelFetch( texState, ivec2( 1, 1 ), 0 ).r;
            float target = count + min( max( audioSectionAge, 0.0 ) / 40.0, 0.95 );
            return vec4( mix( g, target, 0.01 ), 0.0, 0.0, 1.0 );
        }
        return vec4( 0.0 );
    }
    vec4 me = texelFetch( texState, ip, 0 );
    if ( changed && ip.x == int( mod( count, 64.0 ) ) )
        return vec4( sid, 0.0, 0.0, 1.0 ); // the new ring's label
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
    float g = texelFetch( texState, ivec2( 1, 1 ), 0 ).r;
    float W = 0.06 + 0.05 * clamp( widthP, 0.0, 1.0 );
    float scale = 0.46 / ( ( g + 0.6 ) * W ); // the trunk draws back so the newest ring stays in view
    float ang = atan( p.y, p.x );
    float wob = ( 0.15 + 0.5 * clamp( wobbleP, 0.0, 1.0 ) )
                * ( valueNoise2( 2.0 * vec2( cos( ang ), sin( ang ) ) + vec2( 3.3, 1.6 ) ) - 0.5 ); // on a circle: the
                                                                                                    // rings close
    float u = length( p ) / ( W * scale ) * ( 1.0 + 0.12 * wob ) - 0.6; // the radius in rings
    vec3  tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3  col = imgLod( vec2( ang / 6.2831853 * 4.0, length( p ) * 4.0 ), 2.0 ) * 0.25; // the bark beyond the newest
                                                                                        // ring
    if ( u < 0.0 )
    {
        col = imgLod( p * 2.0 + 0.5, 2.0 ) * 0.4; // the pith
    }
    else if ( u < g )
    {
        float ring = floor( u );
        float within = fract( u );
        float label = texelFetch( texState, ivec2( int( mod( ring, 64.0 ) ), 0 ), 0 ).r;
        float hl = hash11( label * 3.17 + 0.5 );
        vec2  uv = vec2( 0.5 ) + 0.35 * vec2( cos( hl * 6.2831853 ), sin( hl * 6.2831853 ) )
                   + rot2( hl * 6.2831853 ) * p * 0.6;
        vec3  photo = imgLod( uv, 0.6 );
        vec3  tr = imgPalette( hl + 0.03 * audioPhase );
        float late = smoothstep( 0.55, 1.0, within );
        vec3  c = mix( tr * 1.2, photo * 1.4, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 1.0 - 0.45 * late );
        bool  growing = ring + 1.0 > g;
        if ( growing )
            c += mix( tr, vec3( 1.0 ), 0.5 ) * smoothstep( 0.08, 0.0, g - u ) * 0.6
                 * ( 0.4 + clamp( audioKick, 0.0, 1.0 ) );
        col = c;
    }
    finish( col * 1.05 );
}
