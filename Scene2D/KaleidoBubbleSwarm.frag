#version 330 core
/*****************************************************************************\
 *                              KaleidoBubbleSwarm.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  KALEIDO BUBBLE SWARM: hundreds of soap bubbles drifting past in depth, each a little kaleidoscope of its own:
 *  the photo seen through a bubble is folded into a rosette and bent by the bubble's lens (stronger toward its
 *  rim), and the bubble's skin shimmers in thin-film shades of one colour family.
 *
 *  Bubbles lie on three depth layers that slide past at different speeds; nearer bubbles are larger and softer.
 *  The photo's own colours, calmed toward the family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the bubbles' size
 *    audioOnset   -> a share of the bubbles fades in (new bubbles arrive)
 *    audioAdvance -> the drift (integrated)
 *
 *  Knobs: countP (how many bubbles), foldP (the rosettes' symmetry), hueP.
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
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.

uniform float countP; ///< Count knob: how many bubbles, 0..1.
uniform float foldP;  ///< Fold knob, 0..1.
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

/**  A family colour lifted toward warm white light: the highlights and cores of glowing things.
 *
 * @param h  The family's hue. (in)
 * @param t  Where in the family, 0..1. (in)
 * @param w  How far toward warm white, 0..1. (in)
 *
 * @return
 *   The colour.
 **/
vec3 famLight( float h, float t, float w )
{
    return mix( famCol( h, t ), vec3( 1.0, 0.93, 0.82 ), clamp( w, 0.0, 1.0 ) );
}

/**  The photo's colour calmed toward the colour family.
 *
 * @param photo  The photo's colour. (in)
 * @param fh     The family's hue. (in)
 *
 * @return
 *   The colour.
 **/
vec3 tone( vec3 photo, float fh )
{
    float l = luma( photo );
    return mix( photo * 1.1, famCol( fh, 0.15 + 0.7 * l ) * ( 0.25 + 1.2 * l ), 0.45 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2  p = screenP();
    float fh = famHue();
    float present = 0.35 + 0.5 * clamp( countP, 0.0, 1.0 );
    float sides = floor( 5.0 + 4.0 * clamp( foldP, 0.0, 1.0 ) );
    float grow = 0.8 + 0.4 * clamp( audioSwell, 0.0, 1.0 );
    float onset = clamp( audioOnset, 0.0, 1.0 );
    float drift = 0.04 * sceneTime + 0.18 * audioAdvance;
    // the background: the photo, dim and soft
    vec3 col = tone( imgLod( p * 0.5 + 0.5, 3.5 ), fh ) * 0.25;
    for ( int L = 2; L >= 0; --L )
    {
        float fl = float( L );
        float S = 0.32 / ( 1.0 + 0.6 * fl ); // the layer's cell size: far layers smaller
        vec2  q = p / S + vec2( drift * ( 1.5 - 0.4 * fl ) / S * 0.3, 0.3 * sin( 0.3 * drift + fl ) );
        vec2  cid = floor( q );
        vec2  f = fract( q ) - 0.5;
        float hc = fract( sin( dot( cid, vec2( 12.9898, 78.233 ) ) + 17.0 * fl ) * 43758.5453 );
        float fresh = step( present + 0.15, hc ) * onset; // the onsets' new arrivals
        float on = step( hc, present ) + fresh;
        if ( on <= 0.0 )
            continue;
        vec2  c = ( vec2( fract( hc * 7.3 ), fract( hc * 3.1 ) ) - 0.5 ) * 0.4;
        float R = ( 0.22 + 0.12 * fract( hc * 5.7 ) ) * grow;
        vec2  d = ( f - c ) / R;
        float r = length( d );
        if ( r >= 1.0 )
            continue;
        // the lens: stronger toward the rim; then the rosette
        vec2  bent = d * ( 1.0 + 0.6 * r * r );
        float sec = 6.2831853 / sides;
        float a = abs( mod( atan( bent.y, bent.x ) + 6.2831853 * hc, sec ) - 0.5 * sec );
        vec2  k = length( bent ) * vec2( cos( a ), sin( a ) );
        vec3  inside = tone( imgLod( k * 0.3 + vec2( 0.2 + 0.6 * hc, 0.3 + 0.4 * fract( hc * 9.1 ) ), 0.6 + 0.4 * fl ),
                             fh );
        // the skin: thin-film shades round the rim, a highlight
        float film = pow( r, 6.0 );
        vec3  skin = famLight( fh, fract( hc + 2.0 * r ), 0.4 ) * film * 0.7;
        float hl = exp( -pow( length( d - vec2( -0.35, 0.4 ) ) / 0.15, 2.0 ) ) * 0.5;
        float alpha = smoothstep( 1.0, 0.94, r ) * ( 0.75 - 0.15 * fl ) * min( on, 1.0 );
        col = mix( col, inside * ( 0.9 - 0.15 * fl ) + skin + famLight( fh, 0.6, 0.8 ) * hl, alpha );
    }
    finish( col );
}
