# Shader-Autoren-Handbuch

Wie man neue Shader für Kaleidoscope schreibt, ohne in die immer gleichen
Fallen zu laufen.

**Warum es dieses Dokument gibt:** Über drei Shader-Batches (55 / 39 / 113
Dateien) sind 17, 3 und nochmal 17 Shader komplett schwarz ausgeliefert
worden. Kein einziger davon war ein „kreativer" Fehler — es waren jedes Mal
Verstöße gegen unausgesprochene Verträge der Engine. Alle scheitern **still**:
Der Shader kompiliert (oder eben nicht, ohne Meldung), rendert schwarz, und
das Log sagt kein Wort. Genau deshalb sind sie so teuer: Man findet sie nur
durch Rendern und Hinsehen.

Die Regeln unten sind in `Tools/shadercheck.py` mechanisch kodiert. **Zuerst
den Linter laufen lassen, dann rendern** — er findet in einer Sekunde, wofür
ein Render-Durchlauf eine Stunde braucht.

---

## Die Prozedur (Kurzfassung)

```bash
# 1. Statische Vertragsprüfung -- MUSS 0 errors zeigen
python Tools/shadercheck.py --new HEAD~1

# 1b. Uniform-Typen XML gegen GLSL (V6b) -- MUSS Exit-Code 0 liefern
python Tools/check_uniform_types.py Presets/*.xml

# 2. Preset-Selbsttests (Registrierung + Parameter-Vollständigkeit)
PresetEditor\build\Release\PresetEditor.exe --validate

# 3. Optische Prüfung: jeden neuen Shader rendern und auf Schwarz prüfen
#    (siehe "Batch-Rendern" unten -- Achtung: CR-Falle!)

# 3b. Regression gegen die Grundlinie -- nur die BERÜHRTEN Szenen, nicht alle:
.\Tools\scan_scenes.ps1 -Scenes Geaendert1,Geaendert2 -Out recheck
python Tools\scene_metrics.py Release
echeck --json Release
echeck\_metrics.json
python Tools\check_scene_regression.py Release
echeck
#    Exit 1 = eine Metrik hat sich über das Messrauschen hinaus bewegt.
#    War die Änderung gewollt: nochmal mit --update, das schreibt die
#    Grundlinie für diese Szenen fort.

# 4. Erst dann committen.
```

Kein Shader gilt als „fertig", bevor er einmal **gerendert und angeschaut**
wurde. Registrierung + Kompilieren beweisen gar nichts — 17 von 58 Shadern
waren registriert, kompilierten (scheinbar) und waren trotzdem schwarz.

---

## Die Verträge der Engine

### V1 — Vertex-Attribute heißen `attrA` / `attrB`

`Scene3DShader::initUniforms()` ruft ausschließlich
`glGetAttribLocation(prog, "attrA")` und `"attrB"` auf. Jeder andere Name
(`inPos`, `inNormal`, `inTexCoord`, …) bekommt **niemals** Daten — die
Geometrie kollabiert auf einen Punkt.

```glsl
in vec4 attrA;   // Bedeutung hängt vom geom-Kind ab (siehe V2)
in vec4 attrB;   // xyzw = vier hash01-Seeds in [0,1)
```

### V2 — Was in `attrA`/`attrB` steht, je `geom`-Kind

Maßgeblich ist `Scene3DShader::buildGeometry()`:

| `geom` | `attrA.xy` | `attrA.z` | `attrA.w` | `attrB` |
|---|---|---|---|---|
| `points` / `scatter` | 0 | 0 | Punkt-Index | 4 Seeds |
| `cubes` | Würfel-Ecke (−0.5…0.5) | Ecke | **Würfel-Index** | 4 Seeds |
| `grid` | Zell-UV **[0,1]** | 0 | Zell-Index | 4 Seeds |
| `quads` | Ecken-UV **[0,1]** | 0 | **Quad-Index** | 4 Seeds |
| `patches` | Ecken-UV [0,1] | 0 | Zell-Index | 4 Seeds |
| `ribbon` | x = t [0,1], y = Seite (−1/+1) | 0 | **Ribbon-Index** | 4 Seeds |
| `indirect` | frei — der Compute-Shader schreibt alles | | | |
| `mesh` | Objekt-Position (xyz) | — | **U** | xyz = Normale, w = **V** |

`mesh` ist der einzige nicht-prozedurale Kind: `buildGeometry()` lädt eine
echte `.glb`/`.gltf`/`.obj`-Datei (config-Attribut `model="..."`, siehe
`Source/MeshImport.h`) statt ein Muster zu erzeugen. `attrA`/`attrB` tragen
deshalb keine 4 Hash-Seeds, sondern die tatsächliche Vertex-Normale — es gibt
keinen Punkt-/Würfel-/Quad-Index zum Einfärben, weil es nur EIN Objekt ist.
Ein vorhandenes Material steckt in `uniform sampler2DArray texMeshMaterial`
(Layer 0 = Basisfarbe+Opacity RGBA, Layer 1 = Metallic-Roughness im
glTF-Kanal-Layout: G=Roughness, B=Metallic — nur vorhanden, wenn die
Quelldatei ein Material hatte, sonst bleibt `texMeshMaterial` ungebunden).
`uniform int texMeshMaterialLayers` sagt, wie viele Layer wirklich befüllt
sind (1 oder 2) — `texture()` auf einem `sampler2DArray` klemmt einen
Layer-Index außerhalb des Bereichs, statt zu scheitern, d.h. ohne diese
Prüfung würde ein Mesh ohne Metallic-Roughness-Map stillschweigend seine
Basisfarbe nochmal als Rauheit/Metallgrad einlesen.

Zwei Dinge kann ein Modell zusätzlich mitbringen (22.12.2026, `Tools/shipyard`
schreibt beide):

* **Eigene Lichter**: Layer 1 trägt in R, wie hell ein Texel von sich aus
  leuchtet (aus der Emissive-Map; die Farbe ist die der Basisfarbe), und in A
  eine 0, wenn das Modell so eine Map hat, sonst 1. Wer Fenster aus hellen
  Farbflächen errät, multipliziert den Behelf mit A.
* **Verschattung**: die LÄNGE der Normale (`attrB.xyz`) ist der Anteil des
  Himmels, den der Vertex sieht (aus `COLOR_0`, 0.02..1; ohne `COLOR_0` ist
  sie 1). Dafür darf die Vertex-Stufe die Normale nicht normalisieren; im
  Fragment dann `float shade = min( length( vNormal ), 1.0 );` vor dem
  `normalize`.

#### `mesh`: die angehängte Himmels-Schale

Hinter den Vertices des Modells hängt `buildGeometry()` im **selben** VBO eine
große umschließende Würfel-Schale an. Sie ist der Hintergrund der Szene
(Nebel, Asteroidenfeld, Planet, Unterwasser-Säule, Synthwave-Horizont …) —
ein Mesh-Shader muss beide Teile bedienen:

```glsl
uniform int meshVertexCount;          // erste Schalen-Vertex-ID
bool isBg = gl_VertexID >= meshVertexCount;
```

Auf der Schale bedeutet `attrA.xyz` **Welt**position und `attrB.xyz` die
Richtung nach außen (als „Himmelsrichtung" für prozedurales Rauschen). Der
Fragment-Shader unterscheidet über ein `vBg`-Varying. Drei Punkte, die nicht
optional sind:

- **Schalentiefe an die Far-Plane klemmen.** Die Schale ist ein WÜRFEL, ihre
  Ecken liegen also √3-mal weiter draußen als ihre Flächen — jenseits von
  `kSceneFar`. Ohne `if (isBg) gl_Position.z = gl_Position.w * 0.999999;`
  schneidet die Far-Plane sichtbare Keile aus dem Himmel.
- **Bei einem Geometry-Shader die Schale unverändert durchreichen.** Wer den
  Effekt der Szene (Shatter, Glitch …) auch auf die Schale anwendet, zerreißt
  den Himmel.
- Ein Tiefen-Nebel `mix(col, vec3(0.0), …)` auf dem Objekt ist jetzt **falsch**:
  er blendet gegen Schwarz statt gegen den sichtbaren Hintergrund.

#### `mesh`: zweites Modell und Szenen-Fortschritt

Zwei Bausteine für **inszenierte** Szenen (ein Vorbeiflug, ein Anflug, ein
Eintauchen) statt endloser Schleifen:

```glsl
uniform float sceneProgress;   // 0 bei Aktivierung -> 1 am Ende der Solo-Zeit
uniform int   mesh2VertexCount; // erste Schalen-Vertex-ID, wenn model2 gesetzt ist
```

- **`sceneProgress`** ist der einzige Weg, einen Vorgang mit Anfang, Mitte und
  Ende zu bauen: `time` ist absolut, alles andere periodisch. Die Szene füllt
  damit automatisch genau die Zeit, die ihr der Scheduler gibt. Er steht
  **jedem** Shader zur Verfügung, nicht nur `geom="mesh"`. Seit 22.12.2026
  läuft er auf den letzten 4 % weich aus (0,985 am Ende der Solo-Zeit, 1 erst
  in der Überblendung) statt bei 1 hart stehenzubleiben, und wenn die Regie ihn
  auf einen Drop oder ein neues Ende umbiegt, ändert sich seine Geschwindigkeit
  stetig. Etwas, das bei genau 1 fertig sein muss, auf `0.96` enden lassen.
- **`model2="..."`** lädt ein ZWEITES Mesh in denselben VBO. Der Puffer hat
  dann drei Abschnitte, und `gl_VertexID` unterscheidet sie:

  | Bereich | Inhalt |
  |---|---|
  | `< meshVertexCount` | Modell 1 (`model=`) |
  | `< mesh2VertexCount` | Modell 2 (`model2=`) |
  | sonst | Himmels-Schale |

  Ohne `model2` ist der mittlere Abschnitt leer und `mesh2VertexCount ==
  meshVertexCount` — bestehende Ein-Modell-Shader bleiben unverändert gültig.
  Modell 2 hat sein **eigenes** Material in `texMeshMaterial2` /
  `texMeshMaterialLayers2`; wer für beide Rümpfe dieselbe Textur sampelt,
  zieht den Atlas des einen über den anderen.

#### `mesh`: Belichtung nicht fest verdrahten

Die Basisfarb-Helligkeit dieses Asset-Bestands reicht von **0,14** (dunkle
Stationsrümpfe) bis **0,67** (ein fast weißes Culture-Schiff). Eine feste
Beleuchtungsverstärkung kann beide nicht bedienen: auf die dunklen abgestimmt
brennt sie die hellen zu einem konturlosen weißen Klumpen aus. Die gröbste
Mipmap des Material-Arrays IST der Texturmittelwert und kostet einen Fetch:

```glsl
vec3 avg = textureLod(texMeshMaterial, vec3(0.5, 0.5, 0.0), 20.0).rgb;  // lod klemmt
float expose = clamp(0.20 / max(dot(avg, vec3(0.299,0.587,0.114)), 0.02), 0.30, 2.0);
```

Drei Fallen, die alle schon zugeschlagen haben:

- **Der Index steht in `attrA.w`** — nicht in `attrB.x`. `attrB` enthält
  `hash01()`-Werte in [0,1), also ist `int(attrB.x)` **immer 0**: alle 20
  Ribbons landen übereinander auf Ribbon 0.
- **`gl_InstanceID` ist immer 0.** Die Engine zeichnet mit `glDrawArrays`,
  *nicht* instanziert. Wer `gl_InstanceID` benutzt, bekommt alle Objekte an
  derselben Stelle.
- **`grid`/`quads` liefern `[0,1]`, nicht `[-1,1]`.** Wer die Mathematik auf
  einen zentrierten Bereich auslegt, schiebt die ganze Szene in einen
  Quadranten. Umrechnen: `attrA.xy * 2.0 - 1.0`.

### V3 — Die Kamera-Transformation ist Pflicht

`projM` hat `-1` in der w-Zeile, d.h. **clip-w = −z_view**. Sichtbar ist nur
Geometrie mit **negativem** view-z jenseits der Near-Plane (0.5). Rohe
Objektkoordinaten direkt in die Projektion zu geben heißt: nichts wird
gerastert.

```glsl
vec3 vp = worldPos;
vp.z += camDist;          // vom Betrachter wegschieben
vp.x -= eyeOff;           // Stereo-Versatz
gl_Position = projM * vec4(vp.x, vp.y, -vp.z, 1.0);   // <-- das Minus!
gl_Position.x += eyeOff * 0.045 * gl_Position.w;      // Konvergenz
```

Liegt die Fläche in der XZ-Ebene (Terrain, Scheibe), vorher noch nach unten
kippen, sonst sieht man sie von der Kante:

```glsl
float c = cos(tilt), s = sin(tilt);
vp = vec3(vp.x, vp.y * c - vp.z * s, vp.y * s + vp.z * c);
```

*Ausnahme:* Ein `.vert`, zu dem eine `.tese` oder `.geom` gehört, ist ein
Durchreicher — dort projiziert die nachgelagerte Stufe.

### V4 — `gl_PointCoord` existiert nur bei `GL_POINTS`

Nur `geom="points"` (und `scatter`) zeichnet Punkte. Alle anderen Kinds —
insbesondere `indirect` — zeichnen `GL_TRIANGLES`. Dort ist `gl_PointCoord`
**undefiniert** (liefert praktisch (0,0)), und das übliche Sprite-Muster

```glsl
vec2 pt = gl_PointCoord * 2.0 - 1.0;
if (dot(pt, pt) > 1.0) discard;      // verwirft JEDES Fragment
```

löscht das komplette Bild. Für Dreiecke eine echte Quad-Koordinate als
Varying durchreichen (der Generator packt z.B. einen Ecken-Code in `attrA.w`).

### V5 — Indirect-Generatoren: der Draw-Count-Vertrag

`Engine/IndirectClamp.comp` läuft **nach jedem** Generator und macht:

```glsl
cmd[0] = min(cmd[4], maxVertices);
cmd[4] = 0u;
```

Daraus folgt zwingend:

- Vertices **nur** über `atomicAdd(cmd[4], n)` reservieren.
- **Niemals** `cmd[0..3]` selbst schreiben — der Wert wird überschrieben,
  und weil `cmd[4]` dann 0 ist, wird `cmd[0] = 0`: es zeichnet nichts.
- Den Puffer **unsized** deklarieren: `buffer Cmd { uint cmd[]; }` —
  `uint cmd[4]` schließt Slot 4 aus.
- `uniform uint maxVertices` nehmen und die Reservierung prüfen.
- `GL_TRIANGLES` heißt: pro Einheit ein Vielfaches von 3 Vertices. Ein
  loser Punkt pro Einheit ergibt keine Dreiecke.

```glsl
uint base = atomicAdd(cmd[4], 6u);
if (base + 6u > maxVertices) return;   // 2 Dreiecke = 1 Quad
```

Der Dispatch ist fest `16×16×16` bei `local_size 4,4,4` — den Index über
**alle drei Achsen** flachklopfen, sonst erreicht man 1/4096 der Einheiten:

```glsl
uvec3 g = gl_GlobalInvocationID;
uint idx = g.x + 64u * (g.y + 64u * g.z);
```

### V5c — Der Generator (.comp) ist ein eigenes Programm

`applyAudioFeatures()` erreicht die Compute-Stufe nicht; `Scene3DShader::runGenerator()` setzt ihre Uniforms. Seit
25.12.2026 liest es dieselbe Tabelle (V6f): jede Zahl und jede Reihe von Zahlen kommt an, dazu `time`, `sceneSeed`,
`sceneAdvance`, `sceneTime`, `sceneProgress`, `texSpectro`, `maxVertices`, `frameIndex`, `genPass` und alle
XML-Parameter und Exprs. Bis dahin war es eine Liste von Hand, und was darin fehlte, las fuer immer 0, ohne Warnung:
der Staren-Schwarm bewegte sein Stroemungsfeld nie, FadeOutDissolution loeste sich nie auf. Andere Texturen und Vektoren
der Tabelle (`texSim`, `audioStereoL` ...) kommen weiterhin nicht an; `audio_inputs.py --check` meldet eine `.comp`, die
eine davon deklariert -- dann dort setzen, nicht im Shader improvisieren.

`usesProgress()` (Drop-Regie) prueft nur das Vertex/Fragment-Programm: eine
gestufte Indirect-Szene deklariert `sceneProgress` deshalb AUCH im .vert.

### V5d — Zustandspuffer (stateBytes): nie dem Magic-Wort allein trauen

GPU-Speicher wird recycelt: ein neuer Puffer kann den RICHTIGEN Magic-Wert
und einen alten oder zufaelligen Zustand tragen (TidalDisruptionEvent: Stern
unsichtbar, bis verschluckte Teilchen am richtigen Ort wiedergeboren wurden).
Drei Sicherungen, alle drei: (1) Reseed in den ersten Frames jeder
Aktivierung (`sceneTime < 0.06`), (2) den Magic-Wert erst im Folge-Pass
stempeln, nachdem der Seed-Pass ein Flag gesetzt hat (Pass-Reihenfolge ist
nicht garantiert), (3) Wiedergeburt pro Teilchen bei Null, NaN oder
"verschluckt". Vorlage: Scene3D/TidalDisruptionEvent.comp.

### V5b — Nie ein lokales `fragColor` deklarieren

```glsl
out vec4 fragColor;          // die echte Ausgabe
void main() {
    vec4 fragColor = ...;    // FALSCH: verschattet das out, KEIN Compilerfehler
```

Die out-Variable bleibt ungeschrieben, die Szene rendert still schwarz.
Genau so war `MobiusOrbs` seit der Core-Migration unbemerkt komplett
schwarz (gefunden per Metrik-Scan, nicht per Log — es gibt keinen Log).
Shadertoy-Portierungen sind besonders gefährdet (dort ist fragColor ein
Parameter). Akkumulator-Variablen immer anders nennen (`acc`).

### V6 — Jede benutzte Uniform muss deklariert sein

Ein nicht deklarierter Bezeichner ist ein **harter GLSL-Compile-Fehler**. Die
Meldung geht durch den bekannten `captureStderr`/`CONOUT$`-Bug verloren, also
sieht man nur Schwarz und ein leeres Log. Das hat `ChromaAcidTrip.frag`
erwischt (`audioChromaHue`) und danach nochmal sechs Shader (`time`,
`audioPhase`, `audioLevel`, `audioChromaHue`).

Die Liste der Host-Uniforms steht in `Source/EffectShader.cpp` (`kAudioLocs`).

Seit 03.09. gibt es fuer die Songstruktur `audioSectionId`, `audioSectionPrev`,
`audioSectionAge` (Sekunden seit dem Wechsel), `audioSectionKnown` (1 =
wiedererkannte Section) und `audioSectionCount`. Die Id ist ein SLOT (8er-LRU),
wiederkehrende Sections bekommen dieselbe; Wechsel per `audioSectionAge`
weich inszenieren (Tuer voraus, Regel V7c), nie den Zustand hart umschalten.

### V6b — Der Uniform-TYP muss zwischen XML und GLSL zusammenpassen

`Uniform.cpp` lädt `<int>` und `<bool>` mit `glUniform1i`, `<float>` mit
`glUniform1f`. Zeigt eine Deklaration auf ein GLSL-Uniform der jeweils anderen
Sorte, **lehnt der Treiber den Upload ab** (`GL_INVALID_OPERATION`) und das
Uniform behält seinen Vorgabewert **0**.

```xml
<float name="sides" .../>     <!-- FALSCH gegen `uniform int sides` -->
<int   name="sides" .../>     <!-- richtig -->
```

Das ist kein Log-Rauschen, sondern ein Bildfehler — und ein unsichtbarer:
`RenderPipeline::checkGLErrors()` ist ohne `KALEIDO_GL_DEBUG` ein No-op, also
sieht man nichts. Gefunden am 21.08. in zwei Szenen: `TunnelPlain`s
Faltungszahl stand dauerhaft auf 0, `TunnelReverse` konnte nie rotieren; beide
warfen dabei **einen GL-Fehler pro Frame** (236 bzw. 245 in fünf Sekunden).

Prüfung über den ganzen Katalog, Exit-Code 1 bei Fehlpaarung:

```bash
python Tools/check_uniform_types.py Presets/*.xml
```

**Beim Bearbeiten von Konfigurations-XML per Skript:** öffnendes UND
schließendes Tag ändern. Ein `<int ...></float>` ist für jeden XML-Parser
fatal, aber die Regex-Werkzeuge merken es nicht — genau so fiel `verify.ps1`
still auf einen synthetischen Tag mit `geom="points"` zurück und entwertete
drei Folgemessungen. `check_uniform_types.py` prüft deshalb zuerst die
Wohlgeformtheit.

### V6c — Vom Compiler gemeldete uninitialisierte Variablen initialisieren

NVIDIA meldet `warning C7050: "hitP" might be used before being initialized`.
Typisch beim Raymarching: die Trefferposition wird nur im Trefferzweig gesetzt
und danach unter `if (hitDist > 0.0)` gelesen — zur Laufzeit also korrekt
abgesichert, der Compiler kann die Korrelation zwischen den zwei Variablen nur
nicht beweisen.

Trotzdem initialisieren (`vec3 hitP = vec3(0.0);`): der tote Store kostet
nichts, GLSL lässt das Lesen einer uninitialisierten Variablen formal
undefiniert, und die Warnung verdeckt sonst echte Meldungen im Log. Am 21.08.
in sechs Shadern erledigt.

> Zur Vorsicht, weil es hier schiefging: Eine A/B-Messung schien zunächst zu
> zeigen, dass vier dieser Shader danach *anders* rendern — der Fix wäre also
> ein echter Bildfehler gewesen. Das war ein Artefakt kaputter Konfigurations-
> XML (siehe V6b), nicht die Initialisierung. Mit gültigem XML nachgemessen
> decken sich alle sechs mit dem Stand davor. **Vor jeder A/B-Aussage einen
> Kontrolllauf desselben Standes machen.**

### V6d — Reservierte GLSL-Woerter als Variablennamen: `half`, `flat`, `centroid`, ...

```glsl
vec3  half = ...;    // FALSCH - der Generator kompiliert still nicht (Szene schwarz)
float flat = ...;    // FALSCH - C7537 "does not allow 'flat' after a type specifier"
```

GLSL reserviert u. a. `half`, `flat`, `smooth`, `centroid`, `sample`, `patch`,
`input`, `output`, `filter`, `fixed`, `double`, `sizeof`, `union`, `enum`,
`class`, `template`, `this`, `goto`, `inline`, `noinline`, `volatile`,
`public`, `static`, `extern`, `external`, `interface`, `long`, `short`,
`unsigned`, `superp`, `namespace`, `using`, `cast`, `asm`, `typedef`,
`switch`-Familie, `common`, `partition`, `active`, `resource`. Ein
Fragment-Shader meldet den Fehler wenigstens (Compilation: FAILED), ein
COMPUTE-Generator faellt stumm aus. Vor dem Commit:
`grep -n "^\s*\(float\|vec[234]\|int\)\s\+\(half\|flat\|centroid\|sample\|patch\|filter\|fixed\)\b" Scene2D/*.frag Scene3D/*.{comp,vert,frag}`.

### V6e — Keine eigenen `noise2`/`noise3`: GLSL hat sie eingebaut (AMD)

```glsl
float noise2( vec2 p ) { ... }       // FALSCH - eingebaut ist vec2 noise2(vec2); AMD verweigert die Szene
float valueNoise2( vec2 p ) { ... }  // richtig (valueNoise3 fuer 3D)
```

GLSL deklariert `float noise1`, `vec2 noise2`, `vec3 noise3`, `vec4 noise4`
fuer jeden genType. NVIDIA laesst eine eigene Funktion gleichen Namens die
eingebaute verdecken, AMD meldet "overloaded functions must have the same
return type", und die Szene uebersetzt nie. Auf einer Radeon 780M (Kodi-PC,
06.12.2026) waren das 947 von 3400 Shadern; alle Helfer heissen seither
`valueNoise2`/`valueNoise3`. Ebenso AMD-streng: `readonly`/`writeonly` an einem
`buffer`-Block unter `#version 420` ohne `GL_ARB_shader_image_load_store`
(Engine/Present.frag: das Bild blieb in Render-Groesse unten links).
`Tools/shadercheck.py` prueft beides (R16, R17).

