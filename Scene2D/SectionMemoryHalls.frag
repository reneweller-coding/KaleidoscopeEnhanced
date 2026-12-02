#version 330 core
/*****************************************************************************\
 *                              SectionMemoryHalls.frag
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  SECTION MEMORY HALLS: the song's structure as a suite of rooms.
 *
 *  Every section the analyser recognises gets its own hall -- its own colour, pillar spacing, ceiling ornament and
 *  lamp tone -- and a RETURNING section (the second chorus) leads back into the SAME hall, lit warm as a place
 *  already visited; a new section opens a cool, unfamiliar one.  The change never cuts: when a section boundary
 *  arrives, a lit doorway appears far down the hall and the camera flies through it a few seconds later into the
 *  new room.  Verse / chorus / bridge become a corridor of places.
 *
 *  Audio Reactivity:
 *    audioSectionId / Prev / Age / Known -> which hall, which one behind, where the door is
 *    audioBeatPhase -> lamps pulse in turn down the hall (continuous phase)
 *    audioKick      -> the lamps flash
 *    audioBass      -> floor glow
 *    audioSwell     -> overall light
 *
 *  Per-activation variety: speedP (flight speed), widthP (hall width), hueP.
 *
 *  @author René Weller
 */
out vec4          fragColor;     ///< The pixel's colour (output).
uniform vec2      resolution;    ///< Size of the render target in pixels.
uniform float     time;          ///< Seconds since this activation, plus a rolled start (see sceneTime).
uniform sampler2D tex0;          ///< The current photo.
uniform sampler2D tex1;          ///< The next photo (cross-faded in by interpolation).
uniform float     interpolation; ///< Cross-fade between the photos: 1 = tex0, 0 = tex1.

uniform float sceneAdvance;      ///< The music's advance since this scene was activated (integrated, never jumps).
uniform float sceneTime;         ///< Seconds since this scene was activated.
uniform float audioAdvance;      ///< The music's advance: integrated tempo-weighted energy (never jumps, never runs
                                 ///< backwards).
uniform float audioSectionId; ///< Slot of the current song section in the analyzer's fingerprint store (-1: none yet).
uniform float audioSectionPrev;  ///< Slot of the previous song section.
uniform float audioSectionAge;   ///< Seconds since the current song section began.
uniform float audioSectionKnown; ///< 1 if the current section was recognised (it came back), 0 if it is new.
uniform float audioBeatPhase;    ///< Position within the current beat, 0..1.
uniform float audioBarPhase;     ///< Position within the current bar, 0..1.
uniform float audioKick;         ///< Kick-drum envelope, 0..1 (fast attack, short decay).
uniform float audioBass;         ///< Bass band level, 0..1.
uniform float audioLevel;        ///< Overall loudness, 0..1.
uniform float audioSwell;        ///< Slow loudness envelope, 0..1 (seconds).
uniform float audioChromaHue;    ///< Hue of the dominant pitch class (radians, unwrapped: continuous).
uniform float audioValence;      ///< Mood valence: 0 dark .. 1 bright.

uniform float speedP; ///< Speed knob, 0..1.
uniform float widthP; ///< Width knob, 0..1.
uniform float hueP;   ///< Hue knob (radians), usually the music's chroma hue plus a rolled offset.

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

/**  A hall's character from its section id: hue, pillar spacing, ornament frequency, lamp warmth.
 *
 * @param id  The section id. (in)
 *
 * @return
 *   Hue, pillar spacing, ornament frequency and lamp warmth.
 **/
vec4 hallOf( float id )
{
    float s = max( id, -1.0 ) + 2.0;
    return vec4( hash11( s * 1.7 ), 2.2 + 2.0 * hash11( s * 3.1 ), 3.0 + 6.0 * hash11( s * 5.3 ), hash11( s * 7.9 ) );
}

/**  Shades a hit in a hall: tint, lamps and ornament, brighter for a known section.
 *
 * @param hit    The hit point. (in)
 * @param wz     Position along the hall. (in)
 * @param wall   Surface: 0 side wall, 1 floor, 2 ceiling. (in)
 * @param hall   The hall's character (see hallOf()). (in)
 * @param known  Whether the section was heard before, 0..1. (in)
 * @param hue    Hue of the light. (in)
 * @param dist   Distance of the hit. (in)
 *
 * @return
 *   The colour (RGB).
 **/
