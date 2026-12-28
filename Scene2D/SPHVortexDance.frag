#version 330 core
/*****************************************************************************\
 *                              SPHVortexDance.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SPH VORTEX DANCE: a whole frame of round drops swirling as one liquid -- no vessel, no splash, the flow periodic
 *  in both directions.
 *
 *  Eight point vortices, half turning one way and half the other, dance round each other by their own mutual
 *  induction (a state of eight cells, stepped on the state pass), and the drops ride the flow they make: each drop
 *  is traced back along the stream to where it came from and wears the photo's colour from there.  The drops stay
 *  round: their shape is measured in the frame, not where they came from; they fade in and out over a few seconds,
 *  so the liquid renews itself.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the vortices' strengths swell and ebb (integrated)
 *    audioRoughness  -> the viscosity: rough sound widens the vortex cores
 *    audioKick       -> the drops flash (light)
 *
 *  Knobs: dropP (the drops' density), speedP (the dance's pace), photoP (photo share), hueP.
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
uniform float audioRoughness; ///< Roughness (dissonance) of the sound, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float dropP;  ///< Drop knob: the drops' density, 0..1.
uniform float speedP; ///< Speed knob, 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 8 1 60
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
/**  The photo's picture at a place with its light and shade drawn apart and its colours further from grey: about 1 on
 * the mean.
 *
 * @param uv   Coordinate in the photo. (in)
 * @param lod  Mip level of the photo (0 = full detail). (in)
 *
 * @return
 *   The colour, about 1 on the mean.
 *
 * A material: multiplied with a light, or as it is.
 **/
