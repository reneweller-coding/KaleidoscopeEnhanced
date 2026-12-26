# Vorschläge vom 25.12.2026: gegenständliche Szenen, Labore, Musik, Code

Stand vor der Umsetzung; was daraus wurde, steht in docs/engine-internals.md, Abschnitte (120) bis (142). Jeder Vorschlag nennt den Beleg und den Aufwand (S klein, M mittel, L groß).

## 1. Die gegenständlichen Szenen ohne 3D-Modell

Gesichtet: alle 2413 Szenen ohne 3D-Modell auf Übersichten, die 277 gegenständlichen davon einzeln in groß.

| Gruppe | Szenen | Vorschlag |
|---|---|---|
| grob generierte Landschaften, Tiere, Figuren, Schautafeln | 125 | entfernen |
| Themen, die eine echte 3D-Szene schon besser zeigt | 12 | entfernen |
| gute Idee, schwaches Bild | 13 | mit eigenen 3D-Modellen neu bauen |
| sauber gemachte Postkarten | 26 | nur noch in Cinematic, Allround und Komplett |
| Hallen, Gewölbe, Lichtinstallationen, Tunnel, Weltraum | 101 | bleiben |

82 der 125 groben Szenen stammen aus den Runden vom 3. und 4. September, 26 aus dem August, 17 vom 29./30. September.

Was das kostet (60 Stunden Szenenplan je Preset, simuliert): Die 125 groben Szenen bekommen in Ambient 2,3 % der Zeit,
in Cinematic 4,1 %, Noir 3,6 %, Electronic und Club 0,7 %, SpaceAmbient 0,6 %, Downtempo 0,3 %, Psytrance 0,1 % und
Psychedelic fast nichts. Wo ein Preset unter 400 Szenen fällt (Cinematic, SpaceAmbient), füllt
`Tools/make_genre_configs.py` mit den nächstbesten auf. Es entfallen 216 Dateien mit rund 39.900 Zeilen Shader-Code
und 411 Katalogbilder.

**Entfernen, grob (125):**
AbacusBeadCount, AttentionHeadRibbons, Aurora, AuroraBorealisOverFjord, BatExodusSunset, BeeWaggleDance,
BioluminescentBreakingWave, BlacksmithSparks, BobbinLacePillow, BuildUpAvalanche, BuildUpPressureChamber,
CalligraphyBrushStrokes, CameraObscuraRoom, CaveDiversTorches, CavitationCloudPropeller, CenoteLightShaft,
CentroidSunArc, CherryBlossomFront, ChordRailwaySwitches, ConcertCrowd, CoralGrowth, CoralReefFluorescence,
DeepSeaVentsEcosystem, DolomitesAlpenglow, DragonFlight, DrumSkin, EclipseLeafCrescents, EmbroideryHoopStitches,
EscalatorHallCrossing, EscherRelativityMatrix, EuropaChaosTerrain, ExoplanetOcean, FastRadioBurstDispersion,
FataMorganaMirage, FogbowMoor, FogBridgeTowers, FormantVowelSpace, FrescoRestorationReveal, GaltonBoardBeads,
GlacierCalvingFront, GlacierTessellation, GlassblowerGather, GrowthTree, HaboobDustWall, HarmonicChangeLightning,
HologramGauze, HurricaneEyeWall, IcebergWaterline, IlluminatedManuscript, IoVolcanicPlumes,
JellyfishBioluminescenceAbyss, JukeboxBubbleTubes, KarstPeaksMist, KelvinHelmholtzCloudWaves, KeyChangeSeasons,
KilnGlazeCrystals, KiteFestival, KnittingRowsGrow, LaserHarpBeams, LenticularCloudStack, MangroveRootsTide,
MayflyStreetLamps, MelodyRidgeline, MelodyScript, MonarchRoostTree, MoodWeatherValley, MoonriseSkyline,
MuonTomographyPyramid, NeonHighwayDrive, NighthawksDiner, NoctilucentClouds, Ocean, OceanNight, PenguinHuddleRotation,
PermafrostPolygons, PhraseSkyscraper, PhraseTideBeach, PianoRollWaterfall, PivotIrrigationCircles, PulsarLighthouse,
QuiltBlockPatchwork, RapeseedStormLight, RegattaSpinnakers, RibosomeAssemblyLine, RiceTerracesDawn, SalarMirrorFlats,
SalmonRunFalls, SciFiHUD, SectionStrataCanyon, SelfSimilarityTerrain, ShadowForest, ShelfCloudPrairie,
SidechainLungBreath, SilenceSnowfallHush, SlotMachineReels, SmokeHall, SpillwayGateRelease, SpirographGearDraw,
SpriteElvesUpperLightning, StadiumFloodlights, StereoSearchlights, StereoWidthCanyon, SubwayMapPulse,
SundialShadowSweep, SundogHaloSky, TaikoSilhouettes, TeslaLightningTree, TessellatedLavaLake, TessellatedOcean,
ThermalIronbowStreet, TidePoolRefraction, TitanMethaneRain, TransitLightCurveStars, TravertineTerracePools,
TurtleHatchlingsMoon, UkiyoeWaveWoodblock, VolcanicLightningPlume, VolcanoIsland, VolumetricFire, WaterStriderDimples,
WaveformRiver, WeldingArcSeam, WhirlingDervishes, WildebeestDust, XrayLuggageBelt

