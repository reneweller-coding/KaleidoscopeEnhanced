//---------------------------------------------------------------------------
//                              Strings
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The one place every on-screen UI label lives, in every supported language -- shared between Kaleidoscope.exe
 *  (QPainter overlays) and SetupTool.exe (its own widgets), and used by WebRemote.cpp to build the phone page in
 *  the current language.
 *
 *  @author René Weller
 */

#pragma once

// Strings: DE/EN string table for every user-visible label this project
// draws itself (QPainter overlays, the SetupTool widgets, the web-remote
// page). Deliberately NOT used for: stderr/log fprintf text (developer
// diagnostics, not UI), song/artist/scene/preset names (external data, not
// app-owned text), or the Android remote app (a separate Java codebase --
// see AndroidRemote/res/values{,-en}/strings.xml for its own, idiomatic
// Android string-resource localisation).
//
// Same shape as this codebase's existing kAudioLocNames[]-style tables
// (EffectShader.cpp): one enum listing every string, one array per
// language in the SAME order, a lookup by id. German is the default/
// fallback language (this app's primary audience); English is the first
// additional one. Adding a third language later means: extend Lang, add
// one more parallel array, extend T()'s switch.
//
// The CURRENT language is process-wide global state (like RenderPipeline's
// M_Reactivity etc.) -- there is only ever one active language per running
// process, so this needs no instance. Persisted as the "language" key in
// kaleidoscope_settings.ini ("de"/"en"); callers (glwidget.cpp, SetupWindow,
// ExportWindow) own reading/writing that key and call setLanguage() with
// fromSetting() of it -- without the key the system's language decides
// (systemLanguage(), 20.11.2026).  This header only owns the enum, the
// tables, and the current selection.

/** A supported UI language; the value doubles as the index of that language's string table.
 *
 * German is the default/fallback.
 **/
enum class LangE
{
    DE = 0,
    EN = 1
};

/** Identifier of one user-visible string; the same id indexes every language's parallel table.
 *
 * Grouped by the file that draws the string. Entries ending in `_FMT` are
 * QString::arg() format strings (the comment beside each shows the
 * placeholders). The last enumerator is the table length, not a string.
 **/
enum StrIdE
{
    // ---- glwidget.cpp: help overlay ('h') ----
    S_HELP_TITLE,
    S_HELP_H,
    S_HELP_0,
    S_HELP_N,
    S_HELP_I,
    S_HELP_V,
    S_HELP_D,
    S_HELP_P,
    S_HELP_W,
    S_HELP_O,
    S_HELP_A,
    S_HELP_G,
    S_HELP_L,
    S_HELP_REACTIVITY,
    S_HELP_TRAILS,
    S_HELP_MOOD,
    S_HELP_LATENCY,
    S_HELP_B,
    S_HELP_E,
    S_HELP_T,
    S_HELP_U,
    S_HELP_F,
    S_HELP_Z,
    S_HELP_CM,
    S_HELP_J,
    S_HELP_YX,
    S_HELP_K,
    S_HELP_R,
    S_HELP_S,
    S_HELP_ESC,

    // ---- glwidget.cpp: feature/stats overlay ('i') ----
    S_FEATURE_TITLE_FMT,  // "AUDIO FEATURES   %1 FPS   (i to hide)"
    S_FEATURE_STATUS_FMT, // "react[] %1  trail,. %2  mood-= %3  auto-a %4  scale %5 g:%6"
    S_ON,
    S_OFF,

    // ---- glwidget.cpp: audio-source menu ('d') ----
    S_AUDIOMENU_TITLE,
    S_AUDIOMENU_DEFAULT_OUTPUT,
    S_AUDIOMENU_INPUT_TAG,
    S_AUDIOMENU_OUTPUT_TAG,

    // ---- glwidget.cpp: recording indicator ----
    S_REC_FMT, // "REC %1"

    // ---- WebRemote.cpp: phone page ----
    S_WR_TITLE,
    S_WR_H1,
    S_WR_NEXT,
    S_WR_BLACKOUT,
    S_WR_FAVORITE,
    S_WR_REPLAY_BUFFER,
    S_WR_REPLAY_SAVE,
    S_WR_REACTIVITY,
    S_WR_TRAILS,
    S_WR_MOOD,
    S_WR_LATENCY,
    S_WR_LIGHTSHOW,
    S_WR_AUTOPRESET,
    S_WR_AUTOSCALE,
    S_WR_TITLEREVEAL,
    S_WR_LYRICS_PREFIX,
    S_WR_ARTISTIMAGES,
    S_WR_VIDEO,
    S_WR_SCENEBROWSER,
    S_WR_LYRICS_OFF,
    S_WR_LYRICS_SCROLL,
    S_WR_LYRICS_KARAOKE,

