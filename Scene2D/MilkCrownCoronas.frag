#version 330 core
/*****************************************************************************\
 *                              MilkCrownCoronas.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MILK CROWN CORONAS: the milk crown impact: a drop hits a surface and throws up a crown of spikes; the picture
 *  shows many superposed crowns that grow from the points of impact and close again.
 *
 *  A jittered lattice of impacts, each with its own phase of the phrase: a ring that grows, a crown whose spikes
 *  are the ring's bulges, droplets at the tips, and ripples spreading outside; the photo is the surface the crowns
 *  stand in.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the rate of the impacts (the cycle runs once over the phrase) (periodic)
 *    audioHarmAdvance -> the number of spikes glides (integrated)
 *
 *  Knobs: sizeP (the spacing of the impacts), hueP.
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
uniform float audioChromaHue;   ///< Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a
                                ///< 0..1 level.
uniform float audioPhase;       ///< Rotation phase driven by the music (integrated, never jumps).
uniform float audioPhrasePos;   ///< Position within the current 8-bar phrase, 0..1.
uniform float audioHarmAdvance; ///< The harmony's advance: ~1 more with every chord change (integrated, never jumps
                                ///< back).

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float S = 0.28 + 0.2 * clamp( sizeP, 0.0, 1.0 );
    vec2  g = p / S;
    vec2  gi = floor( g );
    vec3  surf = imgLod( p * 0.85 + 0.5, 0.8 );
    vec3  col = surf * 0.8;
    float lum = 0.0;
    vec2  disp = vec2( 0.0 );
    float nsp = 9.0 + 4.0 * sin( 0.05 * audioHarmAdvance );
    float nk = floor( nsp ), nf = smoothstep( 0.2, 0.8, nsp - nk ); // whole numbers of spikes, one crown fading into
                                                                    // the next
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  cen = cj + 0.5 + 0.3 * ( h - 0.5 ) * 2.0;
            float ph = fract( audioPhrasePos * 2.0 + h.x );
            float R = ( 0.05 + 0.5 * pow( ph, 0.6 ) ) * 0.9;
            vec2  d = g - cen;
            float r = length( d );
            float a = atan( d.y, d.x );
            float spike = 0.5 + 0.5 * mix( cos( nk * a + 6.28 * h.y ), cos( ( nk + 1.0 ) * a + 6.28 * h.y ), nf );
            float life = ( 1.0 - ph ) * smoothstep( 0.0, 0.08, ph ); // rises, for a new drop starts where the old one
                                                                     // ended
            float crown = exp( -pow( ( r - R ) / ( 0.025 + 0.02 * spike ), 2.0 ) ) * ( 0.35 + 0.65 * spike ) * life;
            float tipdot = exp( -pow( ( r - R - 0.06 * spike ) / 0.012, 2.0 ) ) * pow( spike, 6.0 ) * life;
            float rip = sin( 36.0 * ( r - R ) ) * exp( -3.0 * max( r - R, 0.0 ) )
                        * exp( -pow( max( R - r, 0.0 ) * 0.0, 2.0 ) ) * smoothstep( R * 0.9, R * 1.05, r ) * life * 0.5;
            lum += crown * 1.2 + tipdot;
            disp += normalize( d + 1e-4 ) * rip * 0.01;
        }
    vec3 c = imgLod( ( p + disp ) * 0.85 + 0.5, 0.6 );
    c = mix( vec3( luma( c ) ), c, 1.2 );
    vec3 col2 = c * 0.9 + vec3( 1.0, 0.97, 0.9 ) * lum * 0.8;
    finish( col2 * 1.1 );
}
