#version 330 core
/*****************************************************************************\
 *                              CoulombExplosionBloom.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  COULOMB EXPLOSION BLOOM: a cloud of round charges blown apart by its own repulsion -- a Coulomb explosion.
 *
 *  The cloud is densest in the middle, so the charges there are pushed hardest relative to where they start: they
 *  overtake those farther out, and the cloud does not simply swell but piles itself into a bright shell racing
 *  outward, with a thinning core behind it.  Every phrase a new cloud gathers and bursts, fading in as the last one
 *  fades out; every charge is a bead coloured by the photo at the place it started.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos  -> each phrase one cloud: gathering, bursting, fading (continuous across the phrases)
 *    audioSwell      -> how hard the cloud bursts
 *    audioKick       -> the beads flash (light)
 *
 *  Knobs: chargeP (how many charges), spreadP (the cloud's size), photoP (photo share), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).

uniform float chargeP; ///< Charge knob: how many charges, 0..1.
uniform float spreadP; ///< Spread knob, 0..1.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

float gSig = 0.1;  ///< the cloud's width
float gKick = 1.0; ///< how hard it bursts
float gTau = 0.0;  ///< the time since the burst

/**  Where a charge starting at radius r0 stands now: driven out by the charge inside its radius (Gaussian cloud).
 *
 * @param r0  The starting radius. (in)
 *
 * @return
 *   The radius now.
 **/
float radiusNow( float r0 )
{
    float Q = 1.0 - exp( -r0 * r0 / ( 2.0 * gSig * gSig ) );
    float v = gKick * sqrt( Q / max( r0, 1e-4 ) ) * 0.12;
    return r0 + v * gTau * ( 1.0 - exp( -gTau / 0.5 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float prog = audioPhrasePos;
    gSig = 0.06 + 0.05 * clamp( spreadP, 0.0, 1.0 );
    gKick = 0.7 + 0.8 * clamp( audioSwell, 0.0, 1.0 );
    gTau = 3.2 * prog;
    float alpha = smoothstep( 0.0, 0.05, prog ) * ( 1.0 - smoothstep( 0.92, 1.0, prog ) );
    vec2  ctr = 0.15 * vec2( sin( 0.05 * sceneTime ), cos( 0.037 * sceneTime ) );
    vec2  q = p - ctr;
    float r = length( q );
    vec2  dir = q / max( r, 1e-5 );
    float sp = 0.012 - 0.005 * clamp( chargeP, 0.0, 1.0 );
    vec3  tone = imgPalette( 0.6 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.3 + 0.5, 5.0 ) * 0.1;
    // every starting radius that lands here now (more than one inside the shell, where charges have overtaken)
    float prev_f = radiusNow( 0.0 ) - r;
    float prev_r0 = 0.0;
    float glow = 0.0;
    for ( int k = 1; k <= 28; ++k )
    {
        float r0 = float( k ) / 28.0 * 4.5 * gSig;
        float fv = radiusNow( r0 ) - r;
        if ( sign( fv ) != sign( prev_f ) )
        {
            float rc = mix( prev_r0, r0, prev_f / ( prev_f - fv ) );
            vec2  x0 = dir * rc;
            vec2  g = x0 / sp;
            vec2  cell = floor( g );
            for ( int j = -1; j <= 1; ++j )
                for ( int i = -1; i <= 1; ++i )
                {
                    vec2  cc = cell + vec2( float( i ), float( j ) );
                    vec2  site = ( cc + 0.5 + 0.35 * ( hash22( cc ) - 0.5 ) ) * sp;
                    float rs = length( site );
                    float dens = exp( -rs * rs / ( 2.0 * gSig * gSig ) );
                    float exist = smoothstep( hash21( cc + 3.3 ) - 0.05, hash21( cc + 3.3 ) + 0.05, dens * 1.2 );
                    if ( exist < 0.001 )
                        continue;
                    vec2  now = site / max( rs, 1e-5 ) * radiusNow( rs );
                    float d = length( q - now );
                    float rad = sp * 0.5;
                    float bead = smoothstep( rad, rad * 0.45, d ) * exist;
                    glow += exp( -d * d / ( rad * rad * 4.0 ) ) * 0.08 * exist;
                    if ( bead > 0.001 )
                    {
                        vec3 photo = imgLod( ( site + ctr ) * 0.9 + 0.5, 1.0 );
                        vec3 cb = mix( tone * 1.4, photo * 1.6, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) )
                                  * ( 1.0 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
                        col = mix( col, cb, bead * alpha );
                    }
                }
        }
        prev_f = fv;
        prev_r0 = r0;
    }
    col += tone * glow * alpha * 1.5;
    finish( col * 1.4 );
}