    // ---- SetupTool ----
    S_SETUP_WINDOW_TITLE,
    S_SETUP_GROUP_START,
    S_SETUP_LASTUSED,
    S_SETUP_STARTCONFIG,
    S_SETUP_REMOTEPORT_OFF,
    S_SETUP_REMOTEPORT,
    S_SETUP_IMAGEDIR,
    S_SETUP_IMAGEDIR_DEFAULT,
    S_SETUP_IMAGEDIR_PICK,
    S_SETUP_IMAGEDIR_HINT,
    S_SETUP_GROUP_PACKS,
    S_SETUP_PACKS_HINT,
    S_SETUP_PACK_IMAGES,
    S_SETUP_PACK_SHIPS,
    S_SETUP_PACK_STATIONS,
    S_SETUP_PACK_OBJECTS,
    S_SETUP_PACK_INSTALLED,
    S_SETUP_PACK_GET,
    S_SETUP_PACK_CANCEL,
    S_SETUP_PACK_DOWNLOADING,
    S_SETUP_PACK_EXTRACTING,
    S_SETUP_PACK_DONE,
    S_SETUP_PACK_FAILED,
    S_SETUP_PACK_CANCELLED,
    S_SETUP_PACK_NOSPACE,
    S_SETUP_PACK_MISSING,
    S_SETUP_PACK_OLD,
    S_SETUP_PACK_CLEAN,
    S_SETUP_PACK_REMOVED,
    S_SETUP_PACK_DAMAGED,
    S_SETUP_GROUP_LANGUAGE,
    S_SETUP_LANGUAGE_LABEL,
    S_SETUP_LANG_DE,
    S_SETUP_LANG_EN,
    S_SETUP_GROUP_ONLINE,
    S_SETUP_LYRICSMODE_LABEL,
    S_SETUP_LYRICS_KINETIC,
    S_SETUP_ARTISTIMAGES,
    S_SETUP_VIDEO,
    S_SETUP_VIDEO_HINT,
    S_SETUP_GROUP_BEHAVIOR,
    S_SETUP_AUTOCONFIG,
    S_SETUP_AUTOSCALE,
    S_SETUP_NOWPLAYING,
    S_SETUP_LIGHTSHOW,
    S_SETUP_GROUP_TUNE,
    S_SETUP_REACTIVITY,
    S_SETUP_TRAILS,
    S_SETUP_MOOD,
    S_SETUP_MS_SUFFIX,
    S_SETUP_LATENCY,
    S_SETUP_RENDERSCALE,
    S_SETUP_STEREO_OFF,
    S_SETUP_STEREO_SBS,
    S_SETUP_STEREO_TB,
    S_SETUP_STEREO_ANA,
    S_SETUP_STEREOMODE,
    S_SETUP_STEREODEPTH,
    S_SETUP_VIDEOCODEC,
    S_SETUP_CODEC_HINT,
    S_HELP_SPACE,
    S_HELP_SHIFT_SPACE,
    S_WR_MARK,
    S_WR_SAVEMARKED,
    S_MENU_CONFIG_TITLE,
    S_MENU_NAV_HINT,
    S_MENU_NO_MATCH,
    S_SETUP_SSAA,
    S_SETUP_SSAA_HINT,
    S_SETUP_RECFPS,
    S_SETUP_MOTIONBLUR,
    S_SETUP_MOTIONBLUR_HINT,
    S_SETUP_SHOWHIDDEN,
    S_SETUP_SHOWHIDDEN_HINT,
    S_SETUP_OSCPORT,
    S_SETUP_OSCHOST,
    S_SETUP_OSC_HINT,
    S_SETUP_SAVE,
    S_SETUP_CLOSE,
    S_SETUP_NO_SETTINGS_YET,
    S_SETUP_SAVED_OK,
    S_SETUP_SAVE_FAILED,

