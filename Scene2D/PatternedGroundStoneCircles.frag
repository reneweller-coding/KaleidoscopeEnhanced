#version 330 core
/*****************************************************************************\
 *                              PatternedGroundStoneCircles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  PATTERNED GROUND STONE CIRCLES: patterned ground: stones that sort themselves into circles and polygons by
 *  freezing and thawing; the photo sets the stones' colours, and the circles reorder themselves every cycle.
 *
 *  Every cell of a polygon net has a ring of stones round a fine-grained middle; the ring's radius and the number
 *  of stones breathe with the cycle, which follows the phrase.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the freeze-thaw cycle (periodic): the rings contract and widen
 *    audioSpread    -> the size of the circles (smoothed)
 *
 *  Knobs: sizeP (the size of the cells), hueP.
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
uniform float audioSpread;    ///< Spectral spread, 0..1 (0 a single tone .. 1 the whole range).
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float sizeP; ///< Size knob, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float S = ( 0.2 + 0.14 * clamp( sizeP, 0.0, 1.0 ) ) * ( 1.0 + 0.2 * clamp( audioSpread, 0.0, 1.0 ) );
    vec2  g = p / S;
    vec2  gi = floor( g );
    float d1 = 1e3;
    vec2  best = vec2( 0.0 );
    for ( int dy = -1; dy <= 1; ++dy )
        for ( int dx = -1; dx <= 1; ++dx )
        {
            vec2  cj = gi + vec2( float( dx ), float( dy ) );
            vec2  h = hash22( cj );
            vec2  pt = cj + 0.5 + 0.3 * ( h - 0.5 ) * 2.0;
            float d = length( g - pt );
            if ( d < d1 )
            {
                d1 = d;
                best = pt;
            }
        }
    float cyc = 0.5 - 0.5 * cos( 6.2831853 * audioPhrasePos );
    float R = 0.28 + 0.08 * cyc;
    vec2  loc = g - best;
    float r = length( loc );
    float a = atan( loc.y, loc.x );
    float nst = 14.0 + 4.0 * cyc;
    float ring = 1.0 - smoothstep( 0.0, 0.06, abs( r - R ) );
    vec3  c = imgLod( ( best * S ) * 0.85 + 0.5, 1.5 );
    vec3  fine = mix( vec3( 0.35, 0.3, 0.25 ), c, 0.5 ) * ( 0.8 + 0.3 * valueNoise2( p * 120.0 ) );
    vec3  bg = mix( vec3( 0.3, 0.27, 0.22 ), c, 0.35 ) * ( 0.7 + 0.3 * valueNoise2( p * 60.0 ) );
    vec3  col = bg;
    col = mix( col, fine, 1.0 - smoothstep( R * 0.9, R * 0.98, r ) );
    // the stones: a whole number of them in a ring, and one ring fades into the next with one stone more
    float nk = floor( nst ), nf = smoothstep( 0.2, 0.8, nst - nk );
    vec3  ground = col;
    for ( int j = 0; j < 2; ++j )
    {
        float n = nk + float( j ), w = ( floor( a / 6.2831853 * n ) + 0.5 ) / n * 6.2831853;
        vec2  sp = R * vec2( cos( w ), sin( w ) );
        float ds = length( loc - sp ) / ( R * 3.1415927 / n );
        vec3  stc = imgLod( ( best * S + sp * S ) * 0.85 + 0.5, 1.0 );
        stc = mix( vec3( luma( stc ) ), stc, 1.3 ) * ( 0.8 + 0.4 * ( 1.0 - ds * 0.6 ) ) * 1.3;
        col += ( j == 0 ? 1.0 - nf : nf ) * ( 1.0 - smoothstep( 0.7, 0.9, ds ) ) * ring * ( stc - ground );
    }
    finish( col * 1.1 );
}