### V6f — Was die Musik liefert: die Tabelle der Eingaenge

Was ein Shader oder eine Formel ueber die Musik (und ueber das Bild) lesen kann, steht in EINER Tabelle:
`Source/AudioInputs.def`, eine Zeile je Eingang. Aus ihr entstehen die Uniforms und ihr Upload (`AudioInputs.h`,
`EffectShader.cpp`), die Variablen der Formeln (`ExprEval.h`), Listen und Vorschau des Preset-Editors, die Kommentare
der Uniforms in den Shadern (`doc_shaders.py`) und die Tabelle hier.

**Einen Eingang ergaenzen:** `AudioFeatures` bekommt ein Feld (der Analyser oder der Conditioner fuellt es) und die
Tabelle eine Zeile `AUDIO_INPUT`, `AUDIO_ARRAY` oder `AUDIO_VECTORS` (je Platz vier Zahlen). Dann
`python Tools/audio_inputs.py` (schreibt die Tabelle hier);
mit `--check` -- in `release_check.py` und bei jedem Push -- findet es, was vergessen wurde.

Im Shader genuegt die Deklaration (`uniform float audioKick;`). Eine `audio...`-Uniform ohne Zeile setzt niemand: sie
uebersetzt anstandslos und bleibt 0. Die Klasse sagt, was man mit dem Wert tun darf:

<!-- AUDIO INPUTS: written by Tools/audio_inputs.py from Source/AudioInputs.def, do not edit here -->

**Uhren** -- laufen ohne Ende weiter und springen nie: fuer Winkel, Wege und jede Phase einer periodischen Funktion; nie linear in eine Position (V7b):

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `audioPhase` | `phase` | radians | Rotation phase driven by the music (integrated, never jumps). |
| `audioAdvance` | `advance` | grows | The music's advance: integrated tempo-weighted energy (never jumps, never runs backwards). |
| `audioChromaHue` | `chromaHue` | an angle | Hue of the harmony, unwrapped (1 = once round the colour wheel): an angle, never a 0..1 level. |
| `audioHarmAdvance` | `harmAdvance` | grows | The harmony's advance: ~1 more with every chord change (integrated, never jumps back). |
| `sceneAdvance` | -- | grows | The music's advance since this scene was activated (integrated, never jumps). |
| -- | `time` | seconds | Seconds since this activation, plus a rolled start (the shaders' time). |

**Umlaeufe** -- laufen und fangen wieder von vorn an: nur in periodische Funktionen (V7e), `audioSectionAge` nur als Blende vom Abschnitt davor:

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `audioBeatPhase` | `beatPhase` | 0..1 | Position within the current beat. |
| `audioBarPhase` | `barPhase` | 0..1 | Position within the current bar. |
| `dayPhase` | `dayPhase` | 0..1 | Phase of the slow day cycle (280 seconds, by the clock, not by the music). |
| `ssmHead` | -- | 0..1 | Write position of the self-similarity ring texSSM. |
| `spectroHead` | -- | 0..1 | Write position of the spectrogram ring texSpectro. |
| `audioPhrasePos` | `phrasePos` | 0..1 | Position within the current 8-bar phrase. |
| `audioPhraseLeft` | `phraseLeft` | seconds | Seconds left to the next 8-bar phrase boundary (0: the tempo is unknown). |
| `audioMelodyPhase` | -- | 0..1 | Progress toward the next audioMelody sample (lets a scrolling trace move smoothly). |
| `audioGrooveBar` | `grooveBar` | 0..1 | Where the music is in the pattern of the bar (sixteenth = 16 times this); stands without one. |
| `audioSectionAge` | -- | seconds | Seconds since the current song section began (starts over at every change). |

**Langsam** -- eine halbe bis einige Sekunden: was Formen folgen darf, der Bildrahmen nur `audioSwell` und `audioBuildUp` (V7d):

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `sidesMix` | -- | 0..1 | How far the next count has faded in: 0 sides alone .. 1 sidesNext alone. |
| `audioSpread` | `spread` | 0..1 | Spectral spread (0 a single tone .. 1 the whole range). |
| `audioMode` | `mode` | 0..1 | Mode of the music: 0 minor .. 1 major. |
| `audioArousal` | `arousal` | 0..1 | Arousal of the music (energy, rhythm, brightness). |
| `audioValence` | `valence` | 0..1 | Mood valence: 0 dark .. 1 bright. |
| `audioRoughness` | `roughness` | 0..1 | Roughness (dissonance) of the sound. |
| `audioMusic` | `music` | 0..1 | Music presence (low when there is no music, e.g. speech in the background). |
| `audioSwell` | `swell` | 0..1 | Slow loudness envelope (seconds). |
| `audioAmbient` | `ambient` | 0..1 | How ambient (sustained, beatless) the music is. |
| `audioBuildUp` | `buildUp` | 0..1 | Build-up toward a drop. |
| `ssmFill` | -- | 0..1 | How full the self-similarity ring texSSM is. |
| `audioFadeOut` | `fadeOut` | 0..1 | Fade-out of the song (rises while the track fades out). |
| `spectroFill` | -- | 0..1 | How full the spectrogram ring texSpectro is (after a scene start). |
| `audioStereoBal` | `stereoBal` | -1..1 | Where the weight of the sound sits: -1 left .. 0 centre (and mono) .. +1 right, a second-long average. |
| `audioBassSlow` | `bassSlow` | 0..1 | The low band over about a second: geometry may follow it (rule V7d). |
| `audioMidSlow` | `midSlow` | 0..1 | The middle band over about a second: geometry may follow it (rule V7d). |
| `audioHighSlow` | `highSlow` | 0..1 | The high band over about a second: geometry may follow it (rule V7d). |
| `audioSpectrumSlow[32]` | -- | 0..1 | The spectrum bands over half a second: geometry may follow them (rule V7d). |
| `audioDropSlow` | `dropSlow` | 0..1 | The drop's envelope with an eased rise (half a second): geometry may follow it (rule V7d). |
| `audioChromaSlow[12]` | -- | 0..1 | Pitch-class energies (C .. B) over about a second: geometry may follow them (rule V7d). |
| `audioGroove[48]` | -- | 0..1 | The pattern of the bar: how strong the hit is at sixteenth i, [3 * i + r] for r = kick, snare, hat. |
| `audioDensity` | `grooveDensity` | 0..1 | How many of the bar's sixteen places have a hit. |
| `audioSyncopation` | `grooveSyncopation` | 0..1 | Which share of the kicks and snares lies off the beat with the next beat left empty. |
| `audioSwing` | `grooveSwing` | 0..1 | How far the hits between the beats come late: 0 straight .. 1 triplets. |
| `audioBarConf` | `barConf` | 0..1 | How likely the bar's first beat is the one heard (0.25 is a guess). |
| `audioPhraseConf` | `phraseConf` | 0..1 | How likely the phrase's place is the one heard (0.03 is a guess, above 0.5 the clock goes by it). |
| `audioSoundLayerBright[8]` | -- | 0..1 | Where each layer lies: 0 at 55 Hz .. 1 seven octaves above. |
| `audioSoundLayerTonal[8]` | -- | 0..1 | What each layer is made of: 0 noise .. 1 held tones. |
| `audioBassLean` | `bassLean` | -1..1 | Where the bass stands in its own range: -1 low .. +1 high, 0 while none sounds. |
| `audioBassConf` | `bassConf` | 0..1 | How much of the last seconds had a clear bass note. |
| `audioSectionKnown` | -- | 0..1 | 1 if the current section was recognised (it came back), 0 if it is new. |
| -- | `progress` | 0..1 | Progress through this scene's solo time (the shaders' sceneProgress). |

**Mittel** -- eine fuenftel bis halbe Sekunde: Farbe, Licht, ein Ding im Bild, nie der Bildrahmen (V7d):

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `audioCentroid` | `centroid` | 0..1 | Spectral centroid (brightness of the sound). |
| `audioRolloff` | `rolloff` | 0..1 | Spectral rolloff: how far the energy reaches into the highs. |
| `audioPitch` | `pitch` | 0..1 | The strongest pitch of the mix, mostly its bass line (60 .. 1200 Hz); held while none is clear. |
| `audioHarmChange` | `harmChange` | 0..1 | Harmonic change (chord change) envelope. |
| `audioSharpness` | `sharpness` | 0..1 | Sharpness of the sound: 0 dull and dark .. 1 bright and harsh. |
| `audioStereo` | `stereo` | 0..1 | Stereo width of the music. |
| `audioChroma[12]` | -- | 0..1 | Pitch-class energies (12 values, C .. B). |
| `audioFlatness` | `flatness` | 0..1 | Spectral flatness: 0 tonal .. 1 noise-like. |
| `audioZCR` | `zcr` | 0..1 | Zero-crossing rate: 0 pure tone .. 1 broadband noise. |
| `audioMelodyPitch` | `melodyPitch` | 0..1 | Pitch of the melody (60 .. 1200 Hz, searched above 150); held while none sounds. |
| `audioMelodyConf` | `melodyConf` | 0..1 | How sure the analysis is that a melody sounds (0 for drums, noise and silence). |
| `audioGrooveSure[3]` | -- | 0..1 | How often there has been a hit at the place of the next kick, snare and hat. |
| `audioGrooveConf` | `grooveConf` | 0..1 | How well the pattern of the bar foretells what comes (drones stay below 0.45). |
| `audioFill` | `grooveFill` | 0..1 | How far the last beat was from the pattern: 0 as always .. 1 a fill, a break. |
| `audioSoundLayerLevel[8]` | -- | 0..1 | How loud each layer of the sound is in its own range (0: as quiet as it gets, or no layer here). |
| `audioBassPitch` | `bassPitch` | 0..1 | The bass's note, gliding: 0 at 31 Hz .. 1 three octaves above; held while none sounds. |
| `audioNotes[24]` (vec4) | -- | pitch, level, age, voice | The notes that sound: x pitch (0 C1 .. 1 C8), y level, z age in seconds, w voice plus its fading. |
| -- | `rhythm` | 0..1 | How steady the beat is: 0 none (speech, a drone), 1 a driving beat. |

**Schnell** -- folgen einem Schlag in einer zehntel Sekunde: nur Licht und Farbe (V7c, V7d):

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `audioBeat` | `beat` | 0..1 | Beat envelope. |
| `audioLevel` | `level` | 0..1 | Overall loudness. |
| `audioFlux` | `flux` | 0..1 | Spectral flux (how fast the spectrum changes). |
| `audioSubBass` | `subBass` | 0..1 | Sub-bass band level (20-60 Hz). |
| `audioBass` | `bass` | 0..1 | Bass band level (60-150 Hz). |
| `audioLowMid` | `lowMid` | 0..1 | Low-mid band level (150-500 Hz). |
| `audioMid` | `midBand` | 0..1 | Mid band level (500-2000 Hz). |
| `audioUpperMid` | `upperMid` | 0..1 | Upper-mid band level (2-6 kHz). |
| `audioHigh` | `high` | 0..1 | High band level (above 6 kHz). |
| `audioOnset` | `onset` | 0..1 | Onset envelope (any instrument). |
| `audioDownbeat` | `downbeat` | 0..1 | Downbeat accent: a decaying pulse on the bar's 1. |
| `audioDeltaPitch` | `deltaPitch` | 0..1 | Melodic activity: how fast the strongest pitch changes (~0 for a held note). |
| `audioKick` | `kick` | 0..1 | Kick-drum envelope (fast attack, short decay). |
| `audioSnare` | `snare` | 0..1 | Snare envelope. |
| `audioHat` | `hat` | 0..1 | Hi-hat / cymbal onset envelope. |
| `audioSpectrum[32]` | -- | 0..1 | Spectrum bands (32, 40 Hz .. 16 kHz on a log scale). |
| `audioDrop` | `drop` | 0..1 | Drop envelope: high after a detected drop, decaying. |
| `audioWave[64]` | -- | -1..1 | The waveform: 64 points of the time signal. |
| `audioBassRel` | `bassRel` | 0..2.5 | Bass now relative to its slow average (1 = as usual). |
| `audioMidRel` | `midRel` | 0..2.5 | Mids now relative to their slow average (1 = as usual). |
| `audioTrebRel` | `trebRel` | 0..2.5 | Treble now relative to its slow average (1 = as usual). |
| `audioKickNext` | `kickNext` | 0..1 | The way to the next kick: rises softly, highest exactly when it comes; its height is how sure it is. |
| `audioSnareNext` | `snareNext` | 0..1 | The way to the next snare: rises softly, highest exactly when it comes; its height is how sure it is. |
| `audioHatNext` | `hatNext` | 0..1 | The way to the next hat: rises softly, highest exactly when it comes; its height is how sure it is. |
| `audioStereoL` (vec3) | -- | 0..1 | Energy of the left channel per band (low, mid, high). |
| `audioStereoR` (vec3) | -- | 0..1 | Energy of the right channel per band (low, mid, high). |
| -- | `mid` | 0..1 | The middle of the spectrum: the mean of lowMid and midBand. |
| -- | `treb` | 0..1 | The top of the spectrum: the mean of upperMid and high. |

**Stufen** -- wechseln in einem Bild: nur hinter einer Blende (V7c):

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `audioFlip` | `flip` | -1 or 1 | Rotation direction, +1 or -1 (flips on strong beats). |
| `audioMelody[96]` | -- | 0..1 | The melody: the tune's note every ~80 ms, a ring of 96 (~7.7 s); 0 = none sounds. |
| `audioMelodyHead` | -- | 0..1 | Head of the audioMelody ring as a position 0..1 (the newest sample just behind it). |
| `sides` (int) | -- | count | Number of mirror sides. |
| `sidesNext` (int) | -- | count | The mirror count fading in while the music changes it (0 mix: unused). |
| `audioSectionId` | -- | -1..7 | Slot of the current song section in the analyzer's fingerprint store (-1: none yet). |
| `audioSectionPrev` | -- | -1..7 | Slot of the previous song section. |
| `audioSectionCount` | -- | count | Number of section changes so far (counts up at every detected change). |
| `audioNoteCount` (int) | -- | 0..24 | So many places of audioNotes have to be looked at; the rest is dark. |

**Vom Programm** -- kein Signal: Texturen, Zustaende der Maschine, einmal gewuerfelte Zahlen:

| Uniform | in Formeln | Werte | Bedeutung |
|---|---|---|---|
| `texSim` (sampler2D) | -- | texture | Reaction-diffusion field (R = A, G = B). |
| `texFluid` (sampler2D) | -- | texture | Dye of the fluid simulation (RGB). |
| `texSmoke3D` (sampler2D) | -- | texture | The 3D smoke simulation: depth slices tiled in a 2D atlas. |
| `texSSM` (sampler2D) | -- | texture | Self-similarity matrix of the recent music (how alike two moments are). |
| `texPhysarum` (sampler2D) | -- | texture | Trail map of the slime mould simulation (R, G = its two species). |
| `texSpectro` (sampler2D) | -- | texture | Spectrogram ring: band energies (x) over time (y). |
| `texDepth0` (sampler2D) | -- | texture | Depth buffer of the current 3D scene (the source of tex0). |
| `texDepth1` (sampler2D) | -- | texture | Depth buffer of the next 3D scene (the source of tex1). |
| `depthValid` (vec2) | -- | 0 or 1 | 1 where texDepth0 (x) and texDepth1 (y) hold a 3D scene's depth, else 0. |
| `nearFar` (vec2) | -- | world units | Near and far clip distances. |
| `tanHalfFov` | -- | constant | Tangent of half the vertical field of view of the 3D scene. |
| `texShadow` (sampler2DShadow) | -- | texture | Shadow map of the key light (depth comparison). |
| `lightM` (mat4) | -- | matrix | Light view-projection matrix (shadow map). |
| `shadowPass` | -- | 0 or 1 | 1 during the shadow map's depth-only pass. |
| `lightDir` (vec3) | -- | unit vector | Direction to the key light (unit length). |
| `shadowTexel` | -- | constant | Size of a shadow-map texel (texture coordinates). |
| `oitPass` | -- | 0 or 1 | Order-independent transparency pass flag. |
| `shadowExtent` | -- | world units | Half size of the area the shadow map covers (world units). |
| `texShadow2` (sampler2DShadow) | -- | texture | Shadow map of the second light. |
| `lightM2` (mat4) | -- | matrix | View-projection matrix of the second light's shadow map. |
| `shadowPass2` | -- | 0 or 1 | 1 during the second light's depth-only shadow pass. |
| `lightDir2` (vec3) | -- | unit vector | Direction to the second light (unit length). |
| `texPrevFrame` (sampler2D) | -- | texture | The last frame, fully composited (feedback). |
| `startSeed` (vec3) | -- | 0..1 | Three random numbers of this activation (seed1 .. seed3 of the formulas): neither the music nor the " "modulation moves them, as they move the knobs. |
| `texPhotoB0` (sampler2D) | -- | texture | The second photo, slot 0: the photo shown before the current one (unit 38). |
| `texPhotoB1` (sampler2D) | -- | texture | The second photo, slot 1: the next one it fades over to (unit 39). |
| `photoLives` | -- | 0 or 1 | 1: the photo is a running picture (a scene in the kaleidoscope, a video); what is measured from it must not set a size. |
| `texPast` (sampler2DArray) | -- | texture | The last seconds of the running picture in a kaleidoscope whose mirrors are late, a picture a layer (unit 57). |
| `pastAt` (vec4) | -- | -- | How they lie in texPast: the newest layer, how far on to the next 0..1, the layers filled (0: none), a step's seconds. |
| `worldAt` (vec4) | -- | -- | How a scene looks at the photo's world drawn for it (PhotoWorlds.frag, LiveChamber): the world and its proportions 0..1, then how many of its own heights the picture shows across and up. |
| `photoBMix` | -- | 0..1 | How far the second photo has faded from slot 0 to slot 1. |
| `photoDepthAmt` (vec2) | -- | 0 or 1 | 1 where the photo in tex0 (x) / tex1 (y) carries a depth map in its alpha channel, else 0. |
| `photoFocus` (vec4) | -- | texture coordinates | Subject centre of the photo in tex0 (xy) and tex1 (zw), texture coordinates. |
| `photoSubject` (vec4) | -- | depth, share | Depth threshold (subject = depth >= it) and confidence of the photo in tex0 (xy), tex1 (zw). |
| `photoDepthWin` (vec2) | -- | window depth | Window depth of the photo's near end (x, depth 1) and far end (y, depth 0), from the host. |
| `depthPhoto` (vec2) | -- | 0 or 1 | 1 where texDepth0 (x) / texDepth1 (y) hold a photo's depth (a 2D scene), else 0. |
| `photoMask` (vec2) | -- | 0..1 | How well depth >= threshold outlines the subject of the photo in tex0 (x) / tex1 (y). |
| `photoWhole` (vec2) | -- | 0 or 1 | 1 where the photo's left or right edge does not cut its subject: tex0 (x) / tex1 (y). |
| `texEndless0` (sampler2D) | -- | texture | The photo in tex0 with its surroundings: a tile of 2 x 2 photos that repeats without a seam. |
| `texEndless1` (sampler2D) | -- | texture | The photo in tex1 with its surroundings. |
| `texEndlessB0` (sampler2D) | -- | texture | The second photo's slot 0 with its surroundings. |
| `texEndlessB1` (sampler2D) | -- | texture | The second photo's slot 1 with its surroundings. |
| `endlessAmt` (vec4) | -- | 0..1 | How much of its tile each photo shows (tex0, tex1, texPhotoB0, texPhotoB1), 0 mirrored at the edge .. 1. |
| `texPartsA` (sampler2D) | -- | texture | The old scene cut into parts (Source/FrameParts.h). |
| `texPartsB` (sampler2D) | -- | texture | The new scene cut into parts (Source/FrameParts.h). |
| -- | `seed1` | 0..1 | A random number of this activation. |
| -- | `seed2` | 0..1 | A second random number of this activation. |
| -- | `seed3` | 0..1 | A third random number of this activation. |

<!-- /AUDIO INPUTS -->

### V7 — Anti-Flimmer: `time` nie mit einem Audiowert multiplizieren

```glsl
float t = time * audioLevel;               // FALSCH - springt bei jeder Änderung
float t = time * 0.4 + audioAdvance * 0.2; // richtig - Rate ist einintegriert
```

`audioAdvance` ist eine bereits integrierte Phase. Absolute Zeit mit einem
schwankenden Faktor zu skalieren lässt die Phase bei jeder Pegeländerung
springen.

### V7b — `time` ist UNBEGRENZT: nie linear in eine Position

```glsl
vec3 ro = vec3(sin(t*0.4)*0.9, t*1.1, cos(t*0.35)*0.9);  // FALSCH - fliegt davon
```

`time` zaehlt Sekunden seit dem **Programmstart** und wird nie
zurueckgesetzt (`m_globaltime += dt`). `audioAdvance` und `audioPhase` sind
genauso Integratoren. Eine **Phase** darf beliebig wachsen -- `sin`, `cos`,
`mod`, `fract` holen sie zurueck. Eine **Position** darf es nicht: die Kamera
schiebt sich sonst aus einer Geometrie, die nur nahe dem Ursprung existiert,
und irgendwann trifft kein Strahl mehr etwas. Gemessen an
`HyperbolicTilingPolyhedralFlight`: Struktur 0.19 bei Uhr 0, **0.0005 bei Uhr
3600** -- nach zwei Minuten Laufzeit tot. Im Screening faellt das nicht auf,
weil dort jede Szene in den ersten Minuten einer Aufnahme gemessen wird.

