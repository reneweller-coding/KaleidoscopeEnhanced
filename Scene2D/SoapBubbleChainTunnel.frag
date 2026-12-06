#version 330 core
/*****************************************************************************\
 *                              SoapBubbleChainTunnel.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SOAP BUBBLE CHAIN TUNNEL: a chain of soap bubbles strung along the flight, and the view flies through their
 *  shimmering skins one after another -- the next bubble's front ahead, the one around the eye opening as its skin
 *  passes; the bubbles swell and settle with the music.
 *
 *  Every bubble is a sphere on the axis; the ray meets each skin in front and behind, and every meeting adds a thin
 *  film's light: its thickness swirls slowly and drains toward the bottom, its interference picks between shades of
 *  the photo's colour family, and the skin shines strongest where it is seen at a grazing angle.  The skins let
 *  most light through, so the chain shows far into the distance.  The photo gives the skins' brightness.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioSwell   -> the bubbles swell and settle
 *    audioAdvance -> the flight through the chain (integrated)
 *    audioPhase   -> the films swirl (integrated)
 *
 *  Knobs: sizeP (the bubbles' size), filmP (how thick the films are), hueP.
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

uniform float sizeP; ///< Size knob, 0..1.
uniform float filmP; ///< Film knob: how thick the films are, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
/**  Fractal noise: octaves of value noise.
 *
 * @param p  The point. (in)
 *
 * @return
 *   The fractal noise value, about 0..1.
 **/
float fbm( vec2 p )
{
    float v = 0.0, a = 0.5;
    for ( int i = 0; i < 5; ++i )
    {
        v += a * valueNoise2( p );
        p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 2.3;
        a *= 0.5;
    }
    return v;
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

/**  A soap film's light where the ray meets a skin.
 *
 * @param n    The skin's normal there. (in)
 * @param rd   The ray's direction. (in)
 * @param k    The bubble's number. (in)
 * @param th0  The film's mean thickness (in wavelengths). (in)
 * @param fh   The family's hue. (in)
 *
 * @return
 *   The film's light.
 **/
vec3 film( vec3 n, vec3 rd, float k, float th0, float fh )
{
    float swirl = 0.05 * sceneTime + 0.3 * audioPhase;
    vec2  q = vec2( 2.0 * n.x + n.y, 2.0 * n.z - n.y ); // no seam round the sphere
    float thick = th0 * ( 0.5 + 1.2 * fbm( q * 1.3 + vec2( swirl, 0.3 * swirl ) + hash11( k ) * 9.0 ) )
                  * ( 1.15 - 0.35 * n.y );
    float c = abs( dot( n, rd ) );
    float ph = 6.2831853 * 2.0 * thick * sqrt( max( 1.0 - ( 1.0 - c * c ) / 1.77, 0.0 ) );
    vec3  tone = mix( famLight( fh, 0.2, 0.5 ), famLight( fh, 0.8, 0.5 ), 0.5 + 0.5 * cos( ph ) );
    tone = mix( tone, famLight( fh, 0.5, 0.8 ), 0.5 + 0.5 * cos( 2.0 * ph + 1.0 ) * 0.5 );
    float fres = 0.2 + 0.9 * pow( 1.0 - c, 2.0 );
    float bands = pow( 0.5 + 0.5 * cos( ph ), 2.0 ); // the film's light and dark bands
    vec3  photo = imgLod( vec2( 0.5 + 0.35 * n.x, 0.5 + 0.35 * n.y ), 3.0 );
    float glint = pow( max( dot( n, normalize( vec3( -0.5, 0.6, -0.6 ) ) ), 0.0 ), 60.0 ) * 2.0; // a window's
                                                                                                 // reflection
    return tone * fres * ( 0.1 + 1.1 * bands ) * ( 0.6 + 1.0 * luma( photo ) ) + famLight( fh, 0.5, 0.9 ) * glint;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2        p = screenP();
    float       fh = famHue();
    const float D = 1.6, F = 1.1;
    float       fly = 0.3 * sceneTime + 1.0 * audioAdvance;
    float       grow = ( 0.85 + 0.25 * clamp( sizeP, 0.0, 1.0 ) ) * ( 0.95 + 0.1 * clamp( audioSwell, 0.0, 1.0 ) );
    float       th0 = 0.9 + 0.8 * clamp( filmP, 0.0, 1.0 );
    vec3        rd = normalize( vec3( p, F ) );
    vec3        col = vec3( 0.0 );
    float       trans = 1.0;
    float       k0 = floor( fly / D ) - 1.0;
    for ( int i = 0; i < 9; ++i )
    {
        float k = k0 + float( i );
        float R = D * 0.62 * ( 0.88 + 0.24 * hash11( k * 3.7 ) ) * grow;
        vec3  c = vec3( 0.12 * sin( 1.7 * k ), 0.1 * cos( 2.3 * k ), k * D - fly ); // the chain sways a little
        float b = dot( rd, c ), q = dot( c, c ) - R * R;
        float disc = b * b - q;
        if ( disc <= 0.0 )
            continue;
        float sq = sqrt( disc );
        float t_far = b + sq, t_near = b - sq;
        float fade = exp( -0.06 * max( t_near, 0.0 ) );
        // The farthest bubble comes in with its distance: when the chain moved on by a bubble the new one stood
        // there in one frame, at half its light, and the glow behind it -- the frame's middle -- fell by a
        // quarter behind its two skins (two jumps on the catalogue bench with the event piece, 04.12.2026).
        float w_in = 1.0 - smoothstep( 9.0, 10.5, c.z );
        if ( t_near > 0.0 )
        { // the front skin ahead
            col += trans * film( normalize( rd * t_near - c ), rd, k, th0, fh ) * fade * w_in;
            trans *= 1.0 - 0.15 * w_in;
        }
        if ( t_far > 0.0 )
        { // the back skin
            col += trans * film( normalize( rd * t_far - c ), rd, k + 0.5, th0, fh ) * exp( -0.06 * t_far ) * w_in;
            trans *= 1.0 - 0.15 * w_in;
        }
    }
    col += famCol( fh, 0.45 ) * ( 0.05 + 0.2 * exp( -length( p ) * 3.0 ) ) * trans;
    finish( col );
}
