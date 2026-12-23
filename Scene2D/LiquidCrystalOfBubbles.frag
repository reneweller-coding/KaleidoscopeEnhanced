#version 330 core
/*****************************************************************************\
 *                              LiquidCrystalOfBubbles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  LIQUID CRYSTAL OF BUBBLES: a raft of round bubbles whose sizes follow the music -- every bubble listens to one
 *  band of the spectrum and swells while its band sounds, shrinks when it falls quiet.
 *
 *  The raft orders itself into a close hexagonal packing when the bubbles are alike, tears open into gaps when some
 *  of them shrink away, and coarsens when a few grow large and crowd their neighbours aside.  Each bubble holds the
 *  photo, lensed by its dome.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSpectrum   -> each bubble's size follows its own band (32 bands)
 *    audioAdvance    -> the raft drifts and its order slips (integrated)
 *    audioKick       -> the bubbles' rims flash (light)
 *
 *  Knobs: sizeP (the raft's spacing), orderP (how close to a perfect packing), photoP (photo share), hueP.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).

uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneTime;             ///< Seconds since this scene was activated.
uniform float sceneAdvance;          ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;          ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                     ///< backwards).
uniform float audioLevel;            ///< Overall loudness, 0..1.
uniform float audioValence;          ///< Mood valence: 0 dark .. 1 bright.
uniform float audioChromaHue;        ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioPhase;            ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioSpectrum[32];     ///< Spectrum bands, 0..1.
uniform float audioKick;             ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioSpectrumSlow[32]; ///< The spectrum bands over half a second, 0..1: geometry may follow them (rule
                                     ///< V7d).

uniform float sizeP;  ///< Size knob, 0..1.
uniform float orderP; ///< Order of the chain's four stages (one of 24), 0..1.
uniform float photoP; ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float a = 0.07 + 0.06 * clamp( sizeP, 0.0, 1.0 );
    vec2  drift = vec2( 0.02 * sceneTime + 0.05 * audioAdvance, 0.006 * sceneTime );
    vec2  q = p + drift;
    vec2  sk = vec2( q.x - q.y * 0.57735, q.y * 1.1547 ) / a;
    vec2  base = floor( sk );
    float disorder = 0.45 * ( 1.0 - clamp( orderP, 0.0, 1.0 ) );
    float tw = 0.25 * sceneTime + 0.6 * audioAdvance;
    vec3  tone = imgPalette( 0.5 + 0.03 * audioPhase );
    vec3  col = imgLod( p * 0.35 + 0.5, 4.0 ) * 0.18;
    float best_f = -1e9;
    vec3  best_col = col;
    for ( int j = -2; j <= 2; ++j )
        for ( int i = -2; i <= 2; ++i )
        {
            vec2 c = base + vec2( float( i ), float( j ) );
            vec2 h = hash22( c );
            vec2 site = vec2( c.x + 0.5 * c.y, c.y * 0.8660254 ) * a;
            site += a * disorder * ( vec2( valueNoise2( c * 0.7 + tw ), valueNoise2( c * 0.7 + 5.0 + tw ) ) - 0.5 )
                    * 2.0;
            int   band = int( h.x * 31.99 );
            float lvl = clamp( audioSpectrumSlow[band] * 1.6, 0.0, 1.0 );
            // (a bubble from 0.26 to 0.68 of the cell, not from 0.18: a drum hit raises several bands at once, and
            // every bubble on them grew to nearly four times its size within two frames -- the catalogue bench,
            // 03.12.2026)
            float r = a * ( 0.26 + 0.42 * lvl ) * ( 0.8 + 0.4 * h.y );
            vec2  d = q - site;
            float dl = length( d );
            // the bubble in front: the one whose surface lies highest here (a power diagram of domes)
            float f = r * r - dl * dl;
            if ( f > 0.0 && f > best_f )
            {
                best_f = f;
                float z = sqrt( f ) / r; // the dome's height, 0 at the rim .. 1 at the top
                vec2  lens = d / r * ( 1.0 - z ) * 0.08;
                vec3  photo = imgLod( ( site - drift ) * 0.5 + 0.5 + lens + d * 0.6, 0.6 );
                vec3  cb = mix( tone * 1.2, photo * 1.4, 0.5 + 0.45 * clamp( photoP, 0.0, 1.0 ) ) * ( 0.55 + 0.6 * z );
                float rim = smoothstep( 0.25, 0.0, z );
                cb += mix( tone, vec3( 1.0 ), 0.6 ) * rim * ( 0.25 + 0.5 * clamp( audioKick, 0.0, 1.0 ) );
                cb += pow( max( 1.0 - length( d / r - vec2( -0.35, 0.35 ) ), 0.0 ), 6.0 ) * 0.5; // a highlight
                best_col = cb;
            }
        }
    col = best_f > -1e8 ? best_col : col;
    finish( col );
}