**Entfernen, gibt es schon besser (12):**
AsteroidRubblePileTumble (AsteroidMiningBase, CometHarvest), Blueprint (ExplodedViewDiagram), CryosleepChamber (SleeperHold), ExoplanetRings (RingPlaneCrossing), GasGiantCloudCity (CloudHarbour), GearWorks (MeshGearTrain), GlassVesselsOIT (ersatzlos), HourglassSandFall (ersatzlos), LidarSweepPointCloud (Condensation, Dissolve), PlanetaryRingRings (RingPlaneCrossing), TapeReelEcho (SpectroDevice), TerraformingColony (DownsideBase, CraterTown)

**Postkarten (26):**
AnticrepuscularRays, BassRiverOfLight, BellFieldRings, BlackSandBeachWaves, BlueHourSkylineMirror, CometOverLake,
DesertMilkyWayArch, EarthriseLunar, EpoxyWaves, FifthsCircleHalls, FireflyForestSync, FrostFernsSunrise,
GrandPrismaticAerial, KoiPondAbove, LavenderRowsSunset, LightPillarsCity, LightScoreFlythrough, MonetLilyPond,
NeonPoolNight, RooftopRainTokyo, RunwayApproachLights, StormLighthouse, TulipFieldsAerial, UVMineralsGlow,
VirgaCurtains, WaterfallCurtainRainbow

### Neu mit 3D-Modellen

Im Stil der Weltraumszenen: dunkel, riesig, Lichter im Dunst, ein Flug statt eines Standbilds. Alle Modelle eigene
Entwürfe aus `Tools/workshop`, als neues Paket (models-v6).

| Thema | Musik | ersetzt |
|---|---|---|
| Windpark im Nebelmeer bei Nacht | rote Warnlichter laufen im Takt durch die Reihen | WindTurbineFieldDusk |
| Teilchendetektor, zwölffach symmetrisch | jeder Schlag eine Kollision, die Spuren sind die Töne, die Ringe das Spektrum | neu |
| Hängebrücke, Flug zwischen den Seilen | jedes Seil eine Tonhöhe | SuspensionBridgeCables, LaserHarpBeams, FogBridgeTowers |
| Riesenrad bei Nacht, durchflogen | Lichterketten zeigen das Schlagmuster | FerrisWheelNight |
| Ballonglühen, Hüllen tragen die Fotos | Brenner auf den Schlag | HotAirBalloonDawn |
| Spieldose, riesig | Zungen sind die Töne; gut für Einzeltöne über einem Drone | MusicBoxCylinder |
| Planetenuhrwerk | Ringe laufen mit Takt, Phrase und Abschnitt | OrreryBrass |
| Modularsynthesizer als endlose Wand | Kabel und Lampen zeigen die Klanglagen | ModularSynthPatchbay |
| Wald mit Glühwürmchen | sie finden zum gemeinsamen Takt | BambooGroveWind, ShadowForest, MangroveRootsTide |
| Kaleidozyklus, die Fotos auf den Flächen | stülpt sich mit der Phrase | KaleidocycleFold |
| Fischschwarm um den Wal | Dichte und Wendungen folgen dem Klang | BaitBallVortex |
| Fallblätter als endloses Feld | jedes Blatt ein Stück Foto, blättert im Schlagmuster | SplitFlapDepartureBoard |
| Murmelbahn durch den Raum | Kugeln laufen im Raster des Takts | MarbleRunTrack |