    // ---- WebRemote.cpp: tabbed page, second wave ----
    // (appended at the END on purpose: both language tables in Strings.cpp are
    // positional arrays, so inserting anywhere above would silently shift every
    // later string onto the wrong id.)
    S_WR_TAB_LIVE,
    S_WR_TAB_PRESETS,
    S_WR_TAB_CAPTURE,
    S_WR_TAB_DISPLAY,
    S_WR_TAB_IMAGE,
    S_WR_TAB_INFO,
    S_WR_FREEZE,
    S_WR_PIN,
    S_WR_TAPTEMPO,
    S_WR_RECORD_START,
    S_WR_RECORD_STOP,
    S_WR_SCREENSHOT,
    S_WR_SHADERNAMES,
    S_WR_FEATUREOVERLAY,
    S_WR_STEREOMODE,
    S_WR_STEREODEPTH,
    S_WR_RENDERSCALE,
    S_WR_SAVEDEFAULTS,
    S_WR_ACTIVE_PRESET,
    S_WR_NOTHING_PLAYING,
    S_WR_FPS,
    S_WR_RECORDING_NOW,
    S_WR_VERSION,
    S_WR_INSTALLUPDATE,
    S_WR_UPDATEHINT,
    S_SETUP_UPDATECHECK,
    S_SETUP_UPDATECHECK_HINT,

    // ---- OsdMenu.cpp / glwidget.cpp: remote-control menu (appended at the END) ----
    S_OSD_TITLE,
    S_OSD_HINT,
    S_OSD_PRESETS,
    S_OSD_SCENE,
    S_OSD_PICTURE,
    S_OSD_TUNE,
    S_OSD_AUDIO,
    S_OSD_STEREO,
    S_OSD_AUTO,
    S_OSD_CAPTURE,
    S_OSD_INFO,
    S_OSD_SYSTEM,
    S_OSD_NEXT,
    S_OSD_PIN,
    S_OSD_FAVORITE,
    S_OSD_MARK,
    S_OSD_SAVEMARKED,
    S_OSD_BLACKOUT,
    S_OSD_FREEZE,
    S_OSD_LIGHTSHOW,
    S_OSD_NOWPLAYING,
    S_OSD_LYRICS,
    S_OSD_KINETIC,
    S_OSD_ARTIST,
    S_OSD_VIDEO,
    S_OSD_REACTIVITY,
    S_OSD_TRAILS,
    S_OSD_MOOD,
    S_OSD_LATENCY,
    S_OSD_SOURCE,
    S_OSD_TAP,
    S_OSD_STEREOMODE,
    S_OSD_STEREODEPTH,
    S_OSD_AUTOPRESET,
    S_OSD_AUTOSCALE,
    S_OSD_RECORD,
    S_OSD_REPLAYARM,
    S_OSD_REPLAYSAVE,
    S_OSD_SCREENSHOT,
    S_OSD_SHADERNAMES,
    S_OSD_FEATURES,
    S_OSD_KEYHELP,
    S_OSD_LANGUAGE,
    S_OSD_SAVEDEFAULTS,
    S_OSD_UPDATE_FMT,
    S_OSD_QUIT,
    S_OSD_QUIT_TITLE,
    S_OSD_QUIT_NO,
    S_OSD_QUIT_YES,
    S_OSD_DONE,
    S_HELP_MENU,
    S_HELP_MEDIA,

