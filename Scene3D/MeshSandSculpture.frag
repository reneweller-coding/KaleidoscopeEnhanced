#version 330 core
/*****************************************************************************\
 *                              MeshSandSculpture.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  MESH SAND SCULPTURE: wet sand -- warm, grainy, with round glints of shell and quartz -- under a beach sky that
 *  is the photo.
 *
 *  Where the wind has eroded the surface (vErode) the sand is drier and paler; the treble makes the grains glint,
 *  the swell is the sun, the kick a gust of blown sand as round grains streaming off the sculpture (light).
 *
 *  Audio Reactivity:
 *    audioRoughness -> erosion (vertex stage, slow)
 *    audioHigh      -> grain glint (light)
 *    audioSwell     -> sunlight (slow)
 *    audioKick      -> blown sand (light)
 *    audioLevel     -> brightness
 *
 *  Per-activation variety: sizeP, erodeP, hueP.
 *
 *  @author René Weller
 */
out vec4               fragColor;       ///< The pixel's colour (output).
uniform sampler2DArray texMeshMaterial; ///< The mesh's material textures (albedo, roughness, normal ...).
uniform sampler2D      tex0;            ///< The current photo.
uniform sampler2D      tex1;            ///< The next photo (cross-faded in by interpolation).
uniform float          interpolation;   ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float time;           ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float sceneAdvance;   ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float audioAdvance;   ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                              ///< backwards).
uniform float audioHigh;      ///< High band level, 0..1.
uniform float audioSwell;     ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;   ///< Mood valence: 0 dark .. 1 bright.
uniform float hueP;           ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

in vec2  vUV;     ///< Texture coordinate 0..1 over the screen (from the vertex stage).
in vec3  vNormal; ///< Surface normal (from the vertex stage).
in vec3  vObj;    ///< Object-space position (from the vertex stage).
in vec3  vPos;    ///< Position (from the vertex stage).
in float vBg;     ///< Background flag (from the vertex stage).
in float vErode;  ///< Erode (from the vertex stage).

/**  The photo at a coordinate: the cross-fade of tex0 and tex1.
 *
 * @param uv  Coordinate in the photo, 0..1. (in)
 *
 * @return
 *   The cross-faded photo colour (RGB).
 **/
vec3 img( vec2 uv )
{
    return ( interpolation * texture( tex0, uv ) + ( 1.0 - interpolation ) * texture( tex1, uv ) ).rgb;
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
    vec2  puv = clamp( vec2( 0.5 ) + rad * vec2( cos( ang ), sin( ang ) ), 0.0, 1.0 );
    vec3 col = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float g = dot( col, vec3( 0.333 ) );
    return mix( vec3( g ), col, 0.55 + 0.45 * audioValence );
}

/**  Pseudo-random number 0..1 from a 3D point.
 *
 * @param p  The point. (in)
 *
 * @return
 *   A pseudo-random number 0..1.
 **/
float hash31( vec3 p )
{
    return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float sun = 0.6 + 0.7 * clamp( audioSwell, 0.0, 1.0 );
    if ( vBg > 0.5 )
    {
        // Beach: the photo as sky above, sand below the horizon.
        vec3 d = normalize( vPos );
        vec3 col;
        if ( d.y > -0.05 )
        {
            vec2 uv = clamp( vec2( d.x / max( d.z, 0.2 ) * 0.4 + 0.5, d.y * 1.2 + 0.4 ), 0.0, 1.0 );
            col = img( uv ) * mix( vec3( 0.8, 0.9, 1.0 ), imgPalette( hue * 0.159 + 0.6 ), 0.3 ) * sun;
            col += vec3( 1.0, 0.9, 0.7 ) * exp( -length( d.xy - vec2( 0.3, 0.35 ) ) * 5.0 ) * sun * 0.6;
        }
        else
        {
            vec3 sand = vec3( 0.85, 0.75, 0.55 ) * mix( vec3( 1.0 ), imgPalette( hue * 0.159 + 0.1 ) * 1.5, 0.2 );
            col = sand * ( 0.5 + 0.5 * sun ) * ( 0.7 + 0.3 * smoothstep( -0.6, -0.05, d.y ) );
            col *= 0.9 + 0.1 * hash31( floor( d * 300.0 ) );
        }
        fragColor = vec4( col, 1.0 );
        return;
    }
    vec3 n = normalize( vNormal );
    vec3 L = normalize( vec3( 0.5, 0.75, -0.55 ) );
    // Wrap lighting: robust against the model's normal orientation.
    float diff = clamp( dot( n, L ) * 0.5 + 0.5, 0.0, 1.0 );
    // Wet sand dark and warm, dry (eroded) sand pale.
    vec3  wet = vec3( 0.55, 0.42, 0.28 ) * mix( vec3( 1.0 ), imgPalette( hue * 0.159 + 0.1 ) * 1.6, 0.2 );
    vec3  dry = vec3( 0.9, 0.82, 0.65 );
    float e = clamp( vErode, 0.0, 1.0 );
    vec3  sand = mix( wet, dry, e * 0.8 );
    // Grain: fine noise, plus round glints of quartz on the treble.
    float grain = hash31( floor( vObj * 220.0 ) );
    sand *= 0.85 + 0.3 * grain;
    vec3  gc = floor( vObj * 60.0 );
    vec3  gf = fract( vObj * 60.0 ) - 0.5;
    vec3  goff = vec3( hash31( gc + 1.0 ), hash31( gc + 2.0 ), hash31( gc + 3.0 ) ) - 0.5;
    float glint = smoothstep( 0.2, 0.05, length( gf - goff * 0.5 ) ) * step( 0.9, hash31( gc ) )
                  * ( 0.2 + 1.2 * clamp( audioHigh * 2.0, 0.0, 1.0 ) );
    vec3  col = sand * ( 0.45 + 1.0 * diff ) * sun;
    col += vec3( 1.0, 0.97, 0.9 ) * glint * diff;
    // A hint of sky reflection in the wet sand.
    vec3  V = normalize( -vPos );
    float fres = pow( 1.0 - max( dot( n, V ), 0.0 ), 4.0 ) * ( 1.0 - e );
    col += mix( vec3( 0.7, 0.8, 1.0 ), imgPalette( hue * 0.159 + 0.6 ), 0.4 ) * fres * 0.3 * sun;
    // Blown sand on the kick: round grains streaming leeward (light only).
    vec3  wp = vObj + vec3( sceneAdvance * 0.4, 0.0, 0.0 );
    vec3  wc = floor( wp * 40.0 );
    vec3  wf = fract( wp * 40.0 ) - 0.5;
    float blown = smoothstep( 0.25, 0.08, length( wf ) ) * step( 0.93, hash31( wc ) ) * audioKick;
    col += dry * blown * 0.8;
    col *= 0.75 + 0.5 * audioLevel;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
