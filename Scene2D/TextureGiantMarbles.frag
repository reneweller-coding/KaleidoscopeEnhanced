#version 330 core
/*****************************************************************************\
 *                              TextureGiantMarbles.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE GIANT MARBLES: giant glass marbles rest on a dark floor, each with a twisted core cut from the photo,
 *  and roll as the view moves on past them; light shining through them gathers on the floor behind as caustics that
 *  brighten with the bass.
 *
 *  The marbles are spheres on the floor along the way; a ray meeting one shows the core seen through the glass --
 *  the refracted direction, turned by the marble's roll, reads the photo -- with a rim of reflection and a
 *  highlight.  Behind each marble, away from the light, the floor gathers a bright caustic with rings, as strong as
 *  the bass (smoothed in a small field of the scene's own).  The cores are the photo, calmed toward one colour
 *  family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioAdvance -> the walk past the marbles, which roll as they pass (integrated)
 *    audioBass    -> the caustics on the floor (smoothed)
 *    audioSwell   -> the glass's glow
 *
 *  Knobs: sizeP (the marbles' size), causticP (how bright the caustics are), hueP.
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
uniform float audioBass;      ///< Bass band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP;    ///< Size knob, 0..1.
uniform float causticP; ///< Caustic knob: how bright the caustics are, 0..1.
uniform float hueP;     ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 1 1 60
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


/**  The state pass: the bass smoothed.
 *
 * @return
 *   x the smoothed bass, 0, 0, 1.
 **/
vec4 stateStep()
{
    float b = clamp( audioBass, 0.0, 1.0 );
    float old = stateFrame < 0.5 ? b : texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    return vec4( mix( old, b, 0.05 ), 0.0, 0.0, 1.0 );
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
    if ( statePass == 1 )
    {
        fragColor = stateStep();
        return;
    }
    vec2        p = screenP();
    float       fh = famHue();
    const float Eye = 0.9, D = 2.4;
    float       walk = 0.25 * sceneTime + 0.9 * audioAdvance;
    float       R = 0.5 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    float       bass = texelFetch( texState, ivec2( 0, 0 ), 0 ).r;
    vec3        ro = vec3( 0.0, Eye, 0.0 ), rd = normalize( vec3( p, 1.0 ) );
    vec3        L = normalize( vec3( -0.5, 0.8, -0.3 ) );
    float       t_hit = 1e9;
    vec3        col = vec3( 0.0 );
    float       k0 = floor( walk / D );
    // the marbles
    for ( int i = 0; i < 8; ++i )
    {
        float k = k0 + float( i );
        // A marble rolls past the eye on the left or the right, at least 0.3 beside it.  Placed anywhere in -1.1 .. 1.1
        // across, one rolled through the eye now and then: its glass filled the frame and was gone in the next frame,
        // when the eye was inside it (the calm bench over Cinematic and Downtempo: 13 times the neighbourhood;
        // 03.12.2026).  The floor's caustics and shadows take the same places (they had 1.3 for 1.1).
        float sx = hash11( k * 3.1 ) - 0.5;
        vec3  c = vec3( ( sx < 0.0 ? -1.0 : 1.0 ) * ( R + 0.3 + 1.2 * abs( sx ) ), R, k * D - walk + 1.5 );
        vec3  oc = ro - c;
        float b = dot( oc, rd ), q = dot( oc, oc ) - R * R, disc = b * b - q;
        if ( disc < 0.0 )
            continue;
        float t = -b - sqrt( disc );
        if ( t < 0.05 || t > t_hit )
            continue;
        t_hit = t;
        vec3  x = ro + rd * t, n = ( x - c ) / R;
        vec3  rf = refract( rd, n, 0.67 );
        float roll = ( k * D - walk ) / R; // turned by the way it has rolled
        vec3  rr = vec3( rf.x, rf.y * cos( roll ) - rf.z * sin( roll ), rf.y * sin( roll ) + rf.z * cos( roll ) );
        float twist = atan( rr.y, rr.x ) + 2.0 * rr.z;
        vec2  cuv = vec2( 0.5 ) + 0.3 * vec2( cos( twist ), sin( twist ) ) * length( rr.xy )
                    + vec2( 0.17, 0.11 ) * mod( k, 5.0 );
        vec3  core = tone( imgLod( cuv, 1.0 ), fh );
        float band = smoothstep( 0.35, 0.0, abs( rr.z ) - 0.15 ); // the core: a twisted ribbon through the middle
        float fres = 0.04 + 0.96 * pow( 1.0 - max( dot( -rd, n ), 0.0 ), 5.0 );
        vec3  env = famLight( fh, 0.5, 0.4 ) * 0.45;
        vec3  glass = mix( core * ( 0.25 + 0.9 * band ), env, fres ) * ( 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 ) );
        glass += famLight( fh, 0.5, 0.9 ) * pow( max( dot( reflect( rd, n ), L ), 0.0 ), 60.0 ) * 1.2;
        col = glass * 1.3 * exp( -0.04 * t );
    }
    // the floor, its caustics and shadows
    if ( rd.y < 0.0 )
    {
        float tf = -Eye / rd.y;
        if ( tf < t_hit )
        {
            vec3  x = ro + rd * tf;
            vec3  fl = tone( imgLod( vec2( x.x * 0.15 + 0.5, ( x.z + walk ) * 0.07 ), 3.0 ), fh ) * 0.3;
            float caus = 0.0, shadow = 1.0;
            for ( int i = 0; i < 8; ++i )
            {
                float k = k0 + float( i );
                float sx = hash11( k * 3.1 ) - 0.5;
                vec3  c = vec3( ( sx < 0.0 ? -1.0 : 1.0 ) * ( R + 0.3 + 1.2 * abs( sx ) ), R, k * D - walk + 1.5 );
                vec2  off = x.xz - ( c.xz - L.xz / L.y * R * 1.6 ); // where the light gathers behind it
                float dd = length( off );
                caus += exp( -dd * dd / ( 0.08 * R * R ) ) * ( 0.6 + 0.4 * cos( dd * 40.0 / R ) )
                        + 0.3 * exp( -dd / ( 0.4 * R ) );
                shadow *= 0.5 + 0.5 * smoothstep( 0.6 * R, 1.1 * R, length( x.xz - ( c.xz - L.xz / L.y * R ) ) );
            }
            col = fl * shadow
                  + famLight( fh, 0.6, 0.6 ) * caus * ( 0.2 + 0.9 * bass ) * ( 0.4 + 0.8 * clamp( causticP, 0.0, 1.0 ) )
                        * 0.6;
            col *= exp( -0.05 * tf );
        }
    }
    else if ( t_hit > 1e8 )
    {
        col = famCol( fh, 0.4 ) * 0.03 + famLight( fh, 0.6, 0.5 ) * 0.12 * exp( -abs( p.y ) * 6.0 );
    }
    finish( col );
}