    // ---- ExportTool ----
    S_EXPORT_WINDOW_TITLE,
    S_EXPORT_HINT,
    S_EXPORT_GROUP_SOURCE,
    S_EXPORT_PRESET,
    S_EXPORT_AUDIO,
    S_EXPORT_AUDIO_PICK,
    S_EXPORT_AUDIO_FILTER,
    S_EXPORT_AUDIO_DROP,
    S_EXPORT_AUDIO_INFO_FMT, // %1 length, %2 codec, %3 sample rate, %4 channels, %5 frames, %6 size limit
    S_EXPORT_AUDIO_BAD,
    S_EXPORT_GROUP_VIDEO,
    S_EXPORT_RESOLUTION,
    S_EXPORT_RES_FHD,
    S_EXPORT_RES_4K,
    S_EXPORT_FPS,
    S_EXPORT_FPS_FMT, // %1 frames per second
    S_EXPORT_CODEC,
    S_EXPORT_CODEC_AUTO,
    S_EXPORT_CODEC_H264,
    S_EXPORT_CODEC_HEVC,
    S_EXPORT_CODEC_AV1,
    S_EXPORT_QUALITY,
    S_EXPORT_Q_MAX,
    S_EXPORT_Q_HIGH,
    S_EXPORT_Q_COMPACT,
    S_EXPORT_FADE,
    S_EXPORT_TITLE,
    S_EXPORT_BLUR,
    S_EXPORT_OUTPUT,
    S_EXPORT_OUTPUT_PICK,
    S_EXPORT_OUTPUT_FILTER,
    S_EXPORT_FFMPEG,
    S_EXPORT_FFMPEG_PICK,
    S_EXPORT_FFMPEG_FILTER,
    S_EXPORT_FFMPEG_MISSING,
    S_EXPORT_START,
    S_EXPORT_CANCEL,
    S_EXPORT_PLAY,
    S_EXPORT_SHOW,
    S_EXPORT_CLOSE,
    S_EXPORT_DETAILS,
    S_EXPORT_PH_DECODE,
    S_EXPORT_PH_ENCODER,
    S_EXPORT_PH_START,
    S_EXPORT_PH_FINISH,
    S_EXPORT_PROGRESS_FMT,  // %1 percent, %2 speed, %3 time left
    S_EXPORT_DONE_FMT,      // %1 file name, %2 size, %3 time taken, %4 speed
    S_EXPORT_CANCELLED_FMT, // %1 file name
    S_EXPORT_FAILED_FMT,    // %1 message
    S_EXPORT_CRASHED_FMT,   // %1 exit code
    S_EXPORT_NOAPP,
    S_EXPORT_NEED_AUDIO,
    S_EXPORT_OVERWRITE_FMT, // %1 file name
    S_EXPORT_QUIT_RUNNING,
    // The main program's on-screen notices (GLwidget::notify()).
    S_NOTICE_SETTINGS_READONLY_FMT, // %1 the settings file
    S_NOTICE_REST_FMT,              // %1 minutes of silence
    S_NOTICE_SLEEP,
    S_OSD_IDLE,
    S_OSD_SLEEPTIMER,
    S_OSD_OFF,
    S_SETUP_IDLE,
    S_SETUP_IDLE_DISPLAY,
    // Short on-screen feedback for keys whose effect cannot be seen (GLwidget::feedback()).
    S_FB_ON,
    S_FB_OFF,
    S_FB_NOWPLAYING_FMT, // %1 on/off
    S_FB_LYRICS_FMT,     // %1 off/scroll/karaoke
    S_FB_LYRICS_SCROLL,
    S_FB_LYRICS_KARAOKE,
    S_FB_KINETIC_FMT, // %1 on/off
    S_FB_ARTIST_FMT,  // %1 on/off
    S_FB_LAMPS_FMT,   // %1 on/off
    S_FB_LATENCY_FMT, // %1 milliseconds
    S_FB_SAVED_DEFAULTS,
    S_FB_PIN_FMT,          // %1 on/off
    S_FB_FAVORITE_FMT,     // %1 scene, %2 taste factor
    S_FB_STEREO_FMT,       // %1 the mode
    S_FB_STEREO_DEPTH_FMT, // %1 the depth
    S_FB_MIDI_LEARN_FMT,   // %1 the target
    S_FB_MIDI_LEARNED_FMT, // %1 the target, %2 the controller
    S_FB_MIDI_OFF,
    S_FB_AUTOPRESET_FMT, // %1 on/off
    S_FB_AUTOSCALE_FMT,  // %1 on/off
    S_FB_SCREENSHOT_FMT, // %1 the file
    S_FB_TAP_FMT,        // %1 BPM
    S_FB_TAP_MORE,
    S_FB_NEXT_PINNED,
    S_FB_NEXT_FROZEN,
    // The key help's entries added 16.10.2026.
    S_HELP_SHIFT_W,
    S_HELP_KEY_DBLCLICK,
    S_HELP_DBLCLICK,
    S_HELP_KEY_TYPE,
    S_HELP_TYPE,
    // The web remote's address (OSD Info, the start card) and the missing models.
    S_OSD_REMOTE_FMT,
    S_OSD_REMOTE_OFF,
    S_OSD_MESH_SKIPPED_FMT,
    S_CARD_PHONE,
    S_CARD_KEYS,
    // The taste, visible and correctable (16.10.2026).
    S_OSD_BAN,
    S_OSD_UNFAVORITE,
    S_OSD_FORGETCUES_FMT,
    S_OSD_BANNED,
    S_FB_BANNED_FMT,
    S_FB_BAN_REFUSED,
    S_FB_UNBANNED_FMT,
    S_FB_UNFAVORITE_FMT,
    S_FB_CUES_FORGOTTEN_FMT,
    S_INFO_TASTE_FMT,
    S_INFO_CUES_FMT,
    S_WR_BAN,
    S_WR_UNFAV,
    S_WR_FORGETCUES,
    S_WR_BAN_Q,
    S_WR_UNBAN_Q,
    // Strict photosensitivity protection (16.10.2026).
    S_OSD_STRICTLIGHT,
    S_SETUP_STRICTLIGHT,
    // The web remote's rating walk (20.11.2026).
    S_WR_TAB_RATE,
    S_WR_RATE_START,
    S_WR_RATE_STOP,
    S_WR_RATE_LIKE,
    S_WR_RATE_NEXT,
    S_WR_RATE_NEVER,
    S_WR_RATE_UNDO,
    S_WR_RATE_COUNT_FMT, // %1 rated, %2 scenes
    S_WR_RATE_SECS,
    S_WR_RATE_HINT,
    S_WR_RATE_DONE,
    S_WR_RATE_OFF,
    S_FB_RATE_START_FMT, // %1 rated, %2 scenes, %3 seconds per scene
    S_FB_RATE_STOP_FMT,  // %1 rated, %2 scenes
    S_FB_RATE_DONE,
    S_FB_RATE_UNDO_FMT, // %1 scene
    // Stereo for headsets: the full formats (20.11.2026).
    S_SETUP_STEREO_FSBS,
    S_SETUP_STEREO_FTB,
    // The picture guard and the latency calibration (26.11.2026).
    S_OSD_GUARD,
    S_WR_GUARD,
    S_WR_CALIB,
    S_CALIB_LEAD_FMT,
    S_CALIB_DELAY_FMT,
    S_CALIB_HINT,
    S_WR_TAPALONG,
    S_WR_TAPALONG_HINT,
    S_WR_TAPALONG_RESULT,
    S_WR_TAPALONG_APPLY,
    S_WR_TAPALONG_NOBEAT,
    // 16-bit intermediates as a setting (27.11.2026).
    S_OSD_HDR,
    S_WR_HDR,
    S_SETUP_HDR,
    // The modulation (02.12.2026, Modulation.h).
    S_OSD_MOD,
    S_SETUP_MOD,

