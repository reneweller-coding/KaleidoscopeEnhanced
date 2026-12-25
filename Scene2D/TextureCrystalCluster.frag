#version 330 core
/*****************************************************************************\
 *                              TextureCrystalCluster.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE CRYSTAL CLUSTER: a cluster of crystals seen close up, filling the picture: long six-sided prisms with
 *  pointed tips rising from below, the photo glowing inside them and shifted by every facet, their edges bright; a
 *  light wanders round with the music's phase, the crystals' inner glow grows as it swells, and kicks make single
 *  facets brighten.
 *
 *  Each crystal is a prism along its own direction, drawn from the back ones to the front: a place inside it lies
 *  on one of its three visible faces or on a face of its tip; every face has its normal, lit by the wandering
 *  light, and shows the photo displaced by that normal.  The flashing facets are drawn from the crystal's and
 *  face's number.  The crystals take the photo's colours, calmed toward one colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioPhase  -> the light wanders round the cluster (integrated)
 *    audioSwell  -> the crystals' inner glow grows
 *    audioKick   -> single facets brighten (40 %)
 *
 *  Knobs: countP (how many crystals), refractP (how far the faces shift the photo), hueP.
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

uniform float countP;   ///< Count knob: how many crystals, 0..1.
uniform float refractP; ///< Refract knob: how far the faces shift the photo, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    float n = floor( 7.0 + 6.0 * clamp( countP, 0.0, 1.0 ) );
    float refr = 0.05 + 0.1 * clamp( refractP, 0.0, 1.0 );
    float la = 0.04 * sceneTime + 0.4 * audioPhase;
    vec3  L = normalize( vec3( cos( la ), sin( la ), 0.8 ) );
    float sw = clamp( audioSwell, 0.0, 1.0 ), kick = clamp( audioKick, 0.0, 1.0 );
    float px = 1.0 / resolution.y;
    vec3  col = tone( imgLod( vec2( 0.5 ) + p * 0.2, 5.0 ), fh ) * 0.08; // the dark matrix behind
    for ( int k = 0; k < 13; ++k )
    {
        float i = float( k );
        if ( i >= n )
            break;
        vec2  h = hash22( vec2( i, 4.2 ) );
        vec2  base = vec2( ( h.x - 0.5 ) * 2.6, -0.7 - 0.25 * h.y );
        float ang = 1.5707963 + ( h.x - 0.5 ) * 1.3 + 0.5 * ( h.y - 0.5 );
        vec2  ax = vec2( cos( ang ), sin( ang ) );
        float len = 0.9 + 0.7 * hash11( i * 7.1 ), W = 0.11 + 0.08 * hash11( i * 3.7 );
        vec2  q = p - base;
        float u = dot( q, ax ), v = dot( q, vec2( -ax.y, ax.x ) );
        float tip = 0.25 + 0.15 * hash11( i * 5.3 );
        float wv = W * clamp( ( len + tip - u ) / tip, 0.0, 1.0 ); // the width, narrowing at the tip
        if ( u < 0.0 || u > len + tip || abs( v ) > wv )
            continue;
        // which face: three along the prism, three more on the tip
        float face = v < -wv / 3.0 ? 0.0 : ( v > wv / 3.0 ? 2.0 : 1.0 );
        bool  on_tip = u > len;
        float fa = ( face - 1.0 ) * 0.9;
        vec3  nrm = normalize( vec3( -ax.y * sin( fa ), ax.x * sin( fa ), cos( fa ) )
                               + ( on_tip ? vec3( ax * 0.7, 0.0 ) : vec3( 0.0 ) ) );
        float diff = max( dot( nrm, L ), 0.0 );
        float spec = pow( max( dot( reflect( -L, nrm ), vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 24.0 );
        vec3  inner = tone(
            imgLod( 1.0 - abs( fract( 0.5 * ( vec2( 0.5 ) + p * 0.45 + nrm.xy * refr * 3.0 + h * 0.3 ) ) * 2.0 - 1.0 ),
                    1.0 ),
            fh );
        float glow_in = 0.45 + 0.7 * sw * ( 1.0 - abs( v ) / max( wv, 1e-3 ) );
        float fid = i * 6.0 + face + ( on_tip ? 3.0 : 0.0 );
        float flash = kick * step( 0.8, hash11( fid * 1.31 ) ); // the same few facets brighten on every kick
        // (by 40 % of their own light since 04.12.2026: a light of 0.6 added from nothing on the kick lit a facet up in
        // a frame -- 2 jumps of 9.1 on the catalogue bench with the event piece; rule V7d)
        vec3 c = ( inner * ( 0.35 + 0.65 * diff ) * glow_in + famLight( fh, 0.6, 0.8 ) * spec * 0.8 )
                 * ( 1.0 + 0.4 * flash );
        // the edges between the faces and round the outline
        float e = min( abs( abs( v ) - wv / 3.0 ), wv - abs( v ) );
        e = min( e, abs( u - len ) + max( abs( v ) - wv, 0.0 ) );
        c += famLight( fh, 0.6, 0.7 ) * exp( -pow( e / ( 1.5 * px + 0.002 ), 2.0 ) ) * 0.5;
        col = c; // the nearer crystal covers the ones behind
    }
    finish( col );
}
