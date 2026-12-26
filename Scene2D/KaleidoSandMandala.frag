#version 330 core
/*****************************************************************************\
 *                              KaleidoSandMandala.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO SAND MANDALA: a sand mandala in the photo's colours that fills the frame to its corners: rings of
 *  symmetric patterns laid grain by grain, new rings growing at the outside while the old ones at the middle blow
 *  away in drifts of loose sand.
 *
 *  The mandala lives in log-radius, so growing outward and blowing away inward are one steady shift, and the cycle
 *  has no end: a ring is born at the rim, travels inward as new ones arrive outside it, and dissolves at the
 *  middle.  Each ring is a symmetric band (its own petal count) read from the photo; the sand is round grains on a
 *  lattice in the same coordinates, so the grains stay round.  One colour family from the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhrasePos -> the laying: within each phrase the newest ring fills in, grain by grain (a smooth wave)
 *    audioChromaHue -> the key sets the rings' symmetry (the light of two counts cross-faded)
 *    audioAdvance   -> the rings travel inward (integrated)
 *
 *  Knobs: ringP (the rings' width), grainP (the grains' size), hueP.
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
uniform float audioPhrasePos; ///< Position within the current 8-bar phrase, 0..1.

uniform float ringP;  ///< Ring knob, 0..1.
uniform float grainP; ///< Grain knob: the grains' size, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  HSV (all 0..1) to RGB.
 *
 * @param c  Hue, saturation and value, all 0..1. (in)
 *
 * @return
 *   The RGB colour.
 **/
vec3 hsv2rgb( vec3 c )
{
    vec3 k = clamp( abs( mod( c.x * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 );
    return c.z * mix( vec3( 1.0 ), k, c.y );
}
/**  Hue of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The hue, 0..1.
 **/
float hueOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) ), d = mx - mn + 1e-5;
    float h = ( mx == c.r ) ? ( c.g - c.b ) / d : ( mx == c.g ) ? 2.0 + ( c.b - c.r ) / d
                                                                : 4.0 + ( c.r - c.g ) / d;
    return fract( h / 6.0 );
}
/**  Saturation of a colour, 0..1.
 *
 * @param c  The colour. (in)
 *
 * @return
 *   The saturation, 0..1.
 **/