    S_COUNT
};

namespace Strings
{
/**  Sets the process-wide current language; callers own reading it from the "language" ini key.
 *
 * @param lang  The language of every later lookup. (in)
 **/
void setLanguage( LangE lang );
/**  The current language (Lang::DE until setLanguage() is called).
 *
 * @return
 *   The current language.
 **/
LangE language();
/**  Parses "de"/"en" (case-insensitive; anything else -> DE) as stored in kaleidoscope_settings.ini.
 *
 * @param code  The ini value; NULL counts as "de". (in)
 *
 * @return
 *   LangE::EN for "en", else LangE::DE.
 **/
LangE fromCode( const char *code );
/**  The ini-stored code for a language ("de"/"en").
 *
 * @param lang  The language. (in)
 *
 * @return
 *   "en" or "de".
 **/
const char *toCode( LangE lang );
/**  The UI language for a locale name: German for German ("de", "de-DE", "de_AT", "de-CH"), English for any other.
 *
 * @param name  A BCP 47 tag or a Qt locale name; NULL counts as English. (in)
 *
 * @return
 *   LangE::DE when the language part is "de", else LangE::EN.
 **/
LangE fromLocaleName( const char *name );
/**  The language the UI starts in when the settings file names none: the system's.
 *
 * @return
 *   fromLocaleName() of the user's first UI language (QLocale::system().uiLanguages(); on Windows the display
 *   language), or of the system locale's name when the list is empty.  KALEIDO_LOCALE, when set, stands in for the
 *   system (tests: "en_US", "de_DE").
 *
 * Since v1.19.1 the releases address everyone in English; German stays for German systems.  The answer is never
 * written to the settings file: the file keeps saying nothing, so a later change of the system's language counts.
 **/
LangE systemLanguage();
/**  The language for a settings file's "language" value.
 *
 * @param code  The value; NULL or empty when the file has none. (in)
 *
 * @return
 *   fromCode( code ) for a value, systemLanguage() without one.
 **/
LangE fromSetting( const char *code );
/**  Looks up @p id in the CURRENT language's table.
 *
 * @param id  The string's id. (in)
 *
 * @return
 *   A UTF-8 string literal; never null.
 **/
const char *uiText( StrIdE id );
}