Zwei richtige Loesungen:

```glsl
uniform float sceneTime;             // Sekunden seit DIESER Aktivierung
vec3 ro = vec3(..., sceneTime * 1.1, ...);          // Flug faengt neu an

float period = 4.0 * crv;                            // oder: Domaene wickeln
q.y = mod(q.y + 0.5*period, period) - 0.5*period;    //   im map()
vec3 ro = vec3(..., mod(t * 1.1, period), ...);      //   und die Kamera mit
```

`sceneTime` passt, wenn eine Solo-Spanne (~45 s) Flug die Geometrie nicht
verlaesst. Ist der Flug wirklich endlos gemeint, muss die Domaene periodisch
werden -- das haelt nebenbei die Koordinaten klein genug fuer `float`.

Pruefen:

```
python Tools/clock_runaway.py                       # Verdachtsliste
python Tools/screen.py --scenes <Name> --time-start 3600   # Befund
```

### V7c — Stetigkeit: Audio nie als STUFE in Bewegung oder Geometrie

```glsl
rot += floor(audioBeat * 3.0) * sector;   // FALSCH - schnappt auf dem Beat
n    = sidesP + floor(audioBeat * 1.9);   // FALSCH - Faltungszahl springt live
rot += audioBeat * 0.35;                  // richtig - Huellkurve, klingt ab
```

Jede Bewegung im Bild muss stetig sein. `audioBeat`, `audioKick`, `audioOnset`,
`audioSwell`, `audioBuildUp` sind Huellkurven: als *Rate* oder *Amplitude*
sind sie sprungfrei, durch `floor`/`step`/`round` werden sie zu Schnitten.
Diskrete Groessen (Faltungszahl, Segmentzahl, Kachelanzahl) werden EINMAL pro
Aktivierung gewuerfelt und dann nicht mehr angefasst. Ein Umschalten des
Bildzustands ist nur dort erlaubt, wo die Musik selbst schneidet (der Drop),
und dann vom Drop-Puls maskiert. Auch ein Zustandswechsel wie "Tempo bekannt /
unbekannt" ist als `smoothstep` zu ueberblenden, nicht als `step`.
Pruefen: `grep -n "floor(audio\|step([0-9.]*, *audio" Scene2D/*.frag`.

### V7d — KEINE Erschuetterungen: der Bildrahmen bewegt sich nur auf langsamen Signalen

```glsl
p -= 0.05 * vec2(sin(audioBarPhase * 6.28), 0.0);   // FALSCH - Kamera schwankt im Takt
float r = length(p) * (1.0 - 0.1 * audioBass);      // FALSCH - Tunnel pumpt mit dem Bass
zoom *= 1.0 - 0.06 * audioBeat;                       // FALSCH - Bild zoomt auf jedem Schlag
float radius = 1.0 + 0.45 * audioStereoL;             // FALSCH - Wand zittert mit der Energie
float dist = camDistP * (1.0 - 0.04 * audioLevel);    // FALSCH - 3D-Kamera zoomt auf jedem Treffer
float dist = camDistP * (1.0 - 0.04 * audioSwell);    // richtig - kommt mit dem Swell naeher
col *= 1.0 + 0.4 * audioKick * exp(-r * 4.0);         // richtig - der Kick ist LICHT
```

Rene leidet unter Gaming-Sickness: jede Bewegung des ganzen Bildes, die nicht
die eigene stetige Fahrt der Szene ist, macht ihn krank. Kameraposition,
Gesamtzoom, Gesamtdrehwinkel, Tunnelradius, Horizont, Wasserstand, Faltzentrum
bewegen sich NUR auf sceneAdvance, sceneTime, sceneProgress oder auf
Sekunden-Huellkurven (audioSwell, audioBuildUp) -- nie auf audioKick, audioBeat,
audioOnset, audioBass, audioLevel, audioStereo/L/R, audioDrop, audioMelodyPitch,
audioBarPhase, audioBeatPhase. Die schnellen Signale treiben LICHT und FARBE
(Helligkeit, Glow, Nahtblitz, Palette) oder einzelne Objekte IM Bild (ein Vogel,
ein Panel), nie den Blickpunkt. Kein Kamera-Schwanken, auch kein kleines.
Pruefen: `grep -n "p -= \|p += \|zoom.*audio\|radius.*audio\|vp\.z.*audio" Scene2D/*.frag Scene3D/*.vert`.

**Drei langsame Baender (seit 03.12.2026): `audioBassSlow`, `audioMidSlow`, `audioHighSlow`** -- die Baender ueber
etwa eine Sekunde, nie schneller als 0,6 je Sekunde (wie der Swell), in Formeln `bassSlow`, `midSlow`, `highSlow`.

```glsl
float bubble_r = 0.28 * ( 1.0 + 0.3 * audioBass );        // FALSCH - die Blase springt mit jedem Basston
float bubble_r = 0.28 * ( 1.0 + 0.3 * audioSwell );       // erlaubt - aber so atmen ALLE Szenen gleich
float bubble_r = 0.28 * ( 1.0 + 0.3 * audioBassSlow );    // richtig - ein DING im Bild auf seinem eigenen Band
float tunnel_r = 1.4 * ( 1.0 + 0.2 * audioBassSlow );     // FALSCH - der Tunnel ist der Bildrahmen: audioSwell
```

- **Dinge IM Bild** (Radius einer Blase, Hoehe von Spitzen, Dicke eines Fadens, Amplitude einer Welle, Groesse eines
  Kerns) nehmen das langsame Band, das zu ihnen passt. Mit dem Swell allein atmeten nach den Runden vom 02./03.12.
  einige hundert Szenen im selben Takt.
- **Der Bildrahmen** (Tunnel- und Schlundradius, Gesamtmassstab eines Musters oder Fraktals, Kuppel, Faltzentrum,
  alles, was die Koordinaten des ganzen Bildes skaliert oder verbiegt) bleibt auf `audioSwell`. Ein langsames Band
  bewegt sich staendig mit der Musik; der Swell nur, wenn sie anschwillt -- und der Rahmen ist Renes Horizont.
- Eine **Wellenzahl oder Frequenz** gehoert auf keines von beiden ueber einen weiten Bereich (Wellenzahl x Ort =
  Phase, V7n).

Der Host selbst hatte eine virtuelle Kamera (Downbeat-Punch, Kick-Shake,
Bar-Schwanken, Gate-Weave, Drop-Rewind, Bass-Schockwelle, Trail-Beat-Warp);
seit 03.09. schaltet der Settings-Schluessel `calmMotion` (Default an) all das
ab. Wer eine Szene auf Erschuetterungen prueft, prueft mit calmMotion=true --
sonst sieht man die Kamera des Hosts, nicht die Szene.  Ausserhalb dieses
Schalters zoomte `Engine/Present.frag` bis 02.12.2026 jedes Bild um bis zu 2,4 %
auf dem Schlag; das Sprung-Screening des Ambient-Presets fand es (und 15
Scene3D-Kameras auf audioLevel), docs/engine-internals.md (77).

### V7e — Umbrueche: eine Phase nur in periodische Funktionen

```glsl
float pulse = exp(-pow((fract(audioBarPhase + 0.1) - 0.15) / 0.18, 2.0)); // FALSCH - 0 -> 0.5 am Umbruch
float pulse = exp(1.56 * (cos(6.2831853 * (audioBarPhase - 0.05)) - 1.0)); // richtig - von Mises, periodisch
float d = abs(fract(audioBeatPhase) - 0.06);                // FALSCH - Abstand springt am Umbruch
float d = abs(fract(audioBeatPhase - 0.06 + 0.5) - 0.5);    // richtig - periodischer Abstand
```

audioBeatPhase, audioBarPhase, audioPhrasePos und jedes `fract()`/`mod()` einer
Uhr springen von 1 auf 0. Was daraus folgt, muss an beiden Enden gleich sein:
sin/cos, ein periodischer Abstand, oder an beiden Enden auf 0 ausgeblendet
(ein Puls, der am Molekuel hochklettert: `* sin(3.14159 * phase)`; Fronten, die
nachruecken: an der Quelle ein-, am letzten Platz ausblenden; Staub, der am
Phrasenende weggeweht ist: bei phrasePos 1 ganz weg). Eine Zoom-Schleife
(`m = floor(zoom / B)`) ist nur nahtlos, wenn der Umbruch das Muster exakt auf
sich selbst abbildet -- auch Farben, die an einer Zaehlnummer haengen, und eine
Fotoschicht in den umgebrochenen Koordinaten (PhyllotaxisZoom drehte bis
02.12.2026 bei jedem Umbruch falsch herum). Ein Ringpuffer, den ein Shader
liest, gleitet (Kopf mit Bruchteil, 1,5 Eintraege Nachlauf), statt um ein Feld
zu springen. Objekte, die aus einem Pool ersetzt werden, blenden vorher aus
(TextureInkClouds3D). Pruefen: `python Tools/jump_screen.py <Preset>`.

### V7f — Ringe, Fotopunkte und Nullvektoren

```glsl
float m = audioMelody[(hi + 96 - j) % 96];          // FALSCH - j = 0 ist der Schreibkopf, die AELTESTE Note
float m = audioMelody[(hi + 95 - j) % 96];          // richtig - j = 0 ist die neueste
float w = (48.0 - float(j)) * step(0.001, m);       // FALSCH - die neueste Note kommt mit vollem Gewicht
float a = float(j) + audioMelodyPhase;              // richtig - stetiges Alter,
float w = smoothstep(0.0, 2.0, a) * (48.0 - a);     //   an beiden Enden 0
vec3 pc = img(pointOnCircle);                       // FALSCH - Palette aus voller Aufloesung
vec3 pc = imgLod(pointOnCircle, 4.0);               // richtig - Mip 4: 97 % der Farbkraft, 1/11 der Spruenge
x += normalize(v + 1e-4) * h;                       // FALSCH - steht v still, kippt die Richtung auf 45 Grad
x += v / max(length(v), 1e-6) * h;                  // richtig
```

