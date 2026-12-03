#version 330 core
/*****************************************************************************\
 *                              WaveFrontFolding.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  WAVEFRONT FOLDING: wavefronts leaving a wavy source curve -- each front is the curve moved out along its normals
 *  by the travel time, and as they travel the concave parts focus, fold over themselves and strike cusps and
 *  swallowtails; their envelope is a bright caustic.
 *
 *  The fronts stream outward one after another, mirrored about the source, so the frame is filled with nested,
 *  folding lines over the photo.
 *
 *  Audio Reactivity (structure, not only light):
 *    audioBeatPhase  -> the fronts stream outward, one per beat (continuous)
 *    audioSwell      -> the source's waviness: how hard the fronts fold
 *    audioKick       -> the caustics flash (light)
 *
 *  Knobs: frontsP (how many fronts on screen), waveP (the source's wavelength), photoP (photo share), hueP.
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
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBeatPhase; ///< Position within the current beat, 0..1.

uniform float frontsP; ///< Fronts knob: how many fronts on screen, 0..1.
uniform float waveP;   ///< Wave knob.
uniform float photoP;  ///< Photo knob: how much of the photo shows, 0..1.
uniform float hueP;    ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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
    vec2  q = vec2( p.x, abs( p.y ) ); // mirrored about the source line
    int   nf = 4 + int( 6.0 * clamp( frontsP, 0.0, 1.0 ) );
    float amp = 0.04 + 0.08 * clamp( audioSwell, 0.0, 1.0 );
    float kx = 6.2831853 * ( 2.0 + 3.0 * clamp( waveP, 0.0, 1.0 ) );
    float drift = 0.02 * sceneTime;
    float line_sum = 0.0, caus = 0.0;
    float spacing = 0.5 / float( nf );
    for ( int f = 0; f < 10; ++f )
    {
        if ( f >= nf )
            break;
        float T = ( float( f ) + fract( audioBeatPhase ) ) * spacing; // this front's travel time
        // The fronts fade in at the source and out at the last one's place: once a beat the farthest front left and
        // a new one started at the source in one frame (02.12.2026).
        float life = smoothstep( 0.0, spacing, T )
                     * ( 1.0 - smoothstep( float( nf - 1 ) * spacing, float( nf ) * spacing, T ) );
        // the front: points s on the source y0(s) = amp cos(kx s), moved by T along the normal; find the samples
        // closest to q among 48 along the visible stretch
        float best = 1e9;
        float dens = 0.0;
        for ( int i = 0; i < 48; ++i )
        {
            float s = q.x + ( float( i ) / 47.0 - 0.5 ) * 0.6;
            float y0 = amp * cos( kx * ( s - drift ) );
            float dy = -amp * kx * sin( kx * ( s - drift ) );
            vec2  nrm = normalize( vec2( -dy, 1.0 ) );
            vec2  pt = vec2( s, y0 ) + nrm * T;
            float d = length( q - pt );
            best = min( best, d );
            dens += exp( -d * d * 20000.0 );
        }
        line_sum += exp( -best * best * 30000.0 ) * life;
        caus += max( dens - 1.0, 0.0 ) * life; // several branches of a front meet: a caustic
    }
    vec2 uv = p * 0.7 + 0.5;
    vec3 photo = imgLod( uv, 0.5 );
    vec3 tone = imgPalette( 0.3 + 0.1 * q.y * 4.0 + 0.03 * audioPhase );
    vec3 col = photo * ( 0.25 + 0.55 * clamp( photoP, 0.0, 1.0 ) + 0.25 * min( line_sum, 1.0 ) );
    col += mix( tone, vec3( 1.0 ), 0.4 ) * min( line_sum, 1.0 ) * 0.5;
    col += mix( tone, vec3( 1.0 ), 0.7 ) * min( caus * 0.4, 1.0 ) * ( 0.5 + 0.8 * clamp( audioKick, 0.0, 1.0 ) );
    finish( col );
}