float satOf( vec3 c )
{
    float mx = max( c.r, max( c.g, c.b ) );
    return ( mx - min( c.r, min( c.g, c.b ) ) ) / max( mx, 1e-3 );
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


// ---- the scene's colour family ----
float gFamSat = 1.0; ///< How far to trust famHue() (1, less where the two photos' hues are opposite): famCol()'s
                     ///< saturation follows it (04.12.2026).

/**  The hue one photo gives the family: that of its broad colour, or the hue knob where that colour is grey.
 *
 * @param b  The photo's broad colour. (in)
 *
 * @return
 *   The hue as an angle (radians).
 **/
float famAngle( vec3 b )
{
    float k = smoothstep( 0.06, 0.22, satOf( b ) );
    vec2  v = mix( vec2( cos( hueP ), sin( hueP ) ),
                   vec2( cos( 6.2831853 * hueOf( b ) ), sin( 6.2831853 * hueOf( b ) ) ), k );
    return atan( v.y, v.x );
}

/**  The hue the scene is built on: the photo's broad colour at a slowly wandering place; where the photo is grey, the
 * hue knob.
 *
 * @return
 *   The hue in turns, 0..1.
 *
 * While the photos cross-fade it goes from the one photo's hue to the other's the short way round the colour circle, at
 * the fade's own pace.
 *
 * Until 03.12.2026 it was the hue of the two photos' mixed colour.  Where that mix passes the grey between two
 * colours -- green and red, say -- its hue runs through a third of the circle within a tenth of the fade:
 * ChihulyPersianCeiling went from green to red in five frames on the bench with the event piece (fades of a second).
 * Until 04.12.2026 it turned the short way round, which changes sides where the two hues are opposite: the hue
 * flipped by half the circle in one frame there.  The two hues are blended as directions now, and gFamSat -- the
 * blended direction's length -- greys the family's colours (famCol()) where the two are opposite.
 **/
float famHue()
{
    vec2  at = mirrorUV( vec2( 0.5 )
                         + 0.28 * vec2( cos( 0.009 * sceneTime + 0.013 * audioAdvance ), sin( 0.007 * sceneTime ) ) );
    float a0 = famAngle( textureLod( tex0, at, 7.0 ).rgb ), a1 = famAngle( textureLod( tex1, at, 7.0 ).rgb );
    vec2  v = mix( vec2( cos( a0 ), sin( a0 ) ), vec2( cos( a1 ), sin( a1 ) ), 1.0 - interpolation );
    gFamSat = smoothstep( 0.0, 0.5, length( v ) );
    return fract( atan( v.y, v.x ) / 6.2831853 + 1.0 );
}

/**  A colour of the family: t walks the neighbouring hues (a tenth of the circle around the base), at a fixed
 * saturation and full value.
 *
 * @param h  The family's hue (famHue()). (in)
 * @param t  Where in the family, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famCol( float h, float t )
{
    return hsv2rgb( vec3( fract( h + 0.1 * ( t - 0.5 ) ), 0.7 * gFamSat, 1.0 ) );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float W = 0.3 + 0.25 * clamp( ringP, 0.0, 1.0 ); // a ring's width in log radius
    float shift = 0.02 * sceneTime + 0.08 * audioAdvance;
    float sym = 6.0 + 4.0 * ( 0.5 + 0.5 * sin( audioChromaHue ) );
    float sk = floor( sym ), sm = smoothstep( 0.2, 0.8, sym - sk );
    float r = max( length( p ), 1e-4 );
    float u = log( r ) / W + shift; // rings travel inward as shift grows
    float ring = floor( u );
    float fu = u - ring;
    float th = atan( p.y, p.x );
    // the ring's pattern: petals of its own count, read from the photo across the ring and round the petal
    float hr = fract( sin( ring * 12.9898 ) * 43758.5453 );
    vec3  pat = vec3( 0.0 );
    for ( int j = 0; j < 2; ++j )
    {
        float n = ( j == 0 ? sk : sk + 1.0 ) + 2.0 * floor( hr * 3.0 );
        float sec = 6.2831853 / n;
        float a = abs( mod( th + hr * 6.2831853, sec ) - 0.5 * sec ) / ( 0.5 * sec );
        vec3  photo = imgLod( vec2( 0.15 + 0.7 * a, 0.15 + 0.7 * abs( fu * 2.0 - 1.0 ) ) * 0.8 + vec2( 0.1 * hr, 0.05 ),
                              1.2 );
        float l = luma( photo );
        vec3  c = mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.3 + 1.2 * l ), 0.5 );
        pat += c * ( j == 0 ? 1.0 - sm : sm );
    }
    // the sand: round grains on a lattice in (log r, angle) -- conformal, so they stay round
    float grain_n = floor( 90.0 - 40.0 * clamp( grainP, 0.0, 1.0 ) );
    vec2  g = vec2( u * W, th ) * grain_n / 6.2831853;
    vec2  gid = floor( g );
    float hg = fract( sin( dot( vec2( gid.x, mod( gid.y, grain_n ) ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    vec2  gat = gid + 0.5 + 0.3 * ( vec2( fract( hg * 7.3 ), fract( hg * 3.1 ) ) - 0.5 );
    float grain = smoothstep( 0.5, 0.2, length( g - gat ) );
    // laying and blowing: a ring is full in the middle of its life; at the rim (newest) it fills grain by grain as
    // the phrase goes on, near the middle (oldest) it thins out grain by grain
    float age = -log( r ) / W; // 0 at the rim, growing inward
    float lay = smoothstep( -0.2, 0.6, age + 0.8 * ( 0.5 - 0.5 * cos( 6.2831853 * audioPhrasePos ) ) - hg * 0.6 );
    float blow = smoothstep( 7.5, 5.5, age + hg * 0.8 ); // only the innermost rings blow away
    float sand = lay * blow;
    vec3  col = pat * ( 0.6 + 0.4 * grain ) * sand;
    // loose drifts where the sand blows: a soft glow of the family
    col += famCol( fh, 0.4 ) * 0.08 * ( 1.0 - blow ) * grain;
    col *= smoothstep( 0.0, 0.04, min( fu, 1.0 - fu ) ) * 0.25 + 0.75;
    finish( col );
}