SuperbloomOpening entfällt, wenn kein überzeugendes Blumenmodell gelingt. Weitere Maschinen, die von selbst ein Mandala
sind: Turbinenhalle, Tunnelbohrkopf, astronomische Uhr, Kuppel einer Sternwarte.

## 2. Labore

**L1. Fotos ohne Rand (M, größter Hebel).** Greift eine Abbildung über das Foto hinaus, wird es gespiegelt fortgesetzt.
Das erzeugt Schmetterlingsmuster, die keine Transformation gewollt hat. Gemessen mit einem grün gerahmten Foto in drei
Läufen von je fünf Minuten: Der Fotorand liegt in 44, 51 und 67 % der Zeit sichtbar mitten im Bild (am häufigsten in
Mosaik, Fluss und Tunnel). Statt zu spiegeln wird das Foto aus Stücken seiner selbst fortgesetzt, verbunden entlang der
Linie, auf der sie sich am wenigsten unterscheiden (Image Quilting, Efros und Freeman 2001). Probe an sechs Fotos:
Bei Flächen (Steine, Risse, Farbe) ist keine Naht zu sehen; bei einem einzelnen Motiv wird es eine Tapete, dort muss
das ganze Foto eine Kachel bleiben oder die Spiegelung bestehen. Offen: Rechenzeit beim Laden, Umbau der Pässe, die
heute auf 0..1 zurückspiegeln. Gewollte Spiegelungen bleiben.

**L2. Eine Welt mit Gedächtnis (M bis L).** Das Bild lebt aus seinem letzten Zustand: Es wächst, verwittert, wird
weggespült und heilt zum Foto zurück. Kein Labor hat heute einen Zustand, nur einzelne Szenen. Muss streng auf Flackern
geprüft werden.

**L3. Der Rhythmus schreibt die Struktur (M, braucht B1).** Jedes Stück eines Mosaiks, jeder Ring eines Tunnels bekommt
einen Platz im Schlagmuster und bewegt sich zu seinem Schlag.

**L4. Laborplaneten (M).** Die Laborwelt als Oberfläche von Monden und Planeten, an denen man vorbeifliegt. Die Pässe
des 2D-Labors können schon von jeder Koordinate ausgehen (Tunnelwand, 3D-Körper).

**L5. Eine Reise durch mehrere Labore (S bis M).** Drei bis fünf Labore mit demselben Foto, übergeben in dem Moment, in
dem das Foto ganz steht. Baut auf dem VoyagePlanner auf.

## 3. Rhythmische Musik

**B1. Das Schlagmuster lernen (M).** 16 Plätze je Takt für Bassdrum, Snare und Hi-Hat. Gemessen an sieben Titeln: Das
Muster der letzten vier Takte sagt 72 bis 85 % der tiefen, 60 bis 89 % der mittleren und 77 bis 97 % der hohen Schläge
voraus (Ähnlichkeit 0,72 bis 0,99, Zufall 0); 4 bis 39 % der Vorhersagen sind falsch. Damit bekommt jeder Schlag einen
Ort statt nur eines Aufleuchtens, die Hi-Hat wird sichtbar, und Fills fallen als Abweichung auf. Heute führen nur
einzelne Szenen ein solches Raster, jede für sich (etwa StepEnergyCartogram).

**B2. Auf den Wechsel zulaufen (S).** `audioPhraseLeft`, die Zeit bis zum Ende der Phrase, wird berechnet und liegt an
jedem Shader an; keine einzige Szene benutzt sie.

