#version 330 core
/*****************************************************************************\
 *                              MagneticDipoleSwarm.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MAGNETIC DIPOLE SWARM: a swarm of small magnetic spheres -- each a dipole, so they snap together head to tail
 *  into chains, and short chains close on themselves into rings, the lowest-energy shape without an outside field.
 *
 *  When an outside field pulls (the bass), the rings break open and straighten into chains lined up along it; when
 *  it lets go, the chains curl shut into rings again.  The field's direction turns slowly; the spheres are shaded
 *  little balls carrying the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBass       -> the outside field (smoothed on the state pass): rings open into chains along it
 *    audioPhase      -> the field's direction turns (integrated)
 *    audioAdvance    -> the swarm drifts (integrated)
 *    audioKick       -> the spheres' sheen flashes (light)
 *
 *  Knobs: lengthP (spheres per chain), sizeP (the spheres' size), photoP (photo share), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float lengthP; ///< Length knob: spheres per chain, 0..1.
uniform float sizeP;   ///< Size knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

/**  Pseudo-random 2D vector (each 0..1) from a 2D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   Two pseudo-random numbers 0..1.
 **/
vec2 hash22( vec2 p )
{
    vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.xx + p3.yz ) * p3.zy );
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


/**  The state pass: the bass smoothed over about a third of a second, so the spheres glide between ring and chain.
 *
 * @return
 *   The smoothed bass, 0, 0, 1.
 **/
vec4 stateStep()
{
    float b = clamp( audioBass, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return vec4( b, 0.0, 0.0, 1.0 );
    return vec4( mix( texelFetch( texState, ivec2( 0, 0 ), 0 ).r, b, 0.05 ), 0.0, 0.0, 1.0 );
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
    float r = 0.012 + 0.008 * clamp( sizeP, 0.0, 1.0 );
    float n = floor( 6.0 + 6.0 * clamp( lengthP, 0.0, 1.0 ) );
    float cell_s = 2.0 * r * n * 0.42 + 4.0 * r; // a ring's span plus a margin
    vec2  drift = vec2( 0.012 * sceneTime + 0.03 * audioAdvance, 0.004 * sceneTime );
    vec2  q = p + drift;
    vec2  cell = floor( q / cell_s );
    float fa = 0.02 * audioPhase + 0.03 * sceneTime;
    vec2  B = vec2( cos( fa ), sin( fa ) );                  // the outside field's direction
    float pull = texelFetch( texState, ivec2( 0, 0 ), 0 ).r; // the bass, smoothed
    vec3  tone = imgPalette( 0.3 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    float best_z = -1.0;
    for ( int j = -1; j <= 1; ++j )
        for ( int i = -1; i <= 1; ++i )
        {
            vec2 cc = cell + vec2( float( i ), float( j ) );
            vec2 h = hash22( cc );
            vec2 ctr = ( cc + 0.5 ) * cell_s + ( h - 0.5 ) * cell_s * 0.25;
            // ring (m = 0) or chain (m = 1): the stronger the field and the weaker this group's own closure, the
            // straighter
            float m = smoothstep( 0.0, 1.0, clamp( 1.6 * pull - 0.9 * h.x + 0.15, 0.0, 1.0 ) );
            float spin = 0.15 * sceneTime * ( h.y - 0.5 );
            float R = n * 2.0 * r / 6.2831853;
            for ( int k = 0; k < 12; ++k )
            {
                if ( float( k ) >= n )
                    break;
                float fk = float( k );
                float ang = 6.2831853 * fk / n + spin;
                vec2  ring_p = R * vec2( cos( ang ), sin( ang ) );
                vec2  chain_p = B * ( fk - 0.5 * ( n - 1.0 ) ) * 2.0 * r;
                vec2  bp = ctr + mix( ring_p, chain_p, m );
                vec2  d = q - bp;
                float dd = dot( d, d );
                if ( dd < r * r )
                {
                    float z = sqrt( 1.0 - dd / ( r * r ) );
                    if ( z > best_z )
                    {
                        best_z = z;
                        vec3  nrm = vec3( d / r, z );
                        vec3  photo = imgLod( ( bp - drift ) * 0.55 + 0.5 + d * 0.5, 0.8 );
                        float diff = 0.35 + 0.65 * max( dot( nrm, normalize( vec3( -0.4, 0.5, 0.75 ) ) ), 0.0 );
                        float spec = pow(
                            max( dot( reflect( vec3( 0.0, 0.0, -1.0 ), nrm ), normalize( vec3( -0.4, 0.5, 0.75 ) ) ),
                                 0.0 ),
                            30.0 );
                        col = mix( tone * 1.2, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * diff
                              + spec * ( 0.3 + 0.6 * clamp( audioKick, 0.0, 1.0 ) );
                    }
                }
            }
        }
    finish( col );
}
