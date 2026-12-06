#version 330 core
/*****************************************************************************\
 *                              TextureInkClouds3D.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  TEXTURE INK CLOUDS 3D: clouds of ink in the photo's colours bloom in the dark space before the eye: every onset
 *  releases a new cloud somewhere ahead, which swells, curls and slowly thins away, while the whole space drifts
 *  with the music's drive.
 *
 *  A small field of the scene's own keeps the last ten clouds -- each its birth, its place and its colour's seed --
 *  written into the next slot on an onset (a rise past a threshold, at most one every 0.4 seconds); the view
 *  marches through the space in steps, gathering each cloud's glowing ink: a ball that grows like the square root
 *  of its age, its edge torn by noise, thinning as it ages.  The inks are the photo's colours, calmed toward one
 *  colour family.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioOnset   -> every onset releases a new cloud (at most one every 0.4 s)
 *    audioAdvance -> the space drifts (integrated)
 *    audioSwell   -> the inks' glow
 *    audioBeatPhase -> a quiet passage releases a cloud on a beat when no onset did for two seconds
 *
 *  Knobs: sizeP (how big the clouds grow), curlP (how torn their edges are), hueP.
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
uniform float audioOnset;     ///< Onset envelope (any instrument), 0..1.
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).

uniform float sizeP; ///< Size knob, 0..1.
uniform float curlP; ///< Curl knob: how torn their edges are, 0..1.
uniform float hueP;  ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.
// @state 11 1 60 32
uniform sampler2D texState;     ///< The scene's own field from the last step (EffectShader::stepState).
uniform int       statePass;    ///< 1 while the scene computes its next state, 0 while it draws the frame.
uniform float     stateFrame;   ///< Steps of the scene's own field since the activation (0: seed it).
uniform vec2      stateRes;     ///< Size of the scene's own field in texels.
uniform float     stateFrac; ///< Share of the next step of the scene's own field already due, 0..1 (motion between two
                             ///< steps).
uniform sampler2D texStatePrev; ///< The field one step before texState: mix( prev, newest, stateFrac ) shows it without
                                ///< steps.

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


/**  This texel's cell in the state pass.
 *
 * @return
 *   The cell's integer coordinate.
 **/
ivec2 stCell()
{
    return ivec2( gl_FragCoord.xy );
}
/// A cloud's life in seconds: it fades out over the last 4, and its slot takes a new cloud only after it.  Until
/// 02.12.2026 a new cloud took the oldest slot whatever was still in it, and a cloud 4 s old (half its ink still
/// there) vanished in one frame -- the jump screening of that night counted 14 such frames in 22 s.
const float InkLife = 10.0;

/**  The state pass: ten cloud slots and an eleventh that remembers the last onset, the clouds so far, the last
 * release's time and the last beat phase.
 *
 * @return
 *   A cloud: its birth (s), its place x, y and its seed; or the bookkeeping: last onset, clouds so far, last
 *   release, last beat phase.
 **/
vec4 stateStep()
{
    int   j = stCell().x;
    float now = stateFrame / 60.0;
    float on = clamp( audioOnset, 0.0, 1.0 ), bt = clamp( audioBeatPhase, 0.0, 1.0 );
    if ( stateFrame < 0.5 )
        return j == 10 ? vec4( on, 0.0, -1.0, bt ) : vec4( -100.0, 0.0, 0.0, 0.0 );
    vec4  book = texelFetch( texState, ivec2( 10, 0 ), 0 );
    float slot_birth = texelFetch( texState, ivec2( int( mod( book.y, 10.0 ) ), 0 ), 0 ).x; // the slot a release takes
    bool  rel = now - slot_birth > InkLife
                && ( ( on > 0.45 && book.x <= 0.45 && now - book.z > 0.4 )
                     || ( bt < book.w - 0.5 && now - book.z > 2.0 ) );
    if ( j == 10 )
        return vec4( on, rel ? mod( book.y + 1.0, 1000.0 ) : book.y, rel ? now : book.z, bt );
    if ( rel && j == int( mod( book.y, 10.0 ) ) )
    {
        float k = book.y;
        return vec4( now, 1.6 * ( fract( k * 0.7548777 + 0.1 ) - 0.5 ), 0.9 * ( fract( k * 0.5698403 + 0.3 ) - 0.5 ),
                     fract( k * 0.618034 ) );
    }
    return texelFetch( texState, ivec2( j, 0 ), 0 );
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
    vec2  p = screenP();
    float fh = famHue();
    float now = ( stateFrame - 1.0 + stateFrac ) / 60.0; // the newest step's time carried on
    float drift = 0.05 * sceneTime + 0.2 * audioAdvance;
    float grow = 0.35 + 0.25 * clamp( sizeP, 0.0, 1.0 );
    float curl = 0.4 + 0.5 * clamp( curlP, 0.0, 1.0 );
    float glow = 0.6 + 0.6 * clamp( audioSwell, 0.0, 1.0 );
    vec4  cl[10];
    for ( int j = 0; j < 10; ++j )
        cl[j] = texelFetch( texState, ivec2( j, 0 ), 0 );
    vec3  rd = normalize( vec3( p, 1.0 ) );
    vec3  col = vec3( 0.0 );
    float trans = 1.0;
    float t = 1.2 + 0.12 * hash21( gl_FragCoord.xy );
    for ( int s = 0; s < 22; ++s )
    {
        vec3  x = rd * t;
        float dens = 0.0;
        vec3  ink = vec3( 0.0 );
        for ( int j = 0; j < 10; ++j )
        {
            float age = now - cl[j].x;
            if ( age < 0.0 || age > InkLife )
                continue;
            vec3  c = vec3( cl[j].yz * 2.2, 3.2 + 1.2 * fract( cl[j].w * 7.0 ) );
            float R = grow * sqrt( age + 0.05 );
            vec3  d = x - c;
            float b = 1.0 - length( d ) / R;
            if ( b <= -0.3 )
                continue;
            float n = fbm( d.xy * 2.5 / R + vec2( d.z * 1.7, drift + cl[j].w * 9.0 ) );
            float dj = smoothstep( 0.0, 0.5, b + curl * ( n - 0.5 ) ) * exp( -age * 0.18 ) * smoothstep( 0.0, 0.4, age )
                       * ( 1.0 - smoothstep( InkLife - 4.0, InkLife, age ) );
            dens += dj;
            ink += tone( imgLod( vec2( 0.2 + 0.6 * cl[j].w, 0.5 + 0.3 * sin( cl[j].w * 20.0 ) ), 2.0 ), fh ) * dj;
        }
        if ( dens > 0.001 )
        {
            vec3  c = ink / dens;
            float a = 1.0 - exp( -dens * 0.45 );
            col += trans * a * c * glow * 1.4;
            trans *= 1.0 - a;
            if ( trans < 0.02 )
                break;
        }
        t += 0.25;
    }
    col += famCol( fh, 0.4 ) * 0.03 * trans;
    finish( col );
}
