#version 330 core
/*****************************************************************************\
 *                              ShatterField.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The photo blown apart into 1300 rigid shards (posed upstream in
 *
 *         texShards) that spring back together, with the gaps between them
 *         falling away to near-black.
 *
 *  This pass only grades the shard sim's output and lights the cracks: it
 *  reads the coverage mask's gradient to find every break line and adds a
 *  rim-light glow there, tinted by imgPalette (a rotating sample arc over the
 *  live photo, itself driven by audioChromaHue/audioAdvance and saturated by
 *  audioValence). That rim glow is scaled by glowP and pulses with audioKick,
 *  sparkles white with audioHighSlow, flashes on audioDropSlow, and the whole
 *  frame brightens with audioBeat. voidP darkens the gaps between shards.
 *
 *  @author René Weller
 */
out vec4 fragColor; ///< The pixel's colour (output).
// back together.  Blend/CfxShardStep.comp holds each shard's pose and splats
// its own patch of the photo wherever it currently is; this pass only grades
// the result and lights the cracks.

uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D texShards;     ///< <- requests the shatter sim
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float audioLevel;     ///< Overall loudness, 0..1.
uniform float audioBeat;      ///< Beat envelope, 0..1.
uniform float audioKick;      ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioDropSlow;  ///< The drop envelope through two more stages: rises over half a second, 0..1.
uniform float audioHighSlow;  ///< The high band over about a second, 0..1.
uniform float audioChromaHue; ///< Hue of the dominant pitch class (radians, unwrapped: continuous).

uniform float     glowP;        ///< Glow / afterglow knob, 0..1.
uniform float     voidP;        ///< how dark the gaps between shards go
uniform sampler2D tex1;         ///< The next photo (cross-faded in by interpolation).
uniform float     audioAdvance; ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                ///< backwards).
uniform float audioValence;     ///< Mood valence: 0 dark .. 1 bright.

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


/**  IMG-PALETTE (house standard): colours come from a rotating arc in the CURRENT slideshow image, so every
 * activation inherits a fresh palette from the photos; the arc follows the musical key (audioChromaHue is circular-
 * slewed = jump-free) with a slow advance drift, valence shapes saturation.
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
    vec3  pc = ( interpolation * textureLod( tex0, puv, 4.0 ) + ( 1.0 - interpolation ) * textureLod( tex1, puv, 4.0 ) )
                   .rgb;
    float pg = dot( pc, vec3( 0.333 ) );
    return mix( vec3( pg ), pc, 0.55 + 0.45 * audioValence );
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 px = 1.0 / resolution;

    vec4 s = texture( texShards, uv );
    vec3 col = s.rgb / max( s.a, 0.05 ); // the mean of what landed here (the sum, until 28.12.2026, was grey and dim)
    // One and a half samples of weight 0.04 land on a pixel of a shard; any at all makes it solid.  (Against 0.28 ..
    // 0.52, until 28.12.2026, nothing but overlaps ever was: the shards were drawn as empty frames.)
    float cover = smoothstep( 0.01, 0.035, s.a );

    // The gaps: where no shard is, the frame falls away into near-black with
    // just a memory of the photo, which is what sells the pieces as SOLID.
    // through both photo slots: read from tex0 alone, the photo changed in one frame at its cross-fade's end
    // (02.12.2026, Tools/check_photo_fade.py)
    vec3 bg = img( uv );
    bg *= bg * ( 0.10 - 0.07 * voidP );
    // Harder shard/void decision: the soft 0.05..0.35 ramp blended every
    // shard into its neighbours, which is what made the field read as
    // fine noise rather than as broken glass.
    col = mix( bg * 0.35, col, cover );

    // Rim light on the shard edges: the gradient of the coverage mask marks
    // every break line, and a hard specular there reads as glass.
    float cx = smoothstep( 0.01, 0.035, texture( texShards, uv + vec2( px.x * 1.5, 0.0 ) ).a )
               - smoothstep( 0.01, 0.035, texture( texShards, uv - vec2( px.x * 1.5, 0.0 ) ).a );
    float cy = smoothstep( 0.01, 0.035, texture( texShards, uv + vec2( 0.0, px.y * 1.5 ) ).a )
               - smoothstep( 0.01, 0.035, texture( texShards, uv - vec2( 0.0, px.y * 1.5 ) ).a );
    float edge = clamp( length( vec2( cx, cy ) ), 0.0, 1.0 );

    vec3 tint = imgPalette( 0.0 ) * 1.35;
    // (03.12.2026: the drums' light at 40 %, the catalogue bench counted it as flicker or a jump)
    // (the kick at 40 % of the rims' own light and the treble slowed since 04.12.2026)
    col += tint * edge * ( 0.12 + 0.3 * glowP ) * ( 0.85 + 0.34 * audioKick );
    col += vec3( 0.9, 0.95, 1.0 ) * edge * audioHighSlow * 0.2;

    // A drop flashes the whole break pattern.
    col += tint * edge * audioDropSlow * 0.5; // (the drop itself at 1.2 until 04.12.2026)

    col *= 1.0 + 0.15 * audioBeat;
    col = col / ( 1.0 + col * 0.28 );
    // The shards measured as fine noise: without a floor under the
    // photo term and a stronger edge, no individual shard reads.
    // (The floor is the shard's own light, not a lift towards grey, since 28.12.2026.)
    float shard = dot( col, vec3( 0.299, 0.587, 0.114 ) );
    col = max( mix( vec3( shard ), col, 1.5 ), 0.0 ) * ( 1.1 + 0.9 * shard );
    col /= 1.0 + 0.35 * max( col.r, max( col.g, col.b ) );
    fragColor = vec4( col, interpolation );
}
