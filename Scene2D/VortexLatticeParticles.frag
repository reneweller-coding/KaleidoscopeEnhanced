#version 330 core
/*****************************************************************************\
 *                              VortexLatticeParticles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  VORTEX LATTICE PARTICLES: round tracer particles riding a lattice of vortices that keeps deforming -- a
 *  checkerboard of eddies turning left and right by turns (the cellular flow), sheared and breathing, its cells
 *  leaning over and straightening.
 *
 *  Every particle is traced back along the flow to where it came from and wears the photo's colour from there; they
 *  fade in and out over a few seconds, so the lattice of swirling beads renews itself.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase      -> the lattice deforms: shear and breath (integrated)
 *    audioSwell      -> the eddies spin faster
 *    audioKick       -> the particles flash (light)
 *
 *  Knobs: cellsP (eddies across the frame), densityP (the particles' density), photoP (photo share), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float cellsP;   ///< Cells knob: eddies across the frame, 0..1.
uniform float densityP; ///< Density knob, 0..1.
uniform float photoP;   ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

float gK = 6.0;  ///< the eddies' wave number
float gPh = 0.0; ///< the deformation's phase

/**  The deforming cellular flow's velocity.
 *
 * @param x  The point. (in)
 *
 * @return
 *   The velocity (the curl of psi = sin(k x') sin(k y), with x' sheared by a breathing amount).
 **/
vec2 cellVel( vec2 x )
{
    float sh = 0.45 * sin( gPh ), br = 1.0 + 0.25 * sin( 0.7 * gPh + 1.0 );
    vec2  q = vec2( x.x + sh * x.y, x.y * br );
    float k = gK;
    float sx = sin( k * q.x ), cx = cos( k * q.x ), sy = sin( k * q.y ), cy = cos( k * q.y );
    // psi(q(x)): u = d psi / d y, v = -d psi / d x (chain rule through the shear)
    float dpx = k * cx * sy, dpy = k * sx * cy;
    float dpsi_dx = dpx, dpsi_dy = dpx * sh + dpy * br;
    return vec2( dpsi_dy, -dpsi_dx ) / ( k * k ) * 0.6;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 p = screenP();
    gK = 6.2831853 * ( 2.0 + 2.0 * clamp( cellsP, 0.0, 1.0 ) );
    gPh = 0.02 * audioPhase + 0.05 * sceneTime;
    float spin = 2.0 + 3.0 * clamp( audioSwell, 0.0, 1.0 );
    float spacing = 0.044 - 0.014 * clamp( densityP, 0.0, 1.0 );
    float rad = spacing * 0.33, life = 2.2;
    vec3  tone = imgPalette( 0.45 + 0.03 * audioPhase );
    vec3  col = richOf( p * 0.62 + 0.5, 3.5 ) * 0.25;
    for ( int ph = 0; ph < 2; ++ph )
    {
        float f = fract( sceneTime / life + 0.5 * float( ph ) );
        float w = 1.0 - abs( 2.0 * f - 1.0 );
        float tau = f * life * spin;
        vec2  x0 = p, xa = p + vec2( 0.003, 0.0 ), xb = p + vec2( 0.0, 0.003 );
        for ( int s = 0; s < 6; ++s )
        {
            float h = tau / 6.0;
            x0 -= cellVel( x0 ) * h;
            xa -= cellVel( xa ) * h;
            xb -= cellVel( xb ) * h;
        }
        mat2  J = mat2( xa - x0, xb - x0 ) / 0.003;
        float det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
        mat2  ji = mat2( J[1][1], -J[0][1], -J[1][0], J[0][0] ) / ( abs( det ) > 1e-4 ? det : 1e-4 );
        vec2  g = x0 / spacing + float( ph ) * 0.41;
        vec2  cell = floor( g );
        float best = 1e9;
        vec2  best_c = cell;
        for ( int jj = -1; jj <= 1; ++jj )
            for ( int ii = -1; ii <= 1; ++ii )
            {
                vec2  cc = cell + vec2( float( ii ), float( jj ) );
                vec2  c = cc + 0.5 + 0.35 * ( hash22( cc + float( ph ) * 9.7 ) - 0.5 );
                float d = length( ji * ( ( g - c ) * spacing ) );
                if ( d < best )
                {
                    best = d;
                    best_c = cc;
                }
            }
        float dot_a = smoothstep( rad, rad * 0.5, best );
        vec2  orig = ( best_c + 0.5 - float( ph ) * 0.41 ) * spacing;
        vec3 photo = richOf( orig * 0.55 + 0.5, 3.6 ); // the mean over a grain: a finer level blinked with every detail
                                                       // that wandered under it
        vec3 c = mix( tone * 1.3, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                 * ( 1.0 + 0.4 * clamp( audioKick, 0.0, 1.0 ) );
        col = mix( col, c * ( 0.75 + 0.5 * smoothstep( rad, 0.0, best ) ), dot_a * w );
    }
    finish( col );
}