vec3 shadeHall( vec3 hit, float wz, float wall, vec4 hall, float known, float hue, float dist )
{
    // wall: 0 = side wall, 1 = floor, 2 = ceiling.
    vec3 tint = imgPalette( hue * 0.159 + hall.x );
    vec3 lamp = mix( imgPalette( hue * 0.159 + 0.6 ), imgPalette( hue * 0.159 + 0.95 ), known ) * ( 1.0 + 0.8 * known );

    // Pillars at the hall's spacing; a lamp on each, pulsing in turn.
    float pil = pow( 0.5 + 0.5 * cos( wz * 6.2831853 / hall.y ), 12.0 );
    float lamp_phase = fract( wz / hall.y - audioBeatPhase );
    float lamp_on = pow( 0.5 + 0.5 * cos( lamp_phase * 6.2831853 ), 4.0 ) * ( 0.6 + 1.2 * audioKick );

    vec3 col;
    if ( wall < 0.5 )
    {
        vec2 uv = vec2( fract( wz * 0.12 ), hit.y * 0.5 + 0.5 );
        col = img( uv ) * tint * 2.0 * ( 0.5 + 0.4 * audioLevel );
        col += lamp * pil * lamp_on * 1.2;
        // Ornament band at eye height.
        col += tint * 0.3 * pow( 0.5 + 0.5 * cos( hit.y * hall.z + wz * 0.7 ), 6.0 );
    }
    else if ( wall < 1.5 )
    {
        vec2 uv = vec2( fract( hit.x * 0.4 + 0.5 ), fract( wz * 0.12 ) );
        col = img( uv ) * tint * 1.2 * ( 0.45 + 0.3 * audioLevel );
        col += lamp * pil * lamp_on * 0.35 * exp( -abs( hit.x ) * 1.2 );
        col += tint * ( 0.2 + 0.9 * audioBass ) * exp( -abs( hit.x ) * 2.0 ) * 0.5; // lit centre line
    }
    else
    {
        // Ceiling: the hall's ornament.
        float orn = pow( 0.5 + 0.5 * cos( hit.x * hall.z ) * cos( wz * hall.z * 0.5 ), 3.0 );
        col = tint * ( 0.15 + 0.6 * orn ) * ( 0.5 + 0.5 * audioLevel );
        col += lamp * pil * lamp_on * 0.9;
    }
    return col;
}

/** Entry point of this shader stage (the file description says what it draws). */
void main()
{
    float aspect = resolution.x / resolution.y;
    vec2  p = ( gl_FragCoord.xy / resolution - 0.5 ) * vec2( aspect, 1.0 );

    float hue = ( hueP > 0.001 ) ? hueP : 0.0;
    float W = ( widthP > 0.3 ? widthP : 1.0 );
    float H = 0.75 * W;
    // Flight at a constant pace: the door is placed in seconds, so the walls
    // must move in seconds too, or the door would drift off them.
    float v = 1.7 * ( speedP > 0.05 ? speedP : 1.0 );
    float travel = sceneTime * v;

    // The box hall: analytic hit of the ray with the nearer of the four
    // planes.
    vec3  dir = normalize( vec3( p.x, p.y, 1.35 ) );
    float tx = W / max( abs( dir.x ), 1e-4 );
    float ty = H / max( abs( dir.y ), 1e-4 );
    float t = min( tx, ty );
    vec3  hit = dir * t;
    float wall = ( tx < ty ) ? 0.0 : ( ( dir.y < 0.0 ) ? 1.0 : 2.0 );
    float wz = hit.z + travel;

    // The door: it appears D ahead when a section changes and comes toward
    // us at the flight speed.  Beyond it the new hall, before it the old.
    const float D = 14.0;
    float       door_z = D - v * audioSectionAge;
    float       ahead = step( door_z, hit.z ); // spatial: which side of the door this pixel is
    vec4        hall_new = hallOf( audioSectionId );
    vec4        hall_old = hallOf( audioSectionPrev );
    vec3        col_new = shadeHall( hit, wz, wall, hall_new, audioSectionKnown, hue, hit.z );
    vec3        col_old = shadeHall( hit, wz, wall, hall_old, 0.5, hue, hit.z );
    vec3        col = mix( col_old, col_new, ahead );

    // The doorway: a lit frame on the walls at the door plane.
    float frame = exp( -abs( hit.z - door_z ) * 3.0 );
    vec3  door_light = mix( imgPalette( hue * 0.159 + 0.6 ), imgPalette( hue * 0.159 + 0.95 ), audioSectionKnown );
    col += door_light * frame * ( 0.8 + 0.6 * audioLevel ) * step( 0.0, door_z + 0.5 );

    // Fog: the far end vanishes, which also hides a new door's arrival.
    float fog = 1.0 - exp( -hit.z * 0.22 );
    col = mix( col, vec3( 0.0 ), clamp( fog, 0.0, 0.97 ) );
    col *= 0.85 + 0.35 * audioSwell;

    vec3 cat_tone = max( col, 0.0 );
    cat_tone /= 1.0 + 0.35 * max( cat_tone.r, max( cat_tone.g, cat_tone.b ) );
    fragColor = vec4( clamp( cat_tone, 0.0, 1.0 ), 1.0 );
}