**B3. Die Basslinie als eigene Stimme (M).** Töne und Rhythmus statt nur Pegel. Noch nicht gemessen, wie sicher sie
sich aus fertigen Titeln lesen lässt; das käme zuerst.

## 4. Ambient und Drone

**A1. Klanglagen lernen (M).** In einem Drone bewegt sich die Gesamtlautstärke in zehn Sekunden nur um 1,6 bis 2,5 dB,
ein einzelner Teilton um 3,5 bis 5,3 dB. In den Presets reagieren 87 % (Ambient) und 95 % (SpaceAmbient) der Szenen auf
die Gesamtlautstärke, aber nur 1 bis 2 % darauf, welche Töne klingen (auf das Spektrum 23 und 44 %). Fünf Lagen, aus den letzten 40 Sekunden gelernt,
beschreiben 57 bis 84 % dessen, was der Klang in den nächsten fünf Sekunden tut; die Gesamtlautstärke 1 bis 6 % (bei
einem Sequencer-Stück 25 %). Jede Lage bekommt ihren eigenen Schleier, ihre eigene Tiefe oder ihr eigenes Stück der
Laborwelt und kommt und geht mit ihr.

**A2. Die eigenen Synths sagen, was sie spielen (M, in zwei Programmen).** Heute melden sie Takt, Tonart und Szene, je
nach Synth auch Abschnitte und Drops. Dazu kämen Töne und Klanglagen: Jeder einzelne Ton über einem Drone wäre dann
sicher im Bild, live und in den Videos aus Heliacal.

**A3. Ein Bild, das mit dem Stück wächst (M, braucht L2).** Über zehn bis sechzig Minuten entsteht ein einziges Bild,
statt dass viele wechseln.

## 5. Programm

**P1. Reisen über den ganzen Abend (S bis M).** Heute erzählen drei bis fünf Szenen am Stück von einem Schiff. Dasselbe
Schiff könnte Stunden später wieder auftauchen, ein Kapitel weiter: Abflug, Sprung, Havarie, Reparatur, Heimkehr.

## 6. Code

| | Befund | Vorschlag | Aufwand |
|---|---|---|---|
| C1 | Eine Szene steht in rund 17 Dateien; entfernt wird von Hand | ein Werkzeug, das eine Szene überall austrägt und prüft | S |
| C2 | 67 Audio-Eingänge im Programm, 59 im Editor, 49 in der Anleitung, 40 in der Doku-Tabelle | eine Tabelle, aus der alle Listen entstehen | M |
| C3 | EffectShader.cpp: 6965 Zeilen, gut die Hälfte davon Labor-Regie (nach Funktionen gezählt) | die Labore in ein eigenes Modul | M |
| C4 | `AudioAnalyzer::processBlock`: 2281 Zeilen in einer Funktion | in Stufen zerlegen, vor B1 und A1, Ausgabe bitgleich geprüft | M |
| C5 | 70 Python-Werkzeuge (8657 Zeilen) sind Einmal-Patches oder werden nirgends genannt | durchsehen und löschen, die Git-Historie behält sie | S |

In Ordnung und kein Anlass zum Umbau: die gemeinsame Nutzung der Quellen durch Programm und Editor, der Selbsttest mit 290
Prüfungen, der Bildvergleich der Labore und die Prüfung des Szenenplans. Sie sind das Netz, das C3 und C4 erst erlaubt.

## 7. Geprüft und verworfen

- **Schwebungen zwischen Teiltönen zeigen:** nur 2 bis 6 von 25 bis 39 langen Teiltönen eines Drones schweben messbar.
- **Alle gegenständlichen Szenen neu bauen:** zu viel Arbeit für Themen, die auch gut gemacht nicht zum Rest passen.

## 8. Reihenfolge

1. Aufräumen: C1, dann die 137 Szenen entfernen und die Postkarten aus den Musik-Presets nehmen.
2. L1, Fotos ohne Rand.
3. C4, danach B1 und A1; dann L3.
4. Neue 3D-Szenen, zuerst Teilchendetektor und Windpark.
5. L2, A2 und der Rest nach Gefallen.