vec3 richOf( vec2 uv, float lod )
{
    vec3  c = imgLod( uv, lod );
    float l = max( luma( c ), 0.004 ), x = log2( l / max( luma( imgLod( vec2( 0.5 ), 9.0 ) ), 0.04 ) );
    c = c / l * exp2( 1.5 * x / ( 1.0 + 0.22 * abs( x ) ) );
    return max( mix( vec3( luma( c ) ), c, 1.4 ), 0.0 );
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


const vec2 Domw = vec2( 1.7777778, 1.0 ); ///< the periodic domain: the frame itself (16:9, height 1)

/**  The shortest periodic offset in the domain.
 *
 * @param d  The raw offset. (in)
 *
 * @return
 *   The offset wrapped into half a domain.
 **/
vec2 wrapD( vec2 d )
{
    return d - Domw * floor( d / Domw + 0.5 );
}

/**  The velocity a set of point vortices induces at a point (Lamb-Oseen cores of radius a).
 *
 * @param x    The point. (in)
 * @param pos  The vortices' places. (in)
 * @param gam  Their strengths. (in)
 * @param a    The core radius. (in)
 *
 * @return
 *   The velocity.
 **/
vec2 vortexVel( vec2 x, vec2 pos[8], float gam[8], float a )
{
    vec2 u = vec2( 0.0 );
    for ( int j = 0; j < 8; ++j )
    {
        vec2  d = wrapD( x - pos[j] );
        float r2 = dot( d, d );
        u += gam[j] * vec2( -d.y, d.x ) / ( r2 + a * a ) * 0.1591549;
    }
    return u;
}

/**  The strength of vortex i: alternating signs, swelling with the music's phase.
 *
 * @param i  The vortex. (in)
 *
 * @return
 *   Its circulation.
 **/
float gammaOf( int i )
{
    float fi = float( i );
    return ( mod( fi, 2.0 ) < 0.5 ? 1.0 : -1.0 ) * ( 0.12 + 0.07 * hash11( fi * 3.7 ) )
           * ( 1.0 + 0.4 * sin( 0.03 * audioPhase + 1.7 * fi ) );
}

/**  The state pass: the vortices move with the velocity the others induce (their own core excluded).
 *
 * @return
 *   The vortex's place (xy), 0, 1.
 **/
vec4 stateStep()
{
    int i = int( gl_FragCoord.x );
    if ( stateFrame < 0.5 )
        return vec4( ( hash22( vec2( float( i ), 7.3 ) ) - 0.5 ) * Domw, 0.0, 1.0 );
    vec2  pos[8];
    float gam[8];
    for ( int j = 0; j < 8; ++j )
    {
        pos[j] = texelFetch( texState, ivec2( j, 0 ), 0 ).xy;
        gam[j] = j == i ? 0.0 : gammaOf( j );
    }
    float a = 0.05 + 0.05 * clamp( audioRoughness, 0.0, 1.0 );
    float dt = ( 0.6 + 1.2 * clamp( speedP, 0.0, 1.0 ) ) / 60.0;
    vec2  x = pos[i] + vortexVel( pos[i], pos, gam, a ) * dt;
    x = wrapD( x );
    return vec4( x, 0.0, 1.0 );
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
    vec2  pos[8];
    float gam[8];
    for ( int j = 0; j < 8; ++j )
    {
        pos[j] = texelFetch( texState, ivec2( j, 0 ), 0 ).xy;
        gam[j] = gammaOf( j );
    }
    float a = 0.05 + 0.05 * clamp( audioRoughness, 0.0, 1.0 );
    float spacing = 0.042 - 0.014 * clamp( dropP, 0.0, 1.0 );
    float rad = spacing * 0.32;
    float life = 2.4, speed_k = ( 0.6 + 1.2 * clamp( speedP, 0.0, 1.0 ) );
    vec3  tone = imgPalette( 0.35 + 0.03 * audioPhase );
    vec3  col = richOf( p * 0.62 + 0.5, 3.5 ) * 0.25;
    for ( int ph = 0; ph < 2; ++ph )
    {
        float f = fract( sceneTime / life + 0.5 * float( ph ) );
        float w = 1.0 - abs( 2.0 * f - 1.0 );
        float tau = f * life * speed_k;
        // trace back along the stream (and two neighbours, for the shape's stretch)
        vec2 x0 = p, xa = p + vec2( 0.004, 0.0 ), xb = p + vec2( 0.0, 0.004 );
        for ( int s = 0; s < 6; ++s )
        {
            float h = tau / 6.0;
            x0 -= vortexVel( x0, pos, gam, a ) * h;
            xa -= vortexVel( xa, pos, gam, a ) * h;
            xb -= vortexVel( xb, pos, gam, a ) * h;
        }
        mat2 J = mat2( xa - x0, xb - x0 ) / 0.004; // d(origin) / d(here)
        // the drops: a jittered lattice where they came from; their distance measured back here
        vec2  g = x0 / spacing + float( ph ) * 0.37;
        vec2  cell = floor( g );
        float best = 1e9;
        vec2  best_c = cell;
        for ( int jj = -1; jj <= 1; ++jj )
            for ( int ii = -1; ii <= 1; ++ii )
            {
                vec2  cc = cell + vec2( float( ii ), float( jj ) );
                vec2  c = cc + 0.5 + 0.35 * ( hash22( cc + float( ph ) * 13.1 ) - 0.5 );
                vec2  d_origin = ( g - c ) * spacing;
                float det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
                mat2  ji = mat2( J[1][1], -J[0][1], -J[1][0], J[0][0] ) / ( abs( det ) > 1e-4 ? det : 1e-4 );
                float d = length( ji * d_origin );
                if ( d < best )
                {
                    best = d;
                    best_c = cc;
                }
            }
        float drop = smoothstep( rad, rad * 0.55, best );
        vec2  orig = ( best_c + 0.5 ) * spacing - float( ph ) * 0.37 * spacing;
        vec3 photo = richOf( orig * 0.55 + 0.5, 3.4 ); // the mean over a grain: a finer level blinked with every detail
                                                       // that wandered under it
        vec3 c = mix( tone * 1.3, photo * 1.5, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) );
        c *= 0.75 + 0.5 * smoothstep( rad, 0.0, best ) + 0.4 * clamp( audioKick, 0.0, 1.0 );
        col = mix( col, c, drop * w );
    }
    finish( col * 1.35 );
}