Der Melodie-Ring (audioMelody, ein Eintrag alle 80 ms) wird nur mit
audioMelodyPhase gelesen: Alter = ganze Schritte + Phase, Mittelwerte mit
Gewichten, die an beiden Enden auf 0 gehen, gescrollte Spuren mit einer
Einblendung je Segment nach dessen eigenem Alter (`k0 + ph`), Sterne/Perlen
mit `smoothstep(0, 1, k + ph)`. Ohne Phase rueckt alles alle 80 ms um einen
Eintrag (16 Szenen bis 02.12.2026). Ein einzelner Fotopunkt, der mit der
Tonart wandert (imgPalette), liest eine grobe Mip-Stufe -- in voller
Aufloesung blitzt die Palette bei jeder feinen Linie, die er kreuzt. Eine
Auswahl nach der Tonart (welcher Stern, welches Intervall) blendet zwischen
den Nachbarn statt zu waehlen (Harmonograph).
Eine Zufallsauswahl, die auf `floor(Uhr * Rate)` neu gewuerfelt wird (Funken,
Ausbrueche, Glitch-Baender), blendet ueber das Intervall zur naechsten ueber:
`mix(step(s, hash(n)), step(s, hash(n + 1.0)), smoothstep(0, 1, fract(Uhr * Rate)))`
-- 30 Szenen schalteten bis 02.12.2026 in einem Bild um. Eine Kamera fliegt nie
durch die Geometrie ihrer Szene (die 2D-Fassung von DeepSpaceArmada bis 22.12.2026 flog alle 60 Einheiten durch
einen Rumpf: sekundenlang flackerndes Grau), und eine Kamera, die um ihr Motiv
kreist, dreht Ort UND Blick (QuaternionicJulia4DFlight drehte nur den Blick und
sah die halbe Zeit ins Leere). Ein gebackenes oder schrittweises Feld
(texBake, //@state) zeigt Zwischenstaende: jedes Bild backen bzw.
`mix(texStatePrev, texState, stateFrac)`. Ein Endlos-Zoom aus Ebenen
(`mod(zoom, 1)`, Ebene k wird beim Umbruch zu Ebene k - 1) gibt jeder Ebene
Drehung, Farbe und Muster nach ihrer ABSOLUTEN Nummer `k + floor(zoom)` und
blendet die aeusserste genau bis zur Umbruchgrenze aus -- nach `k` allein
sprangen alle Ebenen bei jedem Umbruch (RecursiveTesseractZoomAbyss,
HyperbolicPenroseZoomAbyss, NestedMandalaInfiniteDive). Was ueber eine
Strecke laeuft und wieder von vorn beginnt (`fract(t) * 3 - 1.5`: ein Strahl,
eine Welle, eine Kamerafahrt), blendet an beiden Enden aus. Feine Muster aus
`log(r)` oder Gradienten-Quotienten werden zur Mitte bzw. in flachen Stellen
beliebig dicht: per `fwidth` zum Mittelwert ausblenden, sonst flackern sie.
Pruefen: `python Tools/jump_screen.py <Preset>` -- die Spalte steps (J)
findet regelmaessiges Stufen, das der Sprungzaehler uebersieht.

### V7g — Identitaet ueber einen Umlauf, Zaehlen ohne Saegezahn

```glsl
float sh = rhyBar() * 8.0; float per = floor((p.x / W + sh) / 8.0);
float sid = per * 7.0 + float(k);                   // FALSCH - am Taktstrich springt sh um 8, per um 1: alles neu
float sid = float(k);                               // richtig - die Identitaet haengt nicht an der Periode
crystal(cyc - 1.0, ..., turn + 1.0)                 // FALSCH - der fertige Kristall dreht sich beim Umlauf
crystal(cyc - 1.0, ..., turn + mod(cyc - 1.0, 6.0)) // richtig - jeder Kristall behaelt seine eigene Drehung
smoothstep(jj - 0.5, jj + 0.5, barPos)              // FALSCH - fuellt bis zum Taktstrich, leert alles auf einmal
float dc = mod(barPos - (jj + 0.5) + nb, nb);       // richtig - Schlaege seit dem Durchgang, Licht an
                                                    //   beiden Enden 0 (MeterLab, 02.12.2026)
float bf = 3.0 + 5.0 * rhyPhrase();                 // FALSCH - springt am Phrasenende von 8 auf 3
float bf = 3.0 + 5.0 * (1.0 - abs(2.0 * rhyPhrase() - 1.0)); // richtig - hin und zurueck
```

Was ein Objekt ist (sein Fotoausschnitt, seine Drehung, sein Zufallswert),
haengt an seiner eigenen Nummer, nie an der Nummer der Periode, in der es
gerade steht: beim Umlauf einer Phase (Takt, Phrase, Wachstumszyklus) rueckt
jedes Objekt in die naechste Periode und darf dabei nichts aendern
(TresilloStripes, DLAGlowCrystal3D, 02.12.2026). Ein Zaehler, der eine
Phase anzeigt (welcher Schlag leuchtet, wie weit gefuellt), rechnet mit der
Zeit seit dem Durchgang und ist an beiden Enden 0; was er beleuchtet,
steigt ueber mindestens einen Schlag (eine Spirale aus fuenf Armen: ein
Fuenftel des Bildes). Eine Auswahl, die auf `floor(Uhr * Rate)` wechselt
(ein Operator, ein Stil), blendet die letzten Sekunden ueber.
Ein Wert, der in eine Funktion ohne Rueckgabe geht und dort in Globals
schreibt (labActs), wird seit `#modscan 6` von der Modulations-Pruefung
verfolgt; vorher galt er als frei, und die Modulation bewegte den Seed
jedes Labors.

### V7h — Der naechste Schritt geht ueber eine Ganzzahl

```glsl
float k = floor( clock );
mix( pick( k ), pick( k + 1.0 ), fract( clock ) )            // FALSCH, wenn pick() k skaliert UND addiert:
float pick( float k ) { return hash( k * 1.7 + seed ); }     //   der Compiler zieht das + 1.0 in k * 1.7 + seed,
                                                             //   das letzte Bit weicht ab, der Hash ist chaotisch
float k1 = float( int( k ) + 1 );                            // richtig - ueber eine Ganzzahl kann er nichts falten
mix( pick( k ), pick( k1 ), fract( clock ) )
```

Eine Ueberblendung zum naechsten Zufallswert verlaesst sich darauf, dass
`pick( k + 1.0 )` der Wert ist, den `pick( k )` einen Schritt spaeter hat.
Auf der GPU stimmt das nur fuer die schlichten Formen (`hash( k + 1.0 )`,
`hash( vec2( k + 1.0, id ) )`: 0 % Abweichung). Wo der Schritt in einer
Summe skaliert wird (`k * 1.7 + seed`), wichen 29 % der Uebergaben ab,
bei `n * 12.9898 + c` im Hash 1 % (`python Tools/next_hash_probe.py`
misst es mit dem Editor). Folge: Das Bild springt in dem Bild, in dem die
Ueberblendung endet -- jedes Labor tat das (damals labWalk: Variante in 23 %,
Klasse in 2 % der Wechsel), dazu der eigene Gang der Kettenlabore und
einer Weichen-Szene (02.12.2026). `python Tools/check_next_step.py`
(CI) meldet jeden neuen Fall; Aufrufe, die keine Uebergabe sind (eine
stetige Funktion, eine Kennung), stehen dort in KNOWN mit Begruendung.

### V7h2 — Eine Gitterecke ist eine Ganzzahl

```glsl
vec3 i = floor( x );
hash13( i ), hash13( i + vec3( 1.0, 0.0, 0.0 ) )             // FALSCH bei hash13 = fract( p * 0.3183 + vec3( 0.71, .. ) ) ..:
                                                             //   die Nachbarzelle liest dieselbe Ecke als hash13( i )
ivec3 i = ivec3( floor( x ) );
hash13( vec3( i ) ), hash13( vec3( i + ivec3( 1, 0, 0 ) ) )  // richtig - dieselbe Zahl aus jeder Zelle
```

Dieselbe Falle wie V7h, nur im Raum: der Compiler faltet das `+ 1.0` in die
Summe des Hashs, das letzte Bit weicht ab, und das Rauschen hat an 0,7 % seiner
Zellwaende eine Stufe -- eine Scherbe mit geraden Kanten in einer weichen Wolke,
und ein Sprung, wenn das Muster zieht (22.12.2026, 50 Shader). Ein zweiter
Weg in denselben Fehler: `floor( ecke + rest )`, der Rest rundet an der Wand auf
(EarthriseLunar, 42 % der Waende). `python Tools/noise_wall_probe.py` misst jede
Rauschfunktion des Baums auf der GPU, `Tools/check_next_step.py` (CI) findet die
Form im Text.

### V7i — Was erst die Show zeigt: Fotoplaetze, Ebenenzahl, Taktring

```glsl
vec3 fabric = texture( tex0, uv ).rgb;                 // FALSCH - das Foto springt am Ende seiner Ueberblendung
vec3 fabric = img( uv );                               // richtig - beide Plaetze, mit interpolation gemischt

if ( float( k ) >= depth ) break;                      // FALSCH, wenn depth an einem Audiowert haengt:
                                                       //   die ganze Ebene kommt und geht in einem Bild
float w = clamp( depth - float( k ), 0.0, 1.0 );       // richtig - die tiefste Ebene blendet ein:
if ( w <= 0.0 ) break;                                 //   ihr Riss waechst mit w, ihre Farbe mischt vom Elternfeld

float ring = exp( -abs( r - audioBeatPhase * 1.35 ) * 22.0 ) * audioKick;   // FALSCH - steht aussen und im
                                                                            //   naechsten Bild in der Mitte
ring *= 1.0 - smoothstep( 0.55, 0.92, audioBeatPhase );                     // richtig - am Umbruch ist er weg
```

Drei Formen, die der Pruefstand (25 s je Szene, `Tools/jump_screen.py`) fast nie
trifft und die erst eine laufende Show zeigt (`Tools/fade_screen.py <Preset>`,
02.12.2026):

- **Foto nur aus tex0.** Die Fotos wechseln per Ueberblendung; an ihrem Ende
  tauschen die beiden Plaetze in EINEM Bild (tex0 ist dann das neue Foto,
  `interpolation` wieder 1). Wer die Mischung liest, merkt davon nichts; wer
  tex0 allein liest, zeigt bis zum letzten Bild das alte Foto und im naechsten
  das neue. 15 Szenen taten das (ClothDrape mitten in einer Szenenblende).
  `python Tools/check_photo_fade.py` (CI) meldet jede Funktion, die tex0
  abtastet und tex1 nicht nennt.
- **Eine Anzahl aus einem Audiowert.** Unterteilungstiefe, Fensterzahl,
  Iterationen: als ganze Zahl springt bei jeder Schwelle das ganze Bild
  (SubstrateCracks bei Klangbreite 1/3, ChairTilingZoom mit dem Swell,
  FareyIdealTriangles, NestedWindowParallaxStack). Die letzte Ebene bekommt ein
  Gewicht `w = clamp( depth - k, 0, 1 )`: der Zustand davor wird gemerkt und
  das Ergebnis mit `w` gemischt. Ein Zaehler, der zurueckspringt (3 + mod( n, 4 )),
  laeuft als Dreieck hin und zurueck (MagneticPendulumBasins).
- **Ein Ring auf der Taktphase** ist V7e: am Umbruch muss er weg sein.
  `python Tools/check_phase_bumps.py` (CI) sucht die Form `exp( ... Phase ... )`
  ohne Fenster auf der Phase.

**Die beiden Bilder einer einblendenden Ebene kommen aus EINER Funktion**
(03.12.2026). Die Modulation (ShaderModScan) bewegt jede Zahl im Quelltext
einzeln. Steht dieselbe Formel zweimal da -- einmal fuer den Zustand vor der
Ebene, einmal danach --, wird nur eine Kopie moduliert: die beiden Bilder
unterscheiden sich um den Modulationsbetrag, und bei jedem Ebenenwechsel
springt das Bild (ChairTilingZoom: das ganze Bild 18 % heller in einem Bild;
FareyIdealTriangles: drei Spruenge in 21 s). Also `vec3 shown( Zustand )`
schreiben und zweimal aufrufen. Dasselbe gilt ueberall, wo zwei Ausdruecke
gleich sein MUESSEN.

**Die Foto-Tiefe ist die gewichtete Summe**, nicht geteilt durch die Summe der
Gewichte: `w0 * a0 + w1 * a1` mit `w0 = interpolation * photoDepthAmt.x`.
Geteilt stand ein Foto mit Karte vom ersten Bild der Ueberblendung an in
voller Tiefe im Bild, wenn das alte keine Karte hatte (47 Szenen und Labore,
ChainLab2D in der Show).

### V7j — Zoom-Schleifen: was am Umbruch gleich bleiben muss

```glsl
float m = floor( zoom / L ), zf = zoom - m * L;      // Ebene k laeuft -1 .. 2, am Umbruch wird aus k -> k - 1
float rate = 0.25 * pow( 2.2, -float( k ) );         // FALSCH - die Rate haengt am relativen k und multipliziert
float turn = sceneAdvance * rate;                    //   die ganze Uhr: am Umbruch steht alles woanders
float rate = 0.25 * ( 0.5 + 1.2 * hash11( m + float( k ) ) );   // richtig - an der ABSOLUTEN Ebene m + k

glow += ring * scale;                                // FALSCH - scale = exp( -k * L ) springt am Umbruch um e^L
glow += ring * scale * exp( zf - 0.5 * L );          // richtig - die Groesse AM BILDSCHIRM ist stetig
```

Eine endlose Fahrt zeichnet die Ebenen k = -1 .. 2 um die laufende Ebene m;
am Umbruch von `zf` wird aus Ebene k die Ebene k - 1. Stetig ist das nur,
wenn fuer DIESELBE Ebene vorher und nachher dasselbe herauskommt:

- Nichts haengt am relativen k, was sich nicht mit `zf` zu einer Groesse am
  Bildschirm ergaenzt: keine Rate mal Uhr (PowersOfTenZoom), keine Helligkeit
  (GravityLensingZoom: jede Linse leuchtete ab dem Umbruch fuenfmal so hell).
- Was die Summe abschneidet, traegt am Rand nichts mehr bei: die aeusserste
  Ebene blendet aus, die innerste ein (`smoothstep` ueber den stetigen Index
  `k - zf / L`). Eine Punktmasse lenkt alles ab, wie fern sie auch ist -- die
  wegfallende Linse verschob das ganze Bild.
- Ein Deckel ueber der abgeschnittenen Mitte hat EINE Groesse (nicht `exp( -zf )`).
- Farben haengen an etwas, das die Abbildung der Fahrt erhaelt: an der
  absoluten Ebene `m + k`, oder -- wo die Fahrt eine Moebius-Abbildung ist
  (FordCirclesCascade) -- an einer Invariante ihrer Bahn, nicht an p / q.

Der Pruefstand zeigt eine Szene 25 s; ein Umbruch alle 46 s faellt dort oefter
aus dem Fenster als hinein. `python Tools/long_bench.py Long --scenes Name`
laesst die Szene 78 s allein laufen (drei Soli ohne Blende) und misst den
ganzen Clip.

Fuer Overlays (`FX/`): Wer die Tiefe liest, zeichnet seinen Effekt EINMAL JE
SZENE (texDepth0 mit depthValid.x, texDepth1 mit depthValid.y) und mischt beide
mit `interpolation` -- die Engine gibt Tiefen-Overlays waehrend einer
Szenenblende deren Gewicht (sonst 1.0). Nur texDepth0 zu lesen heisst: die
Kontur der alten Szene steht bis zum letzten Bild der Blende voll im Bild.

### V7k — Was die ruhige Messung fand (03.12.2026)

```glsl
float before = mod( k + 2.0, 3.0 );                        // FALSCH - "der Abschnitt davor" ist nicht die Nummer - 1
float before = mod( max( audioSectionPrev, 0.0 ), 3.0 );   // richtig - die Engine sagt, welcher es war
float m = smoothstep( 0.0, 4.0, audioSectionAge );         // (ohne Sonderfall fuer Nummer 0: Platz 0 kehrt wieder)

float rs = 0.28 * ( 1.0 + 0.3 * audioSubBass );            // FALSCH - der Linsenradius IST der Bildrahmen
float rs = 0.28 * ( 1.0 + 0.3 * audioSwell );              // richtig

float gate = smoothstep( 0.55, 0.8, audioKick );           // FALSCH - oeffnet in EINEM Bild des Huellkurvenanstiegs
float gate = smoothstep( 0.2, 0.9, audioKick );            // richtig - ueber den ganzen Anstieg (0,14 s)

float h = satOf( ph ) > 0.2 ? hueOf( ph ) : hueP * 0.159;  // FALSCH - kippt, wenn eine Fotoblende die Schwelle kreuzt
vec3  c = mix( hsv( hueP * 0.159 ), hsv( hueOf( ph ) ), smoothstep( 0.12, 0.28, satOf( ph ) ) );   // richtig: FARBEN mischen
```

- **`audioSectionId` ist ein Speicherplatz** (0..7, wiederverwendet), keine Zaehlung. Wer zwischen "vorher" und
  "jetzt" ueberblendet, nimmt `audioSectionPrev` -- 13 Szenen rechneten Nummer - 1 und standen beim Wechsel ein
  Bild lang im falschen Muster (GirihStrapwork). Zaehlen will: `audioSectionCount`.
- **Der Bildrahmen sind auch Radien, Verzerrungen und Hoehen ganzer Flaechen**: Linsen- und Tunnelradius, die
  Verzerrung eines ganzen Felds, die Hoehe eines Meers, der Radius einer Kuppel, der Gesamt-Zoom, der Wind aller
  Flocken. Sie gehen auf `audioSwell`, nie auf Bandpegel, Kick, Beat, Onset oder Level (V7d). `shake_scan.py` kennt
  nur bestimmte Namen -- ein `rs`, `warp`, `amp`, `R` sieht er nicht; nach dem Schreiben selbst lesen: an welcher
  Zahl haengt jeder Audiowert? Einzelne Objekte (eine Blase, ein Band, ein Funke) duerfen reagieren.
- **Die Bandpegel** (`audioSubBass` .. `audioHigh`, `audio*Rel`) haben die Ballistik des Spektrums: Anstieg 7/s
  in ruhigen Presets, 22/s in den anderen, Abfall 3,2/s. Bis 03.12.2026 kamen sie roh (14..45 ms auf, 80 ms ab):
  zwischen zwei Hi-Hats fiel ein Pegel weg und kam wieder -- ein Bild hell, das naechste dunkel.
- **Die Trommeln** (`audioKick`, `audioSnare`, `audioHat`, `audioBeat`, `audioOnset`, `audioDownbeat`) bekommen die
  Shader durch eine weitere Glaettungsstufe von 50 ms (`AudioFeatures::kickVis`): die Huellkurve steigt und faellt
  mit 6..8/s, ein kurzer Schlag war ein Dreieck von 2..4 Bildern, und seine Spitze stand ueber beiden Nachbarbildern.
  Jetzt ist die Spitze rund, zwei Bilder spaeter und ein Fuenftel niedriger. Trotzdem: `( 1.0 + 3.0 * audioKick )`
  auf einer bildfuellenden Flaeche ist ein Helligkeitssprung; ueblich sind 0,3..0,8. Ein Licht, das in JEDER
  ueberlagerten Schicht multipliziert wird, potenziert sich (FrankenthalerSoakStain).
- **Ein Umbruch liegt ausser Sicht**: eine Reihe, die sich wiederholt, bricht HINTER dem Auge um (sonst: sechs
  Einheiten davor verschwand sie in einem Bild); eine Flugschleife zeichnet den naechsten Durchgang schon vor
  ihrem Ende und blendet (QuantumWormholeFlythrough, `flightView()` zweimal); ein Ring auf `fract( time * r )` ist
  vor dem Umbruch aus (`smoothstep`-Fenster ueber die Phase, wie bei den Taktringen).
- **Ein Ereignis braucht Zeit**: was in einem Zustandspass eingespeist wird, kommt als Hoecker ueber die Dauer
  (`1 - cos`), nicht mit voller Rate ab dem ersten Bild (SchroedingerPhotoPotential: ein heller Punkt im ersten
  Bild); eine Richtung, die das ganze Bild fuehrt, folgt einer Melodie ueber eine Sekunde (MelodyGeodesics).

Messen: `python Tools/jump_screen.py <Name> --calm --scenes @liste` (Pruefstand mit dem Audio eines ruhigen
Presets) und `python Tools/long_bench.py <Name> --calm --scenes A,B` (jede Szene 78 s allein). Beide sind
Stichproben an einer Musikstelle -- ein Muster, das man gefunden hat, sucht man danach im QUELLTEXT aller Szenen.

### V7l — Was der lebhafte Pruefstand fand (03.12.2026)

```glsl
float burst = pow( 1.0 - audioBeatPhase, 2.2 );                    // FALSCH - steht zu Beginn jedes Schlags ganz oben
float burst = 0.5 - 0.5 * cos( 6.2831853 * ( 0.08 * time + 0.25 * audioAdvance ) );   // richtig - eigene ruhige Uhr

float dive = mod( t * 0.6, 2.0 );                                   // FALSCH - setzt das Auge am Ende zurueck
float dive = 1.0 - cos( 3.14159265 * t * 0.3 );                     // richtig - hinein und wieder hinaus

float n = floor( nf ); float fr = fract( nf + 0.3 * adv );          // FALSCH - Anzahl n+1 -> n beim Umbruch von fr
float g = mix( cos( ph + n * th ), cos( ph + ( n + 1.0 ) * th ), fr );   // richtig - zwei ganze Muster MISCHEN

float x = r * x * ( 1.0 - x );                                      // Logistik-Abbildung im Zustandspass:
// bei r > 3 wechselt sie JEDEN Schritt zwischen zwei Werten - zeigen: den Mittelwert ueber einige Schritte
```

- **Eine Phase, die umbricht, zeigt man nur periodisch**: `sin( 2 pi phase )`, ein Fenster, das an beiden Enden
  null ist, oder gar nicht. `pow( 1 - audioBeatPhase, k )`, `fract( audioBarPhase * n )` als Zaehlung oder
  `mod( t, T )` als Ort springen bei jedem Umbruch (GenevaWheelField, MirrorShatterExplosion, PhraseClockRosette,
  MargolusBilliardGas, SierpinskiOctahedronAbyss).
- **Was im Takt der Phrase neu entsteht, kommt aus dem Nichts**: ein Blitzkanal, ein Ring, ein Abschnitt steht im
  ersten Bild der Phrase nicht schon in vollem Licht (SteppedLeaderRace, RubatoStretchTunnel); was am Auge
  abgeschnitten wird, ist vorher ausgeblendet.
- **Eine Bewegung, die Lautstaerke mal Zeit ist**, springt mit dem Pegel (V7d, `audio-reactive-phase`): FeatherStorm
  multiplizierte den ganzen Vorschub mit dem Pegel. Vorschub ist `audioAdvance`.
- **Haelften, die sich das Licht uebergeben**, tun es als Sinus, nicht als `smoothstep` um den Nulldurchgang
  (KotekanInterlockLattice: die Haelfte aller Zellen in einer Sekunde).
- **Die Tonklassen** (`audioChroma[12]`) kommen durch eine Stufe von 0,2 s (`AudioFeatures::chromaVis`), der
  Drop (`audioDrop`) durch die 50-ms-Stufe der Trommeln. Ein Segment je Tonklasse nach seinem Anteil am staerksten
  flackerte, wenn zwei Anteile die Plaetze tauschten (ChromaKaleidoscope).

### V7m — Was beim Lesen der Reste herauskam (03.12.2026, vormittags)

```glsl
vec3 star = textureLod( tex0, uv, 0.0 ).rgb;                 // FALSCH - nur ein Fotoplatz: am Ende der Fotoblende ein Sprung
vec3 star = imgLod( uv, 0.0 );                               // richtig - immer die Ueberblendung aus tex0 UND tex1

float band_f = mod( float( b ) * 3.0, 32.0 );                // FALSCH - b ist der PLATZ in einer Reihe, die vorbeizieht
float band_f = mod( ( float( b ) + floor( travel / bay ) ) * 3.0, 32.0 );   // richtig - die eigene Nummer des Jochs

float sw = ( n == int( floor( nf ) ) ) ? 1.0 : cp;           // FALSCH - Gewicht springt, wenn nf eine ganze Zahl passiert
float sw = mix( 1.0, cp, clamp( nf - float( n ), 0.0, 1.0 ) );              // richtig

bool vert = ( hi.x - lo.x ) * asp >= ( hi.y - lo.y );        // FALSCH - Entscheidung an einer wandernden Form
bool vert = even.x >= even.y;                                // richtig - an der festen Sollform der Ebene

float swing = cos( cyc * w + ph ) * exp( -cyc * k );         // FALSCH - "angestossen" steht im ersten Bild ganz aussen
float swing = sin( cyc * w ) * exp( -cyc * k ) * ( 1.0 - smoothstep( 0.8, 1.0, cyc ) );   // richtig - startet in Ruhe

if ( n.y < -0.5 ) col += glow;                               // FALSCH - Schwelle auf einer DREHENDEN Normalen
col += glow * smoothstep( -0.3, -0.7, n.y );                 // richtig
```

- **Jede Szene liest das Foto aus beiden Plaetzen**; wer nur `tex0` deklariert, springt am Ende jeder Fotoblende
  (acht Szenen, EventHorizon). `check_photo_fade.py` meldet das jetzt auch, wenn `tex1` gar nicht deklariert ist.
- **Was in einer Reihe vorbeizieht, behaelt seine Nummer**: Band, Farbe, Zufallswahl haengen an
  `platz + floor( weg / abstand )`, nie am Platz allein (GlassNaveFlight: alle Scheiben wechselten die Farbe, wenn
  ein Joch das Auge passierte; an einer Haengebruecke wurden die Lampen neu gewuerfelt). Das fernste Element
  waechst aus dem Nichts.
- **Das Auge fliegt durch freie Kanaele, nicht durch Material**: im Gyroid entlang ( pi/2, 0, z ), im Strebengitter
  auf den Zellgrenzen. Eine schraege Gerade durch ein periodisches Gebilde trifft immer irgendwann eine Wand
  (GlassGyroidRefraction, TextureCrystalLatticeFlight, MandelboxHyperCube, SierpinskiOctahedron). Was von HINTEN
  am Auge vorbeifliegt, ist dort nichts und waechst erst davor (Assembly).
- **Zwei Flaechen, die fast parallel durcheinander gehen**, tauschen in einem Bild die Sichtbarkeit: Haelften einer
  Flaeche behalten ihre Seite (CalabiYauSix: `r2 * cos( phase / 2 )` -> `r2 * ( 0.65 + 0.35 * cos( .. ) )`).
- **Ein Automat mit vielen Schritten je Bild zeigt gemittelte Zustaende** (SandpileIdentityMandala: 32 Schritte je
  Bild, jede Zelle jedes Bild eine andere Hoehe -> Hoehe ueber eine Fuenftelsekunde im Zustand mitteln).
- **Ein langes Liniensegment verteilt sein Licht** ( `* L0 / max( len, L0 )` ): schnelle Teilchen zeichneten sonst
  Striche in voller Helligkeit quer durchs Bild (AttractorLightRibbons beim Abschnittswechsel).
- **Ein Spektralband auf grosser Flaeche** hebt das Bild in ein, zwei Bildern: Hub hoechstens etwa 1 : 3
  (`0.35 + 0.85 * e` statt `0.15 + 1.2 * e`), wenn die beleuchtete Flaeche gross ist (RibbedGlassLightOrgan).

Pruefwerkzeug fuer V7c/V7d/V8e: `python Tools/shake_scan.py` (ganzer Katalog) oder `--files a.frag b.vert` (vor dem Commit). Kategorien FRAME/SHAKE/HULL/STEP/PIXEL; jeden Treffer lesen.

### V7n — Was der ganze Katalog mit der Spalte `flat` zeigte (03.12.2026, nachmittags)

```glsl
float bubble_phase = dx * f + t;                             // FALSCH - dx = p.x - strahl_ort, der Ort faengt neu an
float bubble_phase = p.x * f + t;                            // richtig - Phase entlang des Bildes

z.x += t * 0.2;                                              // FALSCH - gleiche Fahrt in jeder Zoomtiefe (80x: 3 Bildbreiten/s)
z.x += 1.667 * ( c + 0.2122 * sin( 6.2832 * c ) + 0.0265 * sin( 12.566 * c ) );   // richtig - schnell weit, ruhig tief

float l0 = luma( imgLod( uv0, float( d ) * 0.6 ) );          // FALSCH - Punktprobe entscheidet ueber eine Viertelbild-Zelle
float l0 = luma( imgLod( uv0, max( float( d ) * 0.6, photoMip + log2( 0.2 / n ) ) ) );   // richtig - Mittel der Zellflaeche

if ( iter_count == 0.0 ) iter_count = 24.0;                  // FALSCH - die Modulation verschiebt die 24.0, ...
if ( iter_count >= 23.5 ) glow *= 0.15;                      //          ... das ganze Innere kippt in einem Bild
if ( !escaped ) glow *= 0.15;                                // richtig - ein Flag sagt, was innen ist

float c = caustic( q, T * 0.5 * ( 1.0 + 0.6 * bass ) );      // FALSCH - Uhr (30 s) MAL Bass: die Phase springt
float c = caustic( q, T * 0.5 );                             // richtig - die Musik schiebt ueber sceneAdvance in T

float run = 3.0 + floor( 6.0 * audioSwell );                 // FALSCH - alle Fadengruppen neu, wenn der Swell 1/6 kreuzt
float rs = 6.0 * audioSwell, wr = smoothstep( 0.0, 1.0, fract( rs ) );
vec3  c = mix( thread( i, 3.0 + floor( rs ) ), thread( i, 4.0 + floor( rs ) ), wr );     // richtig
```

- **Was am Ort eines Dings haengt, das neu anfaengt, springt mit ihm** (CherenkovRadiationWakefield: Blasen in Phase
  mit dem Strahl, der alle 8 s von vorn kommt). Phase am Bild festmachen, nicht am wandernden Ort.
- **Eine Fahrt in einem Zoom laeuft in Bildeinheiten**, nicht in Fraktaleinheiten: bei 80-facher Tiefe ist 0.2/s eine
  Raserei, das Motiv verschwindet und das Bild wird flach (CollatzFractalTreeAbyss).
- **Grosse Zellen entscheiden und faerben nach ihrer Flaeche**: eine Punktprobe des Fotos bei LOD 0 fuer eine
  Viertelbild-Zelle springt, sobald etwas den Ausschnitt verschiebt -- auch die Modulation (ContrastQuadtreeBloom).
- **Ein Literal als ganzer Wert einer Region** (`x = 24.0;` neben `x = f( i );`) ist eine Schwelle fuer die ganze
  Region; der Modulations-Scanner behandelt es seit `#modscan 9` als Schalter, besser fragt die Szene ein Flag.
- **Kein Produkt aus Uhr und schnellem Audio** -- auch nicht versteckt als `T * k * ( 1 + a * bass )`
  (NeonPoolNight). Die Musik gehoert in eine integrierte Uhr (sceneAdvance, audioPhase).
- **Alle Ringe in einer Phase pulsieren das ganze Bild**: Ebenen gegeneinander versetzen, Phase nach aussen laufen
  lassen (FractalBloom: das Licht fiel alle 2,8 s auf ein Zehntel).
- **Ein "Mitten"-Licht gehoert in die Mitte** (`* exp( -dot( uv, uv ) * k )`): ueber das ganze Bild gelegt und
  geclampt wird das Bild eine Farbe (HyperbolicPenroseZoomAbyss).
- **Ein Strahl, der durch Waende fliegt, braucht Glas am Auge** (HyperbolicKaleidoRoom, wie FlatTorusUnfold): die
  Deckkraft einer Flaeche waechst ueber die erste halbe Einheit, der Strahl laeuft hindurch weiter.
- **Das nahe Ende einer Roehre geht vor dem Schnitt auf null** (WormholeMirrorWeave: `smoothstep( 0.6, 3.0, z )`),
  nicht nur das ferne -- und der Kick beleuchtet nicht vorzugsweise das Naechste.
- **Richtung eines fast verschwindenden Vektors** (`atan( vel.y, vel.x )` mit |vel| -> 0) dreht in wenigen Bildern um:
  mit `smoothstep( 0.05, 0.25, length( vel ) )` gewichten (BogoliubovShockFronts).
- **Kontrollparameter einer Simulation am Swell**, nicht am Bass: dreissig Schritte je Bild verstaerken jeden Ton zu
  einem neuen Muster (WilliamsDomainsElectroconvection).
- **Trommellicht hoechstens 40 % -- in jeder Schreibweise.** Der Durchgang vom Vormittag fand `( 1.0 + 3.0 * audioKick )`,
  aber weder `( 1.0 + audioKick * 3.0 )` (62 Stellen) noch die Verstaerkung des ganzen Bildes
  `col *= 1.0 + 0.5 * audioBeat + 0.3 * audioOnset;` bzw. `col *= 1.0 + 0.9 * audioDrop;` (24 Szenen). Vor einer
  Massenaenderung per Suchmuster alle Schreibweisen zaehlen (Faktor davor/danach, Summe mehrerer Trommeln, `*=`).
- **Geometrie haengt am Swell, auch nicht an Flachheit oder Rolloff**: beide aendern sich mit jedem neuen Klang
  (NebulaCloud, SnowDrift: alle Partikel wanderten). Und auch am Swell keine **Wellenzahl ueber einen weiten
  Bereich** -- Wellenzahl mal Ort ist eine Phase, das ganze Muster laeuft, solange der Swell sich bewegt
  (BogoliubovShockFronts: Bereich 1.25..2.65 -> 1.55..1.85).
- **Ein Zoom endet, wo das Detail endet** (KaleidoscopicLichtenbergZoom: 8 Faltungen x 1.45 = 19,5-fach, gezoomt
  wurde 148-fach -> sekundenlang ein leeres graues Bild). **Ein Zoom-Knopf ist eine Brennweite, kein Abstand**, wenn
  der Abstand das Auge ins Objekt bringen kann (MandelbulbHyperRealm).
- **Was der Host bei Drop und Musikstopp tut, sieht jede Szene**: der Stopp dimmt um ein Viertel (jetzt 0,4 s ab,
  0,25 s auf), der Drop blendet das Bild von vor 1,4 s als Rueckblende ein (jetzt ueber ~0,3 s). Ein Sprung genau
  an einer `DROP`- oder `BREAK`-Zeile des Logs ist erst dort zu suchen, nicht im Shader.
- **Unerklaerte Funde im eigenen Abschnitt nachstellen**: `jump_screen.py <Name> --keep --scenes @liste` mit genau
  den 30 Szenen des Abschnitts trifft dieselbe Stelle der Musik bildgenau (die Namen stehen in `stats_*.npz`).
- **Generator-Szenen: Quelle UND Shader aendern.** Eine Korrektur nur in `Scene2D/X.frag` geht beim naechsten
  `gen.py X` verloren; `python Tools/check_scenegen_drift.py` (CI) vergleicht die Logik. Neu erzeugen bringt
  unbenutzte Helfer (famExpose, stCarry ...) zurueck, die der Baum nicht hat -- dann den Shader von Hand nachziehen.


### V7o — Werkzeuge seit dem Abend des 03.12.2026

- **Pruefstueck statt Zufall**: `python Tools/jump_screen.py <Lauf> --events --scenes ...` spielt eine Schleife von
  18,75 s mit Drop, Kick allein, Musikstopp samt Wiedereinsatz, Tonart- und Abschnittswechsel und Breakdown
  (`Tools/make_event_wav.py`) und gibt den Presets einen kurzen Fotozyklus (eine Blende von acht Sekunden oder
  mehr, wie die schnellste einer Show): jede Szene sieht in ihrem Fenster jedes Ereignis. Die Zeile `chunk N: D drops and S stops in W windows` sagt, ob die Analyse sie gefunden hat.
- **Kacheln**: Spalte `tiles` (`--report --tiles`, Streifen `tile_<Szene>.png` mit rotem Rahmen): eine von 8 x 6
  Kacheln blinkt an Ort und Stelle, das ganze Bild nicht -- Punkte, die von Bild zu Bild die Farbe wechseln
  (Vortex), ein Licht, das fuer ein Bild aufpoppt (die 2D-Fassung von NebulaShipyard). Was nur durchfliegt, zaehlt nicht.
- **Der Hebel: eine kleine Drehung weit weg von der Mitte rast.** Wer den Ort verschiebt (eine Fahrt, ein eigenes Stueck
  je Wand oder Tafel) und danach um die Bildmitte dreht, verzerrt oder mit dem Swell skaliert, dreht am langen Arm: neun
  Bildhoehen Abstand sind neunfaches Tempo, in einem Teil des Bildes. Kein Sprung, kein Flackern, die Pruefung sieht
  hoechstens ein paar blinkende Kacheln (23.12.2026, zweimal). Also: Stuecke nahe der Mitte nebeneinander legen und nur
  die Fahrtrichtung falten (`labNear()` in `labact_lib.glsl`), eine Fahrt je Akt zaehlen statt endlos wachsen lassen,
  einen Swell-Anteil mit `m / (1.0 + abs(m))` begrenzen.
- **Tempo messen**: `python Tools/jump_screen.py <Lauf> --keep ...`, dann `python Tools/pace_screen.py <Lauf>`: Bildhoehen
  je Sekunde fuer das ganze Bild und fuer die schnellste von 24 Kacheln, mit `--seconds` Sekunde fuer Sekunde neben den
  Ereignissen der Musik. Labore: Median 0,06; ab etwa 0,5 ist ein fein gezeichnetes Bild kaum noch zu verfolgen.
- **Live-Messung**: die App zaehlt dieselben drei Dinge (Sprung, flaches Bild, Flackern) im laufenden Betrieb je
  Szene in `kaleidoscope_watch.tsv`; `python Tools/watch_report.py` listet die Auffaelligsten je Minute.
  `KALEIDO_WATCH=log` schreibt die Zeile je Szene auch ins Log (der Pruefstand setzt das: `WATCH scene=...`).
- **Schwache Szenen**: `python Tools/weak_scenes.py <Lauf> ...` listet aus den gespeicherten Messreihen eines Laufs
  die dunklen, leeren und stehenden Szenen (`docs/weak-scenes.md`).
- **Eine Szene streichen**: `python Tools/remove_scenes.py Name ...` (oder `@liste.txt`) zeigt jede Stelle, an der sie
  steht, und je Preset, was geht und was nachrueckt; `--apply` macht es: Shader samt Stufen, `Komplett.xml`, Tabellen,
  Grundlinien, Projektdatei, Katalog mit Bildern, Listen in den Werkzeugen, Quelle des Generators, Genre-Presets. Es
  weigert sich, solange C++ oder ein Werkzeug die Szene braucht oder ein Schiff seine Reise verloere; Saetze in
  Kommentaren listet es nur (`--prose` nimmt neue Fassungen). `--limit Name ... --to Cinematic,Allround,Komplett` laesst
  sie nur in diesen Presets laufen (`Tools/scene_limits.tsv`). `--check` (CI) findet Namen ohne Szene.
- **Generator**: `gen.py` laesst weg, was eine Szene nie aufruft (die Shader im Baum sind seitdem genau die
  Ausgabe des Generators: 35,5 MB -> 14,2 MB). Eine Generator-Szene aendert man in `Tools/scenegen/src/X.glsl`
  und baut sie mit `python Tools/scenegen/gen.py X`; `check_scenegen_drift.py` vergleicht jetzt auch die
  Schreibweise der Namen.
- **In ruhiger Musik sind die Trommeln langsam** (24.12.2026, engine-internals (114)): `audioKick` folgt dort der
  Harmonie, `audioSnare` und `audioOnset` den Anschlaegen, `audioHat` der Klangfarbe -- eine halbe Sekunde herauf, ein bis
  zwei herunter. Wer damit Licht macht, muss nichts tun. Wer mit einer SCHWELLE auf den Kick etwas ausloest, bekommt es
  ueber einem Drone jetzt neun- bis zwoelfmal in der Minute und fuer Sekunden. Was eine Szene
  nicht zeigt, legt `Source/MusicPatch.h` in ihre eigenen Knoepfe und Konstanten (V14).
- **Trommellicht je Preset**: `drumLight`, `dropFlash`, `stopDim` am `<configuration>` (README); im Shader bleibt
  das Trommellicht bei hoechstens 40 % -- der Regler skaliert die Huellkurven davor.

### V7p — Was das Pruefstueck zeigte (03.12.2026, spaet)

Der Katalog lief zum ersten Mal mit dem Pruefstueck (`--events`): jede Szene sieht Drop, Kick allein, Musikstopp,
Wiedereinsatz in anderer Tonart, Breakdown, Snare-Wirbel und einen Fotowechsel. Was dabei sprang, in Klassen --
jede wurde danach im Quelltext aller Szenen gesucht:

- **Zaehler, der umlaeuft.** `mod( floor( h ), N ) + smoothstep( .., fract( h ) )` gleitet von k nach k + 1 und
  faellt am Umlauf in einem Bild von N auf 0 (BesselRingWeave: die Ordnung der Strahlen 4 -> 0;
  RotatingPolygonVortex: ein Neuneck fuer ein Fuenftel jeder sechsten Harmonie, dann schlagartig das Dreieck).
  Richtig: das Paar ausschreiben -- `n0 = mod( floor( h ), N )`, `n1 = mod( n0 + 1.0, N )`, mischen mit dem
  Gleitanteil -- oder hin und her zaehlen (`N - abs( mod( h, 2 N ) - N )`).
- **`floor()` auf einem Audio-Wert.** Eine Ganzzahl aus Bass, Schwerpunkt, Flux oder Swell ist ein Schalter: das
  Bild ist von einem Frame zum naechsten ein anderes (Aperture: Keilzahl aus `floor( 2 bass )`;
  FluidChladniKaleidoResonance, LaserCavityTransverseModes, NewtonBasinPsychedelicSea: Modenzahlen aus dem
  Schwerpunkt; CosmatiStoneFloor: Steinzahl aus dem Swell). Richtig: zwei benachbarte Ganzzahlen rechnen und
  ueberblenden, auf einem langsamen Wert; wo das zu teuer ist (Newton: 22 Iterationen), die Ganzzahl dem Regler
  der Aktivierung lassen.
- **Ein Feld in einem Schritt ersetzt.** CahnHilliardQuench ruehrte bei einem Harmoniewechsel sein ganzes Feld in
  EINEM Simulationsschritt zu Rauschen um -- ein Bildschnitt. Richtig: in jedem Schritt ein wenig, solange
  `audioHarmChange` hoch ist (das ist eine weiche Huelle von ein bis zwei Sekunden), zu einem Rauschen hin, das je
  Harmonie fest ist (`hash21( zelle + 17 floor( audioHarmAdvance ) )`). Dasselbe fuer gesetzte Keime
  (PhaseFieldCrystalGrains, PhotoGuidedTuringStripes) und fuer Rauschen ueber alles (SwiftHohenbergMorph).
- **Uhr mal Pegel.** `0.05 * audioAdvance * spannung` oder `( 0.8 + 0.8 * audioSpread ) * sceneTime`: das Produkt
  bewegt sich um Uhr mal Pegelaenderung -- nach Minuten Musik steht der Vorschub bei mehreren hundert, und ein
  Pegel, der um ein Hundertstel steigt, dreht das Bild um einen Radiant (BuildUpFunnelRelease,
  WaterfallTunnel). Der Pegel gehoert auf die Amplitude oder auf eine beschraenkte Funktion der Uhr
  (`T * sin( 0.05 * audioAdvance )`); Tempo aus einem Pegel integriert nur der Host. **Geprueft von
  `Tools/check_phase_products.py`** (release_check und CI).
- **Nur die vorderste von mehreren verblassenden Ebenen.** BookPagesTunnel zeichnete von den nahen Seiten nur die
  naechste; die dahinter stand schlagartig da, sobald die vorderste den Strahl verliess. Richtig: alle nahen von vorn
  nach hinten uebereinanderlegen (`acc += w * farbe; durch -= w`).
- **Zaehler im Zustand, Phase live.** Wer Schlaege im Zustandsfeld zaehlt (`c.r + ( phase < c.g - 0.5 ? 1 : 0 )`),
  zeichnet mit der Phase aus dem Zustand (`c.g`), nicht mit dem Live-Uniform: haelt der Host das Bild an einem
  Musikstopp an, laeuft das Zustandsfeld ein Zwanzigstel so oft, und der Zaehler hinkt dem Umbruch der Phase
  hinterher -- das Bild steht einen Schlag zurueck (EuclideanRhythmMandala, PolyominoFlow,
  PolyrhythmLissajousLattice, TempoFieldWarp).
- **Chaotische Abbildung auf einem bewegten Wert.** 28 Schritte einer Clifford-Abbildung vervielfachen eine
  Parameteraenderung viele tausend Mal. Ein Audio-Wert darf dort hoechstens so schnell ziehen wie die eigene Drift
  der Szene (CliffordAttractorSilkRibbons: 0.05 statt 0.35 am langsamen Bass; HenonHeilesEscape: die Energie am
  Swell statt am Pegel).
- **Kamera durch Waende.** Ein Flugweg aus Sinus und Kosinus kuemmert sich nicht um die Geometrie
  (GyroidTriplyPeriodicLabyrinth ging alle paar Sekunden durch eine Wand). Richtig: einen Weg waehlen, der frei
  ist -- der Gyroid hat gerade Kanaele (x = 0, y = pi / 2 in seinen Einheiten: das Feld ist dort 1 fuer jedes z) --,
  und die Freiheit nachrechnen, bevor man sie behauptet.
- **Der Drop als Form.** `audioDrop` steht binnen drei Frames auf voll. Als Licht ist das ein Blitz (hoechstens
  40 % ueber dem Uebrigen), als Form ein Sprung (EchoSpiral: jede Bahn 1,6-mal so weit; DropCountdownVortex: der
  Schlund 3,5-mal so breit; SynthTerrain: der Boden sechs Einheiten hoeher). Formen nehmen den Swell.
- **Objekte, die unverblasst an der Kamera verschwinden.** BillboardCity blendete seine Tafeln nur in der Ferne
  aus; eine, die ein Viertel des Bildes fuellte, war im naechsten Frame weg. Richtig: `smoothstep( cull, cull + 8, z )`
  im Fade.

- **Eine Position ueber eine Zwischenvariable.** `float jolt = sin( .. ) * audioKick * 2.2;` und drei Zeilen
  spaeter `pos.y += jolt;` -- der zeilenweise Scan (`shake_scan.py`, Kategorie HULL) sieht das nicht. Den Variablen
  bis `gl_Position` nachgegangen: 64 Anweisungen in 44 Vertex-, Tessellations- und Geometriestufen setzten eine
  Lage, Groesse oder Hoehe auf Kick, Snare, Hat, Drop oder ein Band selbst (CrystalMonoliths: jeder Monolith zwei
  Einheiten nach aussen mit jedem Kick; OrbitalDrop: die Bahnen von 61 auf 6 Einheiten binnen fuenf Frames;
  JellyBody, ModalVibration ...). Alle liegen jetzt auf dem langsamen Band ihres
  Registers, dem Swell oder dem weichen Drop. Traegt EINE Variable den schnellen Wert in die Form UND ins Licht
  (ein Blitzbaum: seine Breite und sein Aufleuchten an der Snare), bekommt die Form einen langsamen
  Zwilling und das Licht behaelt den schnellen Wert -- nie die Variable selbst umstellen.
- **Ein wandernder Puls mit `fract()` im Ort** springt am Umbruch vom Ende seines Wegs an den Anfang
  (`sin( r * 0.8 - fract( time * 2.0 ) * 20.0 )`: 20 Radiant Phasensprung zweimal je Sekunde -- unsichtbar, solange
  ein Kick-Faktor ihn nur fuer Augenblicke einschaltete). Entweder die Phase laeuft durch (`- time * 6.0`), oder der
  Puls ist an beiden Enden weg (`* sin( pi * fract( .. ) )`).
- **Uhr mal Musik ueber Umwege** (04.12.2026). `check_phase_products.py` sieht nur die Uhr im selben Ausdruck.
  GyroidTriplyPeriodicLabyrinth hatte sie vier Schritte entfernt: das Preset bindet `scaleP` an den Swell
  (`<expr name="scaleP" formula="... + 0.425*(swell)">`), `main()` macht daraus `scale`, das Auge fliegt bei
  `ro.z = 2.5 t`, und `gyroidSDF()` multipliziert den Strahlpunkt mit `scale` -- der Ort des Auges im Labyrinth
  verschob sich um 2,5 t mal jede Swell-Aenderung: wo der Swell sich bewegte, war der Blick binnen eines Frames ein
  anderer (ein Drittel der Frames, Minuten in der Szene). Dieselbe Suche fand 35 weitere: Tempo, Abstand, Steigung
  oder Frequenz auf Spread oder Swell, mal oder durch eine wachsende Flugstrecke (`z0 / spacing`,
  `( z1 + travel ) / pitch`, `drift / sc`, `sin( t * ( 14 + 8 swell ) )`, `clock * ( 0.4 + 1.2 swell )`). Richtig:
  der Flug zaehlt in den Einheiten, die die Musik skaliert (`z / pitch + travel / pitch0`, das Auge in den
  Eigeneinheiten des Gitters: `ro = q_auge / scale`); ein fester Abstand, die Musik auf dem Dunst; die Musik als
  beschraenkter Schub (`clock + 0.5 swell`) statt als Tempo. Ein Preset-Knopf auf Musik, der eine Flugstrecke
  multipliziert, braucht dieselbe Behandlung im Shader (der Shader weiss nicht, welche Presets ihn binden).
  **Geprueft von `Tools/check_clock_music.py`** (Variablen, Hilfsfunktionen und Preset-Formeln verfolgt; die
  gelesenen Fehlalarme stehen in `Tools/clock_music_baseline.tsv`).
- **Ein Sägezahn-Puls mit scharfer Front** (04.12.2026). Ein Ring, Funke, Glutpunkt oder Lichtpaket, dessen Leben
  `ph = fract( uhr * rate + seed )` ist und dessen Staerke `( 1.0 - ph )`, `exp( -k ph )` oder `pow( 1.0 - ph, n )`,
  steht bei jedem Umlauf in EINEM Frame mit voller Staerke da (CosmicStringHyperspaceWeb: jedes Lichtpaket viermal
  je Sekunde, 113 Frames mit blinkender Kachel; Regenringe, Funken, Glut, Verkehrslichter, ein Blitzschlag,
  Glitzer per `floor()` umgeschaltet). Richtig: eine Anstiegsflanke ueber einige Frames,
  `* smoothstep( 0.0, a, ph )` mit a aus dem Tempo der Phase (bei 0,7 Umlaeufen je Sekunde reicht 0,08), oder eine
  Form, die an beiden Enden null ist (`pow( 0.5 + 0.5 cos( 2 pi ph ), n )`). **Geprueft von
  `Tools/check_sawtooth_pulse.py`** (`Tools/sawtooth_baseline.tsv`: gelesene Lebenszyklen, die anderswo verblassen,
  und die Lampen, die der Schlag selbst anschlaegt).
- **Foto-Ueberblendung verkehrt herum.** `interpolation` ist 1, solange tex0 allein steht.
  `mix( tex1, tex0, 1.0 - interpolation )` zeigt dann tex1 -- den Platz, in den der Lader das NAECHSTE Foto
  schreibt: ein Schnitt bei jedem Laden und jedem Tausch (Aperture, ShadowTheatre). `check_photo_fade.py` liest die
  Richtung jedes `mix()` der beiden Plaetze.
- **Differentialrotation mit der ganzen Uhr** (innen schneller als aussen: `uhr * pow( r, -1.5 )`,
  `uhr / ( r + 0.4 )`) wickelt das Bild ohne Ende feiner, und jede Aenderung des Radius an einem Pixel (Kamera,
  Linse, Neigung) dreht es um Uhr mal Aenderung. Richtig (SupermassiveAccretionDisk, TextureAccretionStreams):
  die Scheibe dreht als Ganzes im Tempo eines Bezugsrings, und was die inneren Ringe vorauslaufen, wird in zwei
  Lagen gezeichnet, die einen halben Zeitraum versetzt neu beginnen und ueberblenden
  (`w0 = fract( T / P )`, `w1 = fract( T / P + 0.5 )`, Gewicht `smoothstep( 0, 1, abs( 2 w0 - 1 ) )`). Dasselbe fuer
  Scherstroemungen (MeanderChannelPhoto). Weil die Szenenuhr je Aktivierung hoechstens rund 600 s plus Solo
  erreicht, ist das Wickeln begrenzt; FerrofluidHexMatrix und KirkwoodGapRings tun es noch.
- **Feine Muster ungefiltert** (04.12.2026). 220 x 120 Gitterlinien (`fract( vUV * vec2( 220, 120 ) )`, PlasmaVortexGrid)
  werden schmaler als ein Pixel und flimmern: jedes Bild ein neues. Richtig: die Linie ueber den Pixel filtern
  (`fw = fwidth( g )`, Deckung `clamp( ( halbbreite + fw / 2 - abstand ) / fw, 0, 1 )`) und, wo die Zellen kleiner
  als einige Pixel werden, ihren Mittelwert nehmen. Dasselbe gilt fuer Teilchen, die zwischen zwei Bildern weiter
  fliegen als ihre eigene Groesse (OrbitalDrop: halbe Geschwindigkeit). Der Pruefstand misst es seit heute
  (`--report --shimmer`: Aenderung ueber zwei Bilder gegen ueber eines, glatte Bewegung um 2, Flimmern gegen 1).
- **Eine duenne Flaeche mit ueberschaetztem Abstand.** FlatTorusUnfold schaetzte den Abstand zur projizierten
  Torusflaeche mit dem konformen Faktor `( 1 + r2 ) / 2` mal 0,8; blickte die Kamera entlang der Torusachse, liefen
  alle Strahlen an der duennen Schale vorbei: 2,4 s leeres Bild, dann der Torus in einem Frame. Richtig: die exakte
  Schranke (die groesste Kugel um x im Bild der Kugel auf der Drei-Sphaere, `( 1 + r2 ) u / ( 1 + r |u| )` mit
  `u = tan( s / 2 )`); duenne Schalen nie mit einem Faktor > 1 der wahren Distanz marschieren.
- **Das Auge in der Wand, wo zwei Raeume sich beruehren** (NonEuclideanOctahedralLabyrinth): die Pendelbewegung des
  Auges passt in die Raummitte, nicht in die Oeffnung am Raumende. Den Ausschlag an die Tiefe binden, in der das
  Auge gerade ist (`roomk = clamp( ( size - rand - dz ) / ausschlag, 0, 1 )`).
- **Trommellicht gegen das eigene Licht messen, nicht gegen den alten Faktor** (04.12.2026). Die Regel heisst: die
  Trommeln heben ein Ding um hoechstens 40 % *seines* Lichts. Eine Trommelszene stand nach einer Runde, die den
  Faktor auf 40 % des alten gekuerzt hatte, bei `0.08 + 0.48 * kick` -- das Siebenfache des Fells. Richtig:
  `basis * ( 1.0 + 0.4 * kick )` oder `0.35 + 0.14 * kick`. Ein Blitz, der zu einer dunklen Wolke *addiert*
  wird, ist dasselbe (zwei Wolkenszenen: das Zehnfache); multiplizieren.
- **Baender auf grossen Flaechen**: Fensterfamilien, Rosettenscheiben, Feldlinienschalen auf `audioSpectrum`
  gingen in einem Bild von dunkel auf voll. `0.8 * audioSpectrumSlow[b] + 0.2 * audioSpectrum[b]`.
- **Eine Zahl von Dingen ueber eine Schwelle auf einem Wert** (`if ( hash > dichte ) continue;`, `floor()` einer
  Blattzahl auf dem Modus): jedes Ding blendet ueber einen Rand ein und aus
  (`vis = smoothstep( h - 0.05, h + 0.05, dichte )`), oder die Zahl folgt dem Wert nicht.
- **Statistik ueber wenige Proben**: Mittel und Streuung der Melodie wurden mit der ersten Note nach einer Pause in
  einem Bild neu gesetzt (AuroraTubeFlight). Die Wirkung mit dem Gewicht der Proben einblenden
  (`smoothstep( 0.5, 6.0, n )`).
- **Schneller als die eigene Breite**: ein Tunnelring wandert je Bild zwei, drei seiner Breiten in der Tiefe, am
  Bildrand ueber eine Ecke in einem Bild (RubatoStretchTunnel). Ueber die Strecke eines Bildes verwischen und das
  Licht mitverteilen (`rwb = sqrt( rw * rw + pow( V / 30.0, 2.0 ) )`, Licht mal `rw / rwb`). Eine Welle
  `exp( -16 |x| )` laeuft in zwei Bildern ueber ein Ding (FullereneC60...): eine Gaussglocke, breit genug.
- **`mod()` einer Bahn, die vor dem Auge beginnt**: SuperfluidVortexTangles Ringe sprangen vom fernen Ende auf eine
  halbe Einheit vor die Kamera. Ein Ding waechst am Anfang seiner Bahn aus nichts und schwindet an ihrem Ende.
- **Die Freiraum-Kugel der Kamera schneidet** (`ds = max( ds, 4.0 - d )`): die Schnittflaeche zeigt das Innere als
  flache Scheibe (die 2D-Fassung von NebulaShipyard). Was naeher kommt, in den Hintergrund blenden
  (`mix( hintergrund, farbe, smoothstep( 4.05, 6.5, d ) )`).
- **Eigene Felder bei einem Stopp der Musik** (Engine, nichts zu tun): die Szenenzeit laeuft dort mit 5 %, und ein
  Feld von 120 Schritten je Sekunde machte jeden fuenften Frame einen ganzen Schritt -- das gehaltene Bild zuckte.
  Unter einem Zeitmass von 0,3 steht das Feld jetzt (`EffectShader::StateHoldRate`).
- **Die Pruefbank bei fast schwarzen Bildern**: sie misst die Aenderung gegen die Abweichung des Bildes selbst; ein
  Bild ohne Abweichung zaehlt das Rauschen des Encoders. Ein Sprung braucht jetzt ein Bild mit Abweichung ueber 3
  (8 Bit, `SD_MIN` in `Tools/jump_screen.py`). Eine Abblende auf Schwarz ist kein Fehler.
- **Uebergaenge halten dieselbe Regel** (04.12.2026): Leuchtteile mit `( 1.5 + audioKick * 1.0 )` standen bei
  67 % ueber ihrem Licht; 60 Ausdruecke in 57 Uebergaengen auf 40 % des Grundwerts gebracht, die Hoehen und der
  Fluss (`audioHigh * 2.0`, `audioFlux * 2.0`) ebenso. Ein Lichtblitz ueber dem helleren Bild hoechstens rund 30
  Stufen (`Tools/transition_profile.py`, Spalte flash); ein quadrierter Wellenkamm, wo zwei Wellen sich treffen,
  wird begrenzt (`min( pow( wave, 2.0 ), 1.0 )`).
- **Die Ketten verzerren auf dem Swell** (04.12.2026): `gSpread` -- die Staerke der verzerrenden Stufen der 2D-Ketten,
  die Dicke der Koerper der 3D-Labore -- kam aus `audioSpread`, einem schnellen Wert; wo die Drums einsetzten, aenderten
  die Minimalflaechen des ChainSlice3D ihre Dicke in wenigen Frames (zehn Spruenge bis 11,5-fach). In allen
  Generatorquellen und -vorlagen jetzt `gSpread = clamp(audioSwell, 0.0, 1.0)`; die Pass-Shader bekommen `audioSwell`.
- **Pruefbank fuer Overlays und Uebergaenge**: `--fx all|Namen` misst jedes Overlay (CombineShader) ueber einer festen
  Szene (`--fx-base`), `--trans all|Namen` jeden Uebergang zwischen zwei Szenen, die sich alle sieben bis acht
  Sekunden abwechseln (der ganze Clip ist das Fenster). Bis 04.12.2026 sah die Bank nur `FxPlain` und `Crossfade`.
- **Die Spiegelzahl `sides` kommt vom Host, als Ueberblendung** (04.12.2026): jeder Shader mit `uniform int sides`
  bekommt die gezeigte Zahl, mit `uniform int sidesNext` und `uniform float sidesMix` die naechste und den Stand der
  Blende (2,5 s). Das Bild fuer eine Zahl in eine Funktion `look( int n )` legen und in `main()` mischen:
  `c = look( sides ); if ( sidesMix > 0.001 ) c = mix( c, look( sidesNext ), sidesMix );`. Bis dahin lief eine
  gerundete Zahl in einer Drittelsekunde durch alle ganzen Werte -- jedes Mal die Symmetrie des ganzen Bildes in einem
  Frame (FxKaleidoscope: 17 bis 36 Spruenge in 77 s). Ein Preset-Knopf namens `sides` wirkt nicht: der Host
  ueberschreibt ihn. **Nie ein Host-Uniform wie einen Knopf nennen.**

**Neue Eingaenge und was sich an alten geaendert hat**

- **`audioDropSlow`**: der Drop mit weichem Anstieg (zwei Stufen von 0,15 s: eine halbe Sekunde, in S-Form), danach
  faellt er mit dem Puls. Formen, die eine Szene am Drop inszeniert -- eine Bahn, die sich schliesst, ein Schwarm, der
  auseinanderfliegt, ein Foto, das zerspringt --, nehmen diesen; der Blitz behaelt `audioDrop`.

- **`audioSpectrumSlow[32]`**: das Spektrum ueber eine halbe Sekunde, hoechstens 1,2 je Sekunde. Formen, die eine
  Szene aus den Baendern baut -- Saeulen, Pfeiler, Gelaende, Schwingungsmoden einer Flaeche, der Ausschlag einer
  Saite --, nehmen dieses; das Licht behaelt `audioSpectrum`. (Vierzehn Vertex- und Tessellationsstufen sind
  umgestellt; die 105 Lesestellen in Fragmentstufen sind fast alle Licht und nicht einzeln gelesen.)
- **Die Klang-Deskriptoren halten bei Stille.** `audioCentroid`, `audioFlatness`, `audioRolloff`, `audioSpread`,
  `audioSharpness` und `audioRoughness` liefen bei Stille auf den Wert ihrer Formel fuer ein leeres Spektrum (0
  bzw. 1) und danach zurueck -- an jedem Musikstopp schwenkten alle Paletten, die an ihnen haengen. Jetzt bleiben
  sie stehen, solange nichts klingt. Schnell sind sie trotzdem nicht: `audioSpread` liegt auf 1,5 s.
- **`famHue()`** (gen.py) nimmt den Farbton jedes Fotos fuer sich und geht waehrend der Ueberblendung den kurzen
  Weg um den Farbkreis, im Tempo der Blende. Vorher: der Farbton der Mischfarbe -- und der laeuft, wo die Mischung
  zweier Farben am Grau vorbeikommt, in einem Zehntel der Blende durch ein Drittel des Kreises.
- **Wer Zellen nach der Helligkeit des Fotos schaltet** (`step( hash, luma( foto ) )`), schaltet waehrend jeder
  Foto-Blende Zelle fuer Zelle hart um. Mit `smoothstep` ueber ein Band von etwa 0,12 (CellophanePolarized).

**Was der Pruefstand selbst falsch machte** (und was man daraus fuer eigene Messungen mitnimmt)

- Die `FADE`-Zeilen tragen die Uhr des Schedulers, und die steht an jedem Musikstopp fast still (der Host haelt
  das Bild: 95 % weniger Frame-Zeit). Mit dem Pruefstueck lagen die Fenster am Ende eines Blocks 21 s neben dem
  Video -- die Haelfte der ersten Funde stand bei der falschen Szene. `jump_screen.py` rechnet jetzt um
  (`holds()`, `video_time()`); wer Logzeiten gegen ein Video haelt, prueft erst, welche Uhr sie tragen.
- Das Abbremsen und Anfahren am Stopp ist kein Sprung und wird nicht gewertet; `--rejudge` wertet einen Lauf aus
  den gespeicherten Messreihen neu aus, ohne zu rendern.
- Der Export laeuft zwanzigmal schneller als die Uhr, der Foto-Lader nicht: mit dem kurzen Fotozyklus des
  Pruefstuecks schnitt das neue Foto mitten in die Blende. Der Host wartet jetzt mit der Blende, bis das Foto da
  ist -- das gilt auch fuer die Show, wenn ein Foto einmal laenger laedt als sein Solo dauert.
- `KALEIDO_UNIFORM_LOG=<datei>` schreibt je Frame alle skalaren Audio-Uniforms (`--uniforms` am Pruefstand);
  `python Tools/uniform_steps.py LOG --at <sekunde>` zeigt, welcher Eingang sich im Frame eines Sprungs am
  staerksten bewegt hat. Springt keiner, liegt der Sprung in der Formel.

Nachtrag 04.12.2026 (Kacheln, Uhr-Faktoren, Uebergaenge an ihren Enden):

- **Ein Knopf, den das Preset mit der Musik bewegt, ist keine Konstante.** CyberRibbonHighway multiplizierte
  `twistP` (im Preset `... + 0.525*(swell)`) mit der geflogenen Strecke `z_abs`: jede Aenderung des Swells drehte
  das ganze Buendel um Tausende Einheiten mal die Aenderung -- achtmal so viel Bewegung, wo der Swell sich bewegte,
  fast Stillstand, wo er ruhte, der Wechsel in drei Frames. Richtig: der Knopf wirkt auf die Strecke vor dem Auge
  (`z_rel`), die geflogene Strecke dreht mit dem festen Mittelwert. Ein Knopf, der eine Uhr multipliziert (eine
  Rate wie BloomSculpts `twistP`, FeatherStorms `swirlP`), bekommt im Preset keine Musik-Formel, nur den Wurf.
- **Eine Periode, die der Musik folgt, ist dasselbe.** `uhr / periode(musik)`, `mod( strecke, abstand(musik) )`,
  `strecke * massstab(musik)` -- LavaLamp, FenceCorridorMoire, CalendarHeatmapWeave, OilWheelMacro, SphereGrid,
  StarryNightFlow, AiryBeamCurves. Die Musik formt das Ding (Groesse, Dehnung, Biegung), nicht den Takt der Uhr;
  muss die Uhr in Einheiten der Musik zaehlen, dann mit dem ungedehnten Mass (`W0` statt `W`).
- **Pruefen:** `python Tools/check_knob_clock.py` fragt den Scanner der Modulation (`Kaleidoscope.exe --knobclock`)
  fuer jede Stufe nach Audio-Werten, bewegten Knoepfen und dem Fortschritt eines Uebergangs als Faktor einer
  wachsenden Uhr; gegen `Tools/knob_clock_baseline.tsv`, rot nur bei einem neuen Fund.
- **Die Tonart-Farbe ist eine Uhr.** `audioChromaHue` ist ungewickelt und waechst mit jeder Runde durch den
  Quintenzirkel um eine Umdrehung. `hueRot( c, audioChromaHue * huellkurve )` drehte die Farben durch jede Blende
  um so mehr Umdrehungen, je laenger die Show lief (56 Uebergaenge). Richtig: `sin( audioChromaHue ) * huellkurve`
  (beschraenkt, stetig) oder die volle Drehung mit der Huellkurve ueberblenden. Ein Pruefstand von einer Minute
  sieht das nicht (die Tonart-Farbe blieb unter 0.25 rad).
- **Die Huellkurve eines Uebergangs hat an den Enden keine Steigung.** `sin( Pi d )` ist genau an den Enden am
  steilsten: was sie steuert (Leuchten, Verschiebung, eine Drehung des ganzen Bildes), setzt im ersten Bild der
  Blende mit voller Geschwindigkeit ein. Richtig: `sin( Pi d )` quadriert, oder `smoothstep( 0, a, d ) *
  ( 1 - smoothstep( 1 - a, 1, d ) )`. Dasselbe fuer eine Bewegung des ganzen Bildes mit dem Fortschritt selbst
  (Push, SlidingDoors, SpinZoom, ClockSweep): `de = d * d * ( 3 - 2 d )`.
- **Was ein Uebergang selbst zeichnet, waechst aus dem Nichts.** Tropfen mit `R = r * ( 0.3 + 1.6 grow )` standen
  ab dem ersten Bild mit einem Sechstel ihrer Groesse da; Zellraender mit der Kante bei `k = 1` zeigten von Anfang
  an die neue Szene; ein Leuchten ohne Huellkurve stand bis zum letzten Bild. Die Enden selbst sind immer exakt
  (`d <= 0` gibt Szene A zurueck) -- deshalb vergleicht `PresetEditor --transcheck` jetzt auch d = 0.002 und
  0.998 mit den beiden Szenen (1.5 Stufen, wie an den Enden).
- **Eine gemessene Zeitverzerrung (`evenProgress()`) beginnt und endet ohne Steigung.** Ihr erstes und letztes
  Stueck uebersprang oft mit fuenffachem Tempo einen Teil, in dem der Uebergang nichts zeigt -- und die Aenderung
  setzte mit diesem Tempo ein (SpinodalDecomposition, WaveFunctionCollapseTiles).
- **Eine Schwelle ueber einem Wert, der grosse Flaechen gleich hat, schaltet die Flaeche auf einmal.** Ueber dem
  geklemmten Wert eines Uebergangs (der ferne Winkel ist ueberall 1), ueber der Helligkeit einer dunklen Szene
  (Cyanotypie, Letterpress), ueber der Tiefe einer flachen Szene: die Kante breiter machen, den Wert ungeklemmt
  nehmen oder einen langsamen Fleck beimischen.
- **Ein Raster, das mit einem Wert skaliert, laesst jede Zelle springen.** Pixelation las je Block einen Punkt;
  wo der Index eines Blocks wechselte, sprang seine Farbe um den Kontrast des Fotos ueber den Block. Richtig: zwei
  feste Raster eine Oktave auseinander, nach dem Anteil zwischen ihnen ueberblendet (wie die Spiegelzahl).
- **Der Hostwert `sides` hiess wie ein Knopf** (Nachtrag in docs/engine-internals.md (94)): ein Uniform, das der
  Host fuer jeden Shader schreibt, traegt nie den Namen eines Preset-Knopfs.

Nachtrag 04.12.2026 nachmittags (die Kachel-Liste, docs/engine-internals.md (96)):

- **Ein Hash, ausgeschrieben, ist ein Hash.** `fract( sin( id * 12.9898 ) * 43758.5453 )` mitten im Code: die
  Modulation bewegte die Zahlen, die `id` bilden (`dot( centre, vec2( 7.0, 13.0 ) )`, KaleidoCubeUnfold), und jedes
  Quadrat zeigte jedes Bild ein anderes Kaleidoskop -- ausser dem mit der Nummer 0 (das Erkennungszeichen). Der
  Scanner kennt das Muster seit 04.12. (`Scan::inlineHash()`); gewaehlte Konstanten je Shader:
  `Kaleidoscope.exe --modslots <liste>`, oder `cache/modsrc/<datei>.scan` (`slot`-Zeilen).
- **Ein stark verkleinertes Foto braucht seine Mip-Stufe.** `imgLod( ..., 0.7 )` bei sieben bis 25 Texeln je Pixel
  flimmert, sobald sich etwas dreht; die Stufe aus dem Massstab rechnen (`log2( texel / pixel )`), nicht mit
  `fwidth()` an Spiegelnaehten.
- **Ein endloser Zoom schliesst nur am Fixpunkt.** Bei `mod( zoom, L )` um einen Punkt s muss die Kopie dort sitzen,
  wohin die Skalierung das Bild legt (`s + ( bild - s ) * ratio`), sonst springt das Bild am Periodenende; was mit der
  Tiefe der Kopien wechselt, zaehlt die Tiefe stetig weiter (`tiefe - zf / L`).
- **Was schneller als ein Drittel seiner Groesse je Bild zieht, wird als Weg gezeichnet.** Sterne, Kometenkoepfe,
  Funken: als Bogen oder Strecke, die sie in 1/30 s zuruecklegen (Abstand zur Kapsel), oder langsamer.
- **Eine Abbildung, die je Schritt wechselt, zeigt man gemittelt.** Logistische Abbildungen bei r > 3 springen je
  Schritt zwischen zwei Werten, Neuronen-Abbildungen feuern je Schritt: den Mittelwert ueber die Periode zeigen (zwei
  Schritte; Bursts ueber etwa vier), nie den rohen Zustand. Ein Reiz, der ein erregbares Medium in einem Bild zuendet,
  ist ein Sprung: ueber mehrere Schritte einspeisen.
- **`audioPitch` springt bei jedem Tonwechsel** (0.04 je Bild im 99. Perzentil): nie Zoom, Massstab oder Form des
  ganzen Bildes.
- **Schrittrate mal Schwingung je Schritt ist eine Frequenz auf dem Schirm** (abends 04.12.2026). WaveSpeedPhotoTank:
  240 Schritte/s, Quellen mit 0.03 .. 0.05 Umdrehungen je Schritt = 7 bis 12 Hz -- die Wellen selbst flimmerten
  (Schimmer 0.84). Ueber ein paar Hertz ist es Flackern; Rate oder Schwingung senken. Ein Feld, dessen Zellen sich
  viele Male je Bild umstellen (Rotoren bei 960 Schritten/s), zeigt dort einen ruhigen Mittelwert.
- **Die Modulation laesst `stateStep()` in Ruhe** (Revision 12): Numerik-Konstanten einer Simulation (CFL-Grenzen,
  Laplace-Gewichte) sind kein Stilmittel; ebenso mod()-Perioden und Faktoren eines atan()-Winkels.

Nachtrag 04.12.2026 spaet abends (der Katalog EventsFull4 und seine Befunde):

- **Die Bank rendert 640 x 360 mit 30 Bildern/s.** Was dort unter einem Pixel liegt oder mehr als ein Achtel seiner
  Periode je Bild wandert, misst sie als Schimmer -- auch wenn es bei 1080p/60 noch ruhig aussaehe. Ein periodisches
  Muster, das je Bild delta Perioden zieht, hat das Verhaeltnis d2/d1 = 2 |cos( pi delta )|: bei 0.32 Perioden schon
  1.08. Massstab ist deshalb immer `resolution` und eine Bilddauer von 1/30 s.
- **Ein chaotischer Orbit ist je Bild ein neuer Wurf.** Logistische Abbildung (FeigenbaumCascadeLines, LogisticVeils):
  jeder Punkt fuehrt seine Empfindlichkeit dx/dr mit (`dx = x ( 1 - x ) + r ( 1 - 2x ) dx`, auf 1e8 begrenzt);
  wo sie waechst, faellt der Punkt weg und das Band erscheint als sein Mittel (gleichmaessiger Schleier zwischen r/4
  und f( r/4 )) mit den Bildern des kritischen Punkts f^n( 1/2 ) als Adern, solange die glatt in r sind. Mehr Punkte
  oder mehr Weichzeichnung helfen nicht.
- **Iterierte Abbildungen mit Foto je Streifen** (ContinuedFractionStripes): die Ableitung mitfuehren, die Mip-Stufe
  aus ihr rechnen, mehrfach je Pixel abtasten, Streifen unter der Abtastweite durch ein ruhiges, mitlaufendes Bild
  ersetzen -- nicht durch einen flachen Mittelwert, sonst steht die halbe Flaeche still.
- **Duenne Linien im Raymarch nicht abtasten, sondern ausrechnen.** Die 2D-Fassung von HyperlaneJunction (bis 22.12.2026) sah seine Bahnen nur an dem
  einen Punkt, wo der Strahl die Zelle betrat: jede Bahn war gepunktet, und der Flug streute die Punkte je Bild neu.
  Je Zelle die naechste Annaeherung des Strahlstuecks an jede Linie rechnen; Linien unter 1.5 Pixeln so breit und
  entsprechend dunkler zeichnen. Danach zaehlt jede Linie in Reichweite: Nebel und Verstaerkung neu einstellen (die
  Summe ueber 40 Einheiten hob die Leere auf das Dreifache).
- **Ein Muster, das mit der Bewegung zieht, braucht eine zeitliche Grenze, nicht nur eine raeumliche.** Strick quer
  zum Flug (LycraSleeveTunnel, `sin( Y * 220 )`), Gitterlinien auf einem drehenden Netz (PlasmaVortexGrid), Lamellen
  aus ueberlappenden Karten (HolographicLaserDiffractionGrid), Pulskaemme auf Bahnen in Flugrichtung: je Bild
  gezogene Perioden ausrechnen und darueber zum Mittel blenden, verwischen oder langsamer machen. Der Vertex-Stage
  kann seine eigene Bildschirmbewegung bestimmen: dieselbe Positionsfunktion eine Bilddauer frueher und eine Zelle
  daneben auswerten, die Verschiebung durch die Jacobi-Matrix teilen (`vSlide` in PlasmaVortexGrid.vert).
- **Produkte von Gittern auf einem Netz:** in Summen- und Differenzterme zerlegen
  (`sin a sin b = ( cos( a - b ) - cos( a + b ) ) / 2`) und jeden Term nach seiner eigenen Frequenz je Vertex
  ausblenden (MoireHyperInterference) -- die Differenz ist nur langsam, solange die Gitter fast parallel stehen.
- **Ringe, die nach aussen laufen, sind am Rand schnell** (r^2 v / Kehle): als Streifen so breit wie ihr halber Weg
  je Bild und entsprechend dunkler (NeonRingTunnel).
- **Der rohe Pegel auf dem ganzen Bild** (`col *= 0.75 + 0.5 * audioLevel`) macht aus jeder Pause mit Wiedereinsatz
  zwei Spruenge: Helligkeit des ganzen Bildes auf `audioSwell`.
- **`audioSpread`, `audioRoughness` & Co. sind nur einpolig geglaettet**: ihre Steigung springt, wenn der Rohwert
  springt. Geometrie des ganzen Bildes auf Swell und die langsamen Baender (V7d), nicht auf sie (PetrifiedRingSlice).

### V8 — Registrierung

Jeder Shader braucht einen Eintrag in `Presets/Komplett.xml` (die
vollständige Referenzdatei) — sonst kann er nie ausgewählt werden. Jede
`Scene3D/X.frag` braucht zwingend eine `Scene3D/X.vert`. `--validate` prüft,
dass alle Stimmungs-Presets die deklarierten Parameter vollständig haben.
Ausnahme: `<expr name="audio…">`-Einträge (Audio-Mapping-Overrides, siehe V9)
sind bewusst **pro Preset optional** und werden von `--validate` übersprungen.

**Szenen mit einem unserer Raumschiffe** sagen im Eintrag, wo sie in einer Reise
stehen: `voyage="way:LinerEveningTide"` (Abschnitte `depart`, `way`, `jump`, `far`;
`*` statt des Namens: kein Schiff zu sehen; `jump@0.12:...`: der Augenblick, auf den
ein Drop schneidet). In den Geschichten der Schiffe (`Source/VoyagePlanner.h`) gibt
es dazu `trouble`, `adrift`, `repair`, `arrive` und `meet:A+B` für zwei Schiffe in
einem Bild. Diese Rollen stehen nicht von Hand im XML, sondern in der Tabelle `ROLES`
von `Tools/ship_stories.py`: Szene dort eintragen, das Werkzeug laufen lassen (es
schreibt `story="..."` und die Einträge mit `probability="0"`, die nur eine
Geschichte ruft), danach `make_genre_configs.py`.

### V8b — Farben aus dem Bild, nicht aus der Regenbogen-Formel

Statt der generischen `0.5 + 0.5*cos(vec3(0, 2, 4) + phase)`-Palette den
Haus-Standard **imgPalette(t)** verwenden (Snippet in den umgestellten
Szenen, z. B. `Scene2D/FerrofluidSpikeForest.frag`): Farben kommen von einem
rotierenden Kreisbogen im AKTUELLEN Diashow-Bild — jede Aktivierung erbt
eine frische Palette aus den Fotos, der Bogen folgt der Tonart
(`audioChromaHue`, zirkulär geslewt = sprungfrei) mit langsamem
`advance`-Drift, `audioValence` formt die Sättigung zum Mood. Übergabe:
alter Skalar-Phasenanteil × 0.159 (= /2π) als `t`. Benötigt `img()` +
`audioChromaHue`/`audioAdvance`/`audioValence`-Deklarationen.

**`audioChromaHue` ist seit 29.09.2026 NICHT mehr auf 0..1 begrenzt.** Der
Wert ist die geslewte Tonart-Farbe in Umdrehungen, aber ungewickelt: stetig,
ohne Rücksprung. Vorher sprang er an der C-Grenze von 0,999 auf 0 -- und weil
rund 800 Shader ihn als Winkel im Bogenmaß benutzen (`ang = audioChromaHue + ...`,
`hueRot(c, audioChromaHue)`, `sin(audioChromaHue)`), drehte sich ihre Palette
dabei um einen ganzen Radiant (57°) in einem Bild (gemeldet an
einer Quilt-Szene: "ändert unvermittelt und unstetig die Farben"). Regel:
`audioChromaHue` nur periodisch verwenden -- als Winkel, in `sin`/`cos`, in
`fract()` --, nie als 0..1-Pegel in `mix()`, `step()`, `clamp()` oder als
Index. Er fällt in Stille auch nicht mehr auf 0 zurück.

Seit der Palette-Kampagne (2026-08, Docs/palette_plan.md) ist das
flächendeckend umgesetzt; dabei etablierte Konventionen:

- **hue2rgb/hsv2rgb-Helfer retargetieren statt Aufrufer anfassen**: die
  HSV-Boilerplate-Helfer geben jetzt `imgPalette(h) * 1.35` zurück — alle
  fract(hue+x)-Offsets der Aufrufer werden automatisch Bogen-Positionen.
  Der 1.35-Gain kompensiert die geringere Durchschnitts-Luminanz der
  Fotofarben gegenüber dem reinen HSV-Regenbogen.
- **palTint(c, t, k)** ist der Haus-Standard für Szenen mit
  Identitätsfarbe (Feuer, Lava, Bio-Glow, Metall): biegt die Farbe
  luminanzerhaltend um `k` (0.15–0.28) Richtung Foto-Bogen — Feuer bleibt
  Feuer, der Farbton lehnt sich ans Bild an. Snippet in den
  TOENUNG-Szenen (z. B. `Scene2D/FireWhirlTornado.frag`).
- Auch **Vertex-Shader** dürfen imgPalette nutzen (Vertex-Texture-Fetch,
  Beweis: VideoRelief.vert und die ganze Punkt/Ribbon-Familie) — Sampler-
  und Audio-Deklarationen dann im .vert.

### V8c — Additive Punkt-Sprites: die Fläche IST die Belichtung

Bei additiv gezeichneten Punktwolken (geom="points", 60k Sprites)
integriert der Framebuffer `Sprite-Fläche × Helligkeit × Überdeckung`.
Ein 64-px-Cap bedeutet bei 60k Sprites >100-fache Überzeichnung — dann
brennt JEDE Palette zu Weiß aus, und **Gain-Senkungen wirken nicht**,
weil sie linear sind, die Fläche aber quadratisch. Regel: erst
`gl_PointSize` klein halten (Cap 10–22 px bei 60k Punkten), ruhende
Partikel dunkel lassen (Basis ≤ 0.1), erst DANN am Gain drehen.
Lehrstück: NeuralAxonSynapseCloud (Luma 250 → 18 bei satten Farben),
LargeHadronCollision, NeuroSynapseNetwork. Zweites Lehrstück (LHC):
Teilchen-Phasen über den GANZEN Zyklus streuen — teilen fast alle
denselben `fract(time…+seed*0.1)`-Takt, fliegt alles als eine Schale
und das Zentrum ist die meiste Zeit ein schwarzes Loch.

### V8d — Kein globaler chromaHue-Dreh auf Bildfarben

Das Alt-Muster `col = hueRot(col, audioChromaHue + …)` als LETZTER Schritt
stammt aus der Zeit vor imgPalette und ist auf bildbasierten Farben
**verboten**: imgPalette folgt der Tonart bereits intern (zirkulär geslewt),
der zusätzliche globale Dreh rotiert die Fotofarben nur noch VOM Bild WEG —
bei `audioChromaHue ≈ 3` um ~172°, aus warmen Fototönen wird flaches Cyan
(so sahen PrismaticCrystalChamber und KerrNewman im Katalog-Review aus;
54 Szenen mussten bereinigt werden). Erlaubt bleibt: der
Per-Aktivierungs-Offset (`hueRot(col, hueP)`) und chromaHue-Dreh in REIN
prozeduralen Szenen ohne img()/imgPalette — dort ist er die einzige
Tonart-Kopplung und Absicht.

Und als Design-Grundsatz: **Regenbogen nur als bewusste Identität.** Neue
Szenen färben per imgPalette (VOLL) oder palTint (Identitätsfarbe bleibt);
das volle Farbrad gibt es nur, wenn das Phänomen selbst eines ist
(ChromaAcidTrip, PrismExplode, LaserArena, NeonTubes, OscilloRings,
RibbonTunnel, QuantumChromaField — dokumentierte Ausnahmen).

### V8e — Partikel sind RUND und gejittert, nie leuchtende Gitterzellen

```glsl
float snow = step(0.98, hash(floor(p)));                 // FALSCH - ganze Zelle leuchtet = Riesenpixel
vec3 c = floor(p); vec3 f = fract(p) - 0.5 - jitter(c);  // richtig - runder Punkt in der Zelle
float snow = smoothstep(sz, sz*0.3, length(f)) * step(0.98, hash(c));
```

Rene (03.09.): "solche Riesenpixel finde ich extrem haesslich." Sterne,
Meeresschnee, Staub, Funken, Koernung: immer ein Abstand zum (gejitterten)
Zellzentrum mit weicher Kante, Groesse pro Zelle variiert; die Zellgroesse
darf nie sichtbar werden. Vor dem Commit:
`grep -n "step([0-9.]*, *hash[0-9]*(floor" Scene2D/*.frag Scene3D/*.frag`
und jeden Treffer lesen.

### V10 — Belichtungsbudget: gegen REALISTISCHE Hot-Werte designen

Der Katalog-Review fand ~60 Szenen, die bei kräftiger Musik zu reinem Weiß
clippten. Die gemeinsame Ursache: Helligkeits-Terme wurden gegen einzelne
Uniforms bei 0..1 entworfen, aber live stapeln sich die Faktoren
multiplikativ (`(1 + kick*2.5) * (0.8+1.2*x) * glow*8` …). Regeln:

- **Plausibler Hot-Zustand als Designpunkt**: `kick≈1.8`, `level≈0.9`,
  `swell≈0.8`, `snare≈1.0`, `drop≈0.25` — und zwar GLEICHZEITIG. Wenn die
  Szene dann im Mittel unter ~0.8 Luminanz bleibt, überlebt die Palette.
  (Alle Extreme zugleich auf Maximum ist KEIN realer Zustand — der alte
  Scan-Hot-Vektor tat genau das und markierte den halben Katalog weiß.)
- **Soft-Knee statt Hard-Clip** am finalen Write, wo Audio die Helligkeit
  skaliert: `col *= gain; col /= 1.0 + 0.35 * max(col.r, max(col.g, col.b));`
  — unter ~0.5 praktisch neutral, oben komprimierend. In ~60 Szenen als
  `_catTone`-Block ausgerollt (Muster dort nachschlagen).
- **Audio gehört NICHT ungebremst in `gl_PointSize`**: `+ audioKick * 6.0`
  auf die Sprite-Größe verzwölffacht bei kick=2 die FLÄCHE — zusammen mit
  V8c der sichere Weg ins Weiß. Kick-Anteile klein halten (≤1.5) und die
  Caps niedrig (10-22 px bei 60k Punkten).
- Einzelne Weiß-BLITZE (Flash-Terme wie `* 8.0`) sind ok, wenn sie räumlich
  klein und zeitlich kurz sind — nie als Dauerfaktor auf der ganzen Fläche
  (SuperfluidHelium-Lektion: ×8-Flash × Kick-Faktor = weiße Liniensuppe).

### V9 — Audio-Kopplung nicht im GLSL festverdrahten

Welche Audio-Uniform ein Shader liest (`audioKick`, `audioSwell`, …) ist Teil
des Shaders — **wie** sie gespeist wird, nicht mehr zwingend. Ein Preset kann
jede skalare `audio*`-Uniform per Formel überschreiben:

```xml
<expr name="audioKick" formula="0.5*kick + 0.5*snare"/>
<expr name="audioSwell" formula="0.8"/>   <!-- auch Konstanten -->
```

Der Formel-Layer evaluiert das NACH dem Roh-Upload und überschreibt per
Namen — für die Render-Stufen **und** den Compute-Generator einer
Scene3D-Szene (beide sehen denselben Wert). Kein `<expr>` = Roh-Wert der
Engine, exakt das bisherige Verhalten.

Das gilt nicht nur für Audio-Uniforms: **jeder `<float>`-Parameter** kann per
`<expr>` mit einer Formel (inkl. Audio-Variablen) belegt werden — der Editor
bietet dafür pro Float-Param eine „Formel-Mapping"-Zeile an. Nur Floats:
der Formel-Layer lädt per `glUniform1f`, auf einer `int`-Uniform wäre das
ein GL-Fehler.

Konsequenzen fürs Autorieren:

- Im GLSL die **semantisch beste** Uniform wählen (Kick-Impuls → `audioKick`,
  langsames Atmen → `audioSwell`), nicht zwei Signale im Shader mischen —
  Mischungen sind jetzt Preset-Sache.
- Bewegung IMMER über die integrierten Phasen koppeln (`audioPhase` für
  Rotation, `audioAdvance` für Vorschub), **additiv** zur eigenen
  `time*speed`-Phase — so wurden die letzten sechs ungekoppelten
  Legacy-Szenen (Bubble, Rorschach, die vier Tunnel/Parallax-Varianten)
  nachgerüstet, ohne V7 zu verletzen.
- Der Editor zeigt pro Szene eine **Audio-Mapping-Sektion** (alle gelesenen
  `audio*`-Skalare; leer = Standard). Headless-A/B-Test:
  `--render … --expr audioKick=0.0` vs. `=6.0` (läuft im Gegensatz zu
  `--param` auch über den Scene3D-Pfad).
- V7 (Anti-Flimmer) gilt unverändert auch für Formeln: nie eine Formel auf
  eine Uniform legen, die im Shader mit `time` multipliziert wird.
- **2D-Kamera-Rig (alle 2D-Szenen):** Formeln `rig2Roll`/`rig2Zoom`/
  `rig2X`/`rig2Y` (+ integrierte `rig2…V`-Raten) — RenderPipeline schiebt das
  fertige Szenen-FBO durch `Engine/Rig2D.frag` (Spiegel-Faltung an den
  Rändern), bevor der Combine es liest. Nur aktiv, wenn eine Formel
  existiert; auf gepackten Stereo-Frames grundsätzlich aus.
- **Kamera-Rig (nur Scene3D, keine Shader-Änderung nötig):** Formeln namens
  `rigPitch`/`rigYaw`/`rigRoll` (Radiant) und `rigDolly` (Welt-Einheiten,
  >0 = näher) werden CPU-seitig ausgewertet und in `projM` komponiert;
  `rig…V`-Varianten sind RATEN, die der Host INTEGRIERT — audio-variable
  Raten sind dadurch konstruktionsbedingt flimmerfrei. Schatten bleiben
  weltverankert (Shadow-Pass rendert über `lightM`). Grenzen beachten:
  Yaw/Pitch schwenken die Szene um die KAMERA — große Winkel schieben sie
  aus dem Bild; Dauerrotation nur über `rigRollV` (Bildebene) oder mit
  gebundenen Oszillationen (`0.1*sin(…)` als Rate integriert beschränkt).

### V11 — Datei-Header: Doxygen-Format, keine freie Prosa mehr

Alle 689 Shader-Dateien (`.frag`/`.vert`/`.comp`/`.tesc`/`.tese`/`.geom`)
tragen inzwischen einen `/** @file @brief */`-Block statt der alten
`// Name.ext` / `// -----` / `// TITLE: …`-Prosa. Ein neuer Shader zieht
denselben Block:

```glsl
#version 330 core
out vec4 fragColor;
/**
 * @file MeineSzene.frag
 * @brief Ein Satz, was die Szene zeigt und wie Audio sie treibt
 * (welche audio*-Uniforms was tun).  Weitere Absätze für Kontext, den ein
 * Doxygen-Leser braucht (z.B. `Per-activation variety`-Parameter).
 */

uniform vec2 resolution;
...
```

**Platzierung:** nach `#version` (+ etwaigen `#extension`-Zeilen) und den
`in`/`out`-Varyings, vor der ersten `uniform`-Deklaration — bei `.comp`-
Dateien direkt nach `#version` (oder nach `layout(local_size…) in;`, wenn
die Datei bereits so eine Konvention von einer Nachbardatei geerbt hat).
Ein `.vert`/`.tesc`/`.tese`/`.geom`, das nur die Companion-Datei eines
bereits dokumentierten `.frag`/`.comp` ist, bekommt einen Ein-Zeiler-Stub
statt einer eigenen Beschreibung:

```glsl
/**
 * @file MeineSzene.vert
 * @brief Vertex stage companion to MeineSzene.frag -- see that file's
 * header for this scene's description.
 */
```

**Die eine echte Falle dabei:** `/* */`-Blöcke verschachteln in C/GLSL
NICHT — das ERSTE `*/`, das irgendwo in der Prosa auftaucht, schließt den
Kommentar vorzeitig. Ein Pfadbeispiel wie `"rec_*/frame.jpg"` oder
`"replay_*/replay.mp4"` in der Beschreibung reißt den Block an genau dieser
Stelle auf — alles danach wird echter (kaputter) Code. Immer mit einem
Platzhalter statt Sternchen schreiben (`rec_TIMESTAMP/frame_NNNNNN.jpg`)
oder den Pfad in Backticks setzen. Ein `#define`/`<Tag>`/`@irgendwas`/
`\irgendwas` in der Prosa löst KEINEN Compile-Fehler aus, aber eine
Doxygen-Warnung (Auto-Link- bzw. Befehls-Fehlinterpretation) — in Backticks
setzen oder mit `\@`/`\#` escapen, wenn es kein echter Verweis sein soll.

Vor dem Commit: `python Tools/find_comment_breaks.py <geänderte Dateien>`
(erkennt genau diese `*/`-Kollision, kein Teil von shadercheck.py) und,
wenn Zeit ist, `doxygen Doxyfile` im Repo-Root laufen lassen — die
Warnungsliste sollte nach einer Änderung nicht länger werden als vorher.

### V12 — Übergänge (`Transitions/`): Endpunkt-Identität ist Pflicht

Seit dem Transitions-Split gibt es zwei getrennte Shader-Sorten über der
Szene:

- **FX-Overlay** (`FX/`, `<CombineShader>`): läuft DAUERHAFT über der
  fertigen Szene, `interpolation` ist fest 1.0, tex0 und tex1 zeigen
  dasselbe Bild. Darf permanent färben/verzerren — das ist sein Zweck.
  Ausnahme seit 02.12.2026: ein Overlay, das `texDepth1` nennt, bekommt
  während einer Szenenblende deren Gewicht als `interpolation` und mischt
  damit seine beiden Tiefen-Schichten (V7i). Liest ein Overlay außerhalb
  0..1, findet es das Bild gespiegelt (mit und ohne Kamerafahrt der Szene).
- **Übergang** (`Transitions/`, `<TransitionShader>`): läuft NUR während
  einer Szenen-Überblendung. `interpolation` läuft von 1 (alte Szene,
  tex0) nach 0 (neue Szene, tex1).

Der Vertrag für Übergänge: **bei `interpolation=1` exakt tex0 liefern, bei
`interpolation=0` exakt tex1** — der Pass wird an den Endpunkten hart zu-
bzw. abgeschaltet, jede Abweichung ist ein sichtbarer Bild-Sprung ("Pop").
`PresetEditor --transcheck` erzwingt das dateibasiert über alle
`Transitions/*.frag` (Endpunkt-Differenz ≤1.5/255 gegen Crossfade als
Referenz, kein Frame-Sprung >6× Median).

Die Falle, die beim Umzug der 55 Spektakel-Combines 55 von 83 Dateien
betraf: **jeder Term, der nicht selbst von `interpolation` abhängt, läuft
an den Endpunkten weiter.** Ein als Dauer-Combine harmloses finales
`hueRot(col.rgb, audioChromaHue)`, eine `time`-getriebene Rotation, ein
Glüh-Term — als Übergang ist jedes davon ein Pop. Deshalb: alle
Zusatz-Terme (Färbung, Glow, Warp, Zeit-Rotation) mit der Envelope
fenstern:

```glsl
float tProg = clamp(interpolation, 0.0, 1.0);
float midTransition = sin(tProg * 3.14159265);   // 0 an beiden Endpunkten
col.rgb += glow * midTransition;
col.rgb  = hueRot(col.rgb, audioChromaHue * midTransition);
```

Wipe-Fronten müssen den SICHTBAREN Wertebereich ihrer Sweep-Koordinate
vollständig überstreichen (GoldenNautilus: Spiral-Theta läuft über den
Frame ca. −15..+11 — ein 0..8-Sweep lässt an beiden Endpunkten Restzonen
der falschen Szene stehen). Im Zweifel Endpunkt-Frames rendern und
differenzieren; genau das tut `--transcheck`.

**Vorschau-Namensauflösung:** `PreviewWidget::compile()` sucht blanke
Dateinamen in der Reihenfolge `Scene2D/` → `FX/` → `Transitions/` →
`Engine/` → Root. Eine Transition, deren Name mit einer 2D-Szene
kollidiert (z.B. `VoronoiShatter.frag`), wird dann still als SZENE
kompiliert. Übergänge daher immer ordner-qualifiziert angeben:
`"Transitions/X.frag"`.

**Katalog-/Proberender eines Übergangs:** `--render <Szene>
"Transitions/X.frag" out.png 480 300 --images <ABSOLUTER Pfad zu
Tools/probe_images> --trans 0.5` — `--trans d` pinnt den Fortschritt
(0 = alte Szene, 1 = neue); ohne das Flag läuft der Combine bei
interpolation=1.0 und man sieht nur die nackte Referenzszene.
`--images` braucht hier einen ABSOLUTEN Pfad (die CWD ist
`PresetEditor/`, ein relativer Pfad läuft still ins Leere → Testkarte
statt Fotos). Zwei weitere Fallen aus dem ersten Katalog-Batch: bei
Tiefen-Sweeps (Portal) ist d=0.5 oft schon „durch" — früheren Moment
wählen (0.25–0.3); und ein Dim-Faktor gehört auf `fragColor.rgb`, NIE
auf das ganze vec4 (Alpha trägt bei 3D-Szenen die Tiefe, und ein
skaliertes Alpha macht das Katalog-PNG milchig statt dunkel).

### V13 — Übergänge: Tempo ist Pflicht, nicht Geschmack (14.09.2026)

„Einige Transitionen sind sehr, sehr schnell“ — gemessen, nicht geschätzt
(`PresetEditor --transprofile --scene Blit.frag --images <abs> drone`,
Uhr-Änderung pro Bild bei stehender Szene A). Drei Ursachen, jede mit ihrer
Regel:

1. **Keine schnelle Hüllkurve auf Geometrie.** Kein `audioBeat`-Vorschub des
   Fortschritts, kein `audioBass`/`audioKick`/`audioHigh`/`audioMid`/`audioFlux`
   in Verschiebung, Radius, Winkel oder Rate. Licht darf auf dem Kick
   reagieren, aber nur mäßig (`+ audioKick * 1.0`, nicht `* 3.0`).
2. **Keine Hüllkurve auf einer SKALA** — Raumfrequenz, Radius, Steigung,
   Wachstumsrate, Kachelzahl —, auch nicht `audioSwell`. Eine Frequenz 60, um
   wenige Prozent skaliert, schiebt jede Linie über das Bild; eine
   Wachstumsrate, die fällt, lässt das Muster zurückwachsen. Swell nur auf
   Amplituden. Und wo eine Amplitude wie 1/r wächst und mit `fract()`
   umgebrochen wird (Kerr, Ereignishorizont), auch dort keine Hüllkurve.
3. **Die Uhr misst man.** `float t = time * K * spd;` ohne `audioAdvance`
   (integriert Transienten). K so wählen, dass die Uhr allein höchstens
   ~1.2/255 pro Bild ändert. Der Hash eines KONTINUIERLICHEN Takts
   (`hash21(fragCoord + t)`) ist weißes Rauschen bei jeder Rate — mit
   `floor()` halten.

Und die Dauer: Mit Beat klemmt der Scheduler jede Überblendung auf vier
Schläge (2 s bei 120 BPM). Viel Änderung in zwei Sekunden bleibt hektisch,
auch wenn nichts mehr ruckt. Deshalb trägt jede `<TransitionShader>` mit
großer Gesamtänderung ein gemessenes `minFade="…"` (Sekunden); ruhige Presets
setzen zusätzlich `timeSceneFadeMin` (Generator: `SCENE_FADE_MIN`). Nach jeder
Transition-Änderung: `--transprofile` neu messen, Untergrenze nachziehen.

### V14 — Musik im Shader, nie als Licht darüber (26.12.2026)

Musik verändert, **was der Shader rechnet**: die Form, die Größe, die Zahl, die Tiefe, die Krümmung, das Tempo einer
integrierten Bewegung. Sie legt kein Licht über das fertige Bild. Verboten am Ende einer Szene ist alles von der Art
`col *= 1.0 + audio… * maske(p)`: Glitzer, Lichtringe, Bänder, Strahlen, aufblitzende Stücke. Bis zum 26.12.2026 gab es
drei solche Schichten (`voiceRoles()`, `mirrorVoices()`, `MusicLight.h`); sie sind gelöscht. Sie sahen in jeder Szene
gleich aus und verdeckten, dass die Szene selbst nicht reagierte.

- Kick, Snare, Hi-Hat: örtlich begrenzte Verformung (die Mitte schwillt, dreht sich gegen den Rand, die Kanten kräuseln
  sich); Vorbild `mirrorPlay()` in `Tools/scenegen/mirror_lib.glsl`. Nie Kamera, Zoom oder Drehung des ganzen Bildes.
- Spektrum, Dissonanz, Schwellen: langsame Größen für Länge, Dichte, Krümmung.
- Tempo: über integrierte Uhren (`sceneAdvance`, `audioPhase`, `audioHarmAdvance`), nie Zeit mal Audiowert.
- Ein Kaleidoskop **fährt durch das Foto** (`mirrorWay()`): Nach 6 bis 15 Sekunden steht neuer Inhalt zwischen den
  Spiegeln. Eine Kammer, die um eine feste Stelle pendelt, wirkt wie ein Standbild.
- Szenen ohne eigene Reaktion bekommen sie von `Source/MusicPatch.h` in ihre Konstanten und Knöpfe gelegt.

Messen: `python Tools/reactivity.py --voices` (je Stimme stumm gegen voll).

---

### V14b — Noten und Schichten: `audioNotes`, `audioSoundLayer...` (25.12.2026)

Ein Instrument, das seine Noten ansagt (docs/score-notes.md), gibt jedem klingenden Ton einen Platz in
`audioNotes[24]`; wo keines spricht, rät die Analyse ein paar leise. Damit kann jeder Ton seinen eigenen Ort
im Bild haben (`ChordConstellation`), statt dass alle zusammen einen Pegel bewegen. Regeln:

- **Nichts von einem Ton zeichnen, was nicht mit seinem Licht malgenommen ist**: `noteLight(n)` (er klingt) oder
  `noteEmber(n)` (er ist zu Ende und glüht nach) aus `Tools/scenegen/note_lib.glsl`; gen.py hängt sie an, sobald
  eine Quelle sie ruft. Ein Ton behält seinen Platz, solange er lebt, und der Platz wechselt im Dunkeln:
  Tonhöhe, Alter und Stimme springen dann, das Licht nie.
- **Der Ort hängt an der Tonhöhe, nicht an der Nummer des Platzes.** Die Nummer sagt nichts.
- **Das Alter ist eine Uhr**: nur in etwas, das von selbst ausklingt (`exp(-n.z / 1.8)`) oder ankommt
  (`1.0 - exp(-n.z / 1.5)`).
- **Die Schichten** (`audioSoundLayerLevel/Bright/Tonal[8]`) sind Pegel wie jeder andere: Licht und Farbe, an der Höhe
  ihrer Helligkeit; kein Ort, der an der Nummer hängt.
- `noteVoice(n)`: 0 andere, 1 Drone, 2 Pad, 3 Bass, 4 Lead, 5 Glocke. Schlagzeug kommt nicht vor.

---

### V15 — Tiefe des Fotos, Licht über Weiß und die Knöpfe dazu (26./27.11.2026)

Drei Kommentarzeilen im Fragment-Quelltext sagen dem Host, was eine Szene kann. Jede steht allein auf ihrer
Zeile und genau so geschrieben:

- `// @depth` — die 2D-Szene gibt die Tiefe des Fotos weiter (`EffectShader::writesDepth()`): Tiefen-Effekte,
  2,5D-Parallaxe, Stereo und die Tiefen-Übergänge arbeiten dann mit ihr. In einer Generator-Quelle
  (`Tools/scenegen/src`) heißt die Zeile `//@depth`; gen.py deklariert dann `photoDepthAmt` und `photoDepthWin`
  und schreibt `// @depth` in die erzeugte Szene, und die Quelle ruft auf JEDEM Pfad `photoDepthOut()` auf.
  Ohne Karte (oder mit `KALEIDO_NO_DEPTH=1`) bleibt das Bild wie vorher. Ansehen: `KALEIDO_SHOW_DEPTH=1` zeigt
  die Tiefe jeder Szene als Graubild (weiß = nah).
- `// @hdrcap <X>` — Lichtdeckel bei 16-Bit-Zwischenbildern (`EffectShader::hdrCap()`): jeder Farbkanal des
  fertigen Szenenbilds wird auf X begrenzt. Gedacht für additive Partikelszenen, die ihre Summe nicht selbst
  begrenzen können (bei 8 Bit hielt das Ziel jede Summe bei 1, bei 16 Bit wird alles darüber zu Glühen). Bei
  8-Bit-Zielen wird nichts angefasst.
- `//@light` — nur in Generator-Quellen: der Haus-Abschluss lässt Licht über Weiß stehen (obere Klemme 3 statt
  1), damit die hellsten Lichter der Szene das Glühen erreichen. Handgeschriebene Szenen setzen dieselbe obere
  Grenze in ihrer letzten Klemme. Ein 8-Bit-Ziel schneidet weiter bei 1.

Die Knöpfe der beiden Tage. Für alle gilt: **0 ist der alte Codepfad, bitgleich** (jede neue Zeile hinter
`if ( knopf > 0.0 )`), und ohne Eintrag im Preset ist der Knopf 0.

| Knopf | wo | was | in `Presets/Komplett.xml` |
|---|---|---|---|
| `depthLook`, `depthVar` | ChainLab2D; `depthLook` auch TimeChainLab, MirrorBilliardLab | die Tiefen-Looks der Labore, siehe docs/kettenlabor-erklaert.md | −1,51..6,49 und 0..99,49; die zwei anderen Labore 2,83..5,49 |
| `envP` | 3D-Szenen mit Spiegelung (SpectralOrb, SpectralTorus, ChromeForm, …) | das Foto als Umgebungslicht statt der eigenen Umgebung der Szene; der Wert ist die Stärke | 0,5..1, 20 Einträge |
| `shadowMapP` | sieben Mesh-Szenen auf einem Boden | Schattenkarte der Lampe | 0,6..1, 7 Einträge |
| `arcP` | die fünf Tiefen-Effekte (`FX/FxDepthFog`, `FxDepthField`, `FxSunShafts`, `FxRimLight`, `FxAmbientOcclusion`) | der Spannungsbogen: im Build-up zieht sich die Tiefe zusammen, der Drop löst sie in einer halben Sekunde | −0,3..1 (unter 0 = aus) |
| `reliefP` | zehn 3D-Szenen, die das Foto auf einer beleuchteten Fläche zeigen | die Tiefe des Fotos als Relief im Licht der Szene; auch negative Werte sind aus | −0,4..1,2 |

Achtung, gleiche Namen: `arcP` gibt es auch als eigenen Knopf einiger Blitz-Szenen (z. B. `PlasmaLightningGlobe`),
`reliefP` als eigenen Knopf von `VideoRelief` und im 3D-Labor (dort beult die Helligkeit die Fläche) -- das sind
andere Knöpfe mit anderen Bereichen. Den Block für `reliefP` schreibt `Tools/scenegen/patch_relief3d.py`, den für
`envP` `Tools/scenegen/patch_env3d.py` (beide idempotent). Einzelheiten: docs/engine-internals.md, Abschnitte
(69) bis (71).

## Probe-Renders: IMMER mit echten Bildern (`--images`)

`PresetEditor --render` bindet ohne Bildverzeichnis eine BUNTE prozedurale
Testkarte als tex0/tex1 — damit sieht JEDE imgPalette-Szene nach Regenbogen
aus, obwohl sie in der App korrekt die Fotofarben erbt (dieser Fehlschluss
hat ein komplettes Katalog-Review gekostet). Deshalb:

```
--images "Tools/probe_images"
```

an jeden Proberender hängen. `Tools/probe_images/` enthält zwei
deterministische Natur-Fotos (probe_a = warmer Sonnenuntergang, probe_b =
kühle Dämmerung) — eine korrekt umgestellte Szene zeigt damit kohärente
Warm-/Kalttöne, eine kaputte weiterhin das volle Farbrad. Sonnenuntergang
im A-Frame = imgPalette funktioniert; Regenbogen trotz `--images` = echter
Shader-Fehler.

**`--time` stellt nur die globale Uhr.** `sceneTime` und `sceneAdvance` bleiben
im Proberender auf 0 -- eine Szene, die auf ihnen läuft (fast jede neue), zeigt
zu jedem `--time` dasselbe Bild. Die Szenenuhr per Formel mitgeben:
`--time 9 --expr sceneTime=9 --expr sceneAdvance=4`. Die synthetische
Vorschau-Musik hat ihren Kick bei t=8: Licht auf dem Kick dort prüfen.

**Dünne Lichtflächen im Dunst nicht durchschreiten, sondern schneiden.** Eine
Lichtfläche, die dünner ist als die Schrittweite eines Volumen-Marschs, fällt
zwischen die Schritte und bleibt unsichtbar (SolidLightCones, 29.09.2026: 72
Schritte, nichts zu sehen). Ein Lichtkegel über einer Ellipse ist eine Quadrik,
eine Linie ergibt eine Ebene -- beides analytisch mit dem Sehstrahl schneiden,
die Helligkeit mit `1/|dot(rd, n)|` (streifender Blick = hellere Kante) und dem
Dunst am Schnittpunkt gewichten.

## Den ganzen Katalog ansehen: `KALEIDO_SCENE_SWEEP`

Zuschauen reicht zum Pruefen nicht. Der Scheduler waehlt Szenen absichtlich
zufaellig -- richtig zum Ansehen, unbrauchbar zum Durchsehen: um N Szenen per
Zufall alle einmal zu erwischen, braucht man ein Vielfaches der Katalog-Laenge
und hat trotzdem Luecken (Sammelbilder-Problem, nicht Pech).

```
python Tools/make_sweep_config.py --match ShipFlyby --hold 8   # schreibt MeshSweep.xml
cd Release
set KALEIDO_SCENE_SWEEP=8
Kaleidoscope.exe -c MeshSweep -x <wav> -l -t 0
```

Die Config wird hier ERZEUGT und ist absichtlich nicht eingecheckt: sie ist ein
Wegwerf-Filter fuer genau eine Durchsicht. (Die eingecheckte Pruefbank `TestAlle`
gibt es seit 18.10.2026 nicht mehr; ein Preset, dessen Name mit `Test` beginnt,
schaltet die App aber weiter in den Pruefmodus: 2D-Block, dann 3D-Block.)

`KALEIDO_SCENE_SWEEP=<Sekunden>` schaltet per `forceScene()` der Reihe nach
durch JEDE Szene der geladenen Config und schreibt Index, Name und Zeitstempel
ins Log. Der Recorder nimmt an derselben Wanduhr auf, also liegt Szene n an
einer bekannten Stelle der Datei -- erst das macht einen Kontaktbogen
zuordenbar statt zu einem Haufen unbeschrifteter Bilder.

`Tools/make_sweep_config.py` baut die passende Config AUS dem echten Katalog
(kann also nicht davon abdriften) und pinnt zwei Dinge, die den Render sonst
unbrauchbar machen: die Solo-Zeit auf das Sweep-Intervall, damit eine auf
`sceneProgress` inszenierte Szene ihren ganzen Bogen im Fenster spielt, und
die Ueberblendung auf 1 s -- der Katalog-Standard von 15-50 s wuerde fast nur
Ueberblendungen zwischen Nachbarn zeigen.

Fürs Qualitäts-Sweeping nach einer Welle: `Tools/catalog_check.py <scandir>`
(flaggt WEISS >205 Luma, SCHWARZ-Triaden, REGENBOGEN ≥7 von 12 Hue-Bins)
und `Tools/contact_sheets.py <scandir>` (5×5-Kontaktbögen für die visuelle
Volldurchsicht — 13 Bögen statt 975 Einzelbilder).

## Batch-Rendern (und die CR-Falle)

```bash
while IFS='|' read -r name file type geom; do
  if [ -n "$geom" ]; then
    "$EXE" --render "$file" FxPlain.frag "$OUT/$name.png" 960 600 \
           --geom "$geom" > "$OUT/$name.log" 2>&1 </dev/null
  else
    "$EXE" --render "$file" FxPlain.frag "$OUT/$name.png" 960 600 \
           > "$OUT/$name.log" 2>&1 </dev/null
  fi
done < meta.txt
```

**Drei Fallen, die schon zu falschen Diagnosen geführt haben:**

1. **CR/LF.** Eine unter Windows von Python geschriebene Metadaten-Datei endet
   auf `\r\n`. Beim `IFS='|' read` landet das `\r` im **letzten** Feld. Steht
   dort `geom`, bekommen 2D-Shader ein `--geom $'\r'` (und laufen fälschlich
   über den Scene3D-Pfad), 3D-Shader ein ungültiges geom, das auf
   `GEOM_POINTS` zurückfällt. Ergebnis: „56 von 58 schwarz" — komplett falsch.
   → Metadaten immer mit `newline="\n"` schreiben oder `tr -d '\r'` vorschalten.

2. **Nicht parallel zu anderen GPU-Tests laufen lassen.** Ein Batch-Render
   gleichzeitig mit `--validate`/`--transcheck` kann in Timeouts laufen.

3. **Bei `--geom` (Scene3D) ist `$file` der BLOSSE Dateiname, kein Pfad.**
   `PreviewWidget::paintGL()` baut den echten Pfad selbst als
   `<root>/Scene3D/<file>` (und den `.comp`/`.vert`-Sibling-Pfad als
   `..\Scene3D\<file>`) — ein zusätzlich mitgegebenes `Scene3D/`- oder
   `..\Scene3D\`-Präfix verdoppelt das Segment, die Datei wird nie gefunden,
   und ohne `--geom` (2D-Pfad) sucht `compile()` ohnehin selbst in
   `Scene2D/`/`FX/`/`Transitions/`/`Engine/` — auch dort **kein** Präfix
   voranstellen (Ausnahme: Übergänge, siehe V12 — immer
   `Transitions/X.frag`, sonst gewinnt eine gleichnamige 2D-Szene). Bis
   Version 1.2.1 lief das komplett stumm auf ein schwarzes Bild hinaus (die
   Diagnose "missing X.vert" ging als Qt-Signal ins Leere, weil nur die
   Editor-GUI zuhörte); seitdem druckt `--render` sie auf stderr.

Schwarz-Erkennung: mittlere Luminanz eines heruntergerechneten Bildes; unter
~3.0 ist verdächtig. **Aber:** Ein dünner, spärlicher Effekt (z.B.
`DendriticSnowCrystal`) kann legitim darunter liegen — bei Treffern immer das
Bild ansehen, bevor man „kaputt" sagt.

---

## Bekannte Grenzen des Prüfwerkzeugs

- `PresetEditor --render` reicht `--param`-Overrides **nur an den 2D-Pfad**
  durch, nicht an Scene3D. Scene3D-Szenen rendern mit ihren zufälligen
  Per-Aktivierungs-Werten — für „schwarz oder nicht" reicht das, für
  Feinabstimmung eines bestimmten Parameterwerts nicht. **Aber:**
  `--expr name=formel` (Formel-Layer, auch `--expr camHP=3.0`) erreicht
  beide Pfade — für Scene3D ist das der Testhebel der Wahl.
- Compile-Fehler erscheinen wegen des `captureStderr`-Bugs oft **nicht** im
  Log. Ein leeres Log ist kein Beweis für einen fehlerfreien Shader.
- `KALEIDO_INDIRECT_LOG=1` schreibt die tatsächliche, von der GPU
  zurückgelesene Vertex-Anzahl nach `indirect_diag.log` — das beste Mittel,
  um „Generator kaputt" von „Generator ok, aber unsichtbar" zu trennen.

---

## Messbare Qualitätskriterien (Stand 2026-08-21)

Der ganze Katalog (528 Szenen) wird mit `Tools/scan_scenes.ps1` gerendert und
mit `Tools/scene_metrics.py` vermessen. Die Schwellen sind **an der eigenen
Verteilung des Katalogs kalibriert**, nicht an einem abstrakten Ideal — dieser
Katalog ist bewusst dunkel und filmisch (Median-Luma 0.189, Kontrast 0.158,
Bildfüllung 0.745). Ein absoluter Helligkeitsmaßstab würde ein Drittel
fälschlich anmahnen.

Zielwerte: `luma` 0.06–0.55 · `contrast` > 0.10 · `occ` > 0.55 ·
`clipHi` < 0.10 · `satHi` < 0.35 · `motion` > 0.01.

### Der mit Abstand häufigste Bildfehler

**Ein additiver Term, der über das Bild fast konstant ist.** Immer wieder in
verschiedenen Verkleidungen aufgetreten:

- ein Glühen aus dem Raymarch-`minD` — das ist per Konstruktion für *jedes*
  getroffene Pixel nahe null (es ist die Trefferschwelle, kein Abstandssignal),
  also flutet `exp(-minD*k)` die ganze Fläche mit demselben Wert;
- ein `min()`-Cap, das überall sättigt;
- `edgeGlow = smoothstep(...)` auf einer Würfel*fläche* — dort immer exakt 1.0;
- eine **Summe** vieler weicher Exponentialterme, die der zentrale Grenzwertsatz
  zu einer Konstanten glättet;
- ein Abfall-Koeffizient, der gegen die Verteilung bei *flachem* Zoom abgestimmt
  wurde und in der Tiefe fast konstant wird.

Vor dem Aufhellen prüfen, ob der Term, den man treibt, überhaupt **variiert** —
und zwar über den ganzen Animationszyklus, nicht an einem Einzelbild.

### Belichtung

- Farbige Tints wie `vec3(1.8,1.6,2.0)` überschreiten schon allein 1.0 pro
  Kanal. **Immer den fertig eingefärbten `vec3` cappen, nie nur den Skalar
  davor** — das war der häufigste Überbelichtungsfehler.
- `clamp(col,0,1)` vor dem Soft-Knee ist selbst ein sättigender Deckel. Sobald
  Pixel ihn erreichen, fügt mehr Helligkeit Luma hinzu und **entfernt Kontrast**.
  Helligkeit ist also kein Hebel für Kontrast (gemessen: contrast 0.098→0.087).
- Die Basisfarbe ist meist ein Foto-Sample, und die Bibliothek reicht von
  fast-schwarz bis fast-weiß. Wer davon abhängt, normalisiert gegen eine
  5-Punkt-Sonde, **durch `img()` gesampelt**, damit sie die tex0/tex1-Blende
  mitmacht und nicht springt:
  `col *= clamp(ziel / max(0.05, photoLevel()), lo, hi);`

### Bildfüllung (`occ`) — nicht „nicht-schwarz"

`occ` vergleicht gegen den **Modalwert des Bildes** (`q=round(luma*16)`,
interessant ab `|q-modal| > 1`, Kachel zählt ab 2 % ihrer Pixel). Folgen:

- Ein weicher Vollbild-Schleier bringt **null** — er wird selbst zum Modalwert
  und kann sogar schaden, weil echter Inhalt dann zwei Buckets überwinden muss.
  Füllmaterial braucht **Struktur** mit ≥0.10 Luma-Abstand auf Kachelgröße.
- Vor dem Messen wird ~6× herunterskaliert: Striche unter ~6 px (bei 1080p)
  verschwinden vollständig — meist ein echtes Sichtbarkeitsproblem, kein
  Messartefakt.
- Dünn-aber-überall ist *kein* Fehler: Schneefall/Glühwürmchen erreichen occ
  1.00 bei Luma 0.04. Der echte Mangel ist ein kleines Motiv auf toter Fläche.

### Geometrie-Fallen (Scene3D)

- `side = cross(dir, vec3(0,1,0))` hat immer `y == 0` — für jedes Filament in
  der Bildebene zeigt der Vektor **entlang der Blickachse** und das Quad wird
  zum nulldicken Splitter. „thickness erhöhen" hilft nie. Gegen die
  tatsächliche Blickachse billboarden.
- `vp.z += camDist` **gefolgt** von einem Tilt, der y und z mischt, dreht die
  Kameradistanz in einen Höhenversatz von `sin(tilt)·camDist` — das Motiv landet
  unter dem Bildrand. Erst tilten, dann verschieben.
- Projektion: `tan(halfFovY) = 0.5206`. Ein Motiv mit Radius R in Tiefe D deckt
  `R/(0.5206·D)` der Bildhöhe. Für gleichmäßige Verteilung in *Frustum*-Koordinaten
  platzieren (x,y mit der Tiefe skalieren) und Instanzgröße mit D mitskalieren.
- Bei `geom="grid"` Blöcke über den **Zellindex** (`attrA.w`) trennen, nie über
  `attrA.xy` — sonst spannt ein Dreieck quer durchs Bild.
- `indirect`/`grid`/`cubes`/`quads`/`patches`/`scatter`/`mesh` sind
  tiefengetestet und **opak**: ein blasses breites Quad stanzt ein dunkles
  Rechteck in alles dahinter. Nur `ribbon` und `points` sind additiv ohne
  Tiefentest.
- Die Vertex-Anzahl muss zur gelieferten passen: eine Szene deklarierte 256
  Cubes, die Engine liefert 4900 — jeder Index darüber trieb `acos()` über −1
  in NaN, 95 % des Gitters wurde nie gezeichnet.
- `pow(x,y)` mit möglicherweise negativer Basis ist in GLSL **undefiniert**
  (`exp2(y*log2(x))`) → NaN. Für Quadrate `x*x` schreiben.

### Farbe

Der Hausstil nimmt den Farbton aus dem Foto (`imgPalette`) oder aus der
Harmonie (`audioChromaHue`) — kein freier Regenbogen. Ein schmales Band um
einen festen szenen-eigenen Basiston ist die übliche Form, z.B.
`fract(0.58 + 0.22*hueP + 0.10*vTint + 0.05*sin(audioChromaHue))`.

**Achtung Gamut:** eine volle Farbkreis-Rotation (`hueRot(col, audioChromaHue)`)
treibt Kanäle **negativ**, und ein geclippter negativer Kanal *ist* ein voll
gesättigtes Pixel. Genau daher kamen die „kunterbunten" Bonbonfarben. Rotation
auf einen kleinen Anteil begrenzen (`0.20*sin(...)`).

### Zeitverhalten

Siehe „Temporal budget" in `docs/engine-internals.md` und die Tabelle je Shader
in `docs/temporal-budget.txt`; geprüft von `Tools/temporal_budget.py`.
Kurz: Vollbild-Helligkeit ≤3 Hz, Farbwechsel ≤2 Hz, Kamera/Geometrie ≤4 Hz,
feines Detail ≤8 Hz. Bei `sin(time*K)` ist die Frequenz `K/(2π)`, also
**K ≤ 25 für Globales, K ≤ 50 für feines Detail**.

- Musikalisch statt fest verdrahtet: `sin(audioBeatPhase * 6.2831853 * N)` gibt
  exakt N Zyklen pro Beat, folgt dem Tempo und ist bei ganzzahligem N über den
  0→1-Wrap **stetig**.
- `exp(mod(t, K))` als zyklischer Zoom ist ein Sägezahn — beim Wrap springt der
  Zoom um `e^K` (bis ×403). Stattdessen ein Raised-Cosine über dieselbe Periode:
  `zc = 0.5 - 0.5*cos(6.2831853 * fract(t*rate/K)); zoom = exp(zc*K);`
  stetig in Wert **und** Geschwindigkeit, kostet nichts.

### Messen: zwei Fallstricke

- Der Recorder schafft nur ~10–15 fps. Alles über ~5–7 Hz **aliast nach unten**
  und sieht dann ruhig aus — ein Render-Scan kann Flackern grundsätzlich nicht
  ausschließen. Frequenzen deshalb statisch aus dem GLSL lesen.
- `jump`/`hueJump` in `scene_metrics.py` werden **angezeigt, aber nie geflaggt**:
  dieselbe Szene zweimal gerendert ergibt völlig andere Werte, weil die App pro
  Lauf ein anderes Foto zieht und die Überblendung die Frame-Differenz
  dominiert. Auch `luma` schwankt dadurch um ±0.1 zwischen Läufen.
