//! Vorlagen für neue Kampagnen: gefüllte Zufallstabellen, passender
//! Gegenstands-Filter und optional der Spielwelt-Kalender.

pub struct VorlagenTabelle {
    pub name: &'static str,
    pub entries: &'static [&'static str],
}

pub struct KampagnenVorlage {
    pub name: &'static str,
    pub kalender: bool,
    pub ausgeschlossen: &'static [&'static str],
    pub tabellen: &'static [VorlagenTabelle],
}

pub const VORLAGEN: &[KampagnenVorlage] = &[
    KampagnenVorlage {
        name: "fantasy",
        kalender: true,
        ausgeschlossen: &["schusswaffe", "modern", "elektronik", "sci-fi"],
        tabellen: &[
            VorlagenTabelle {
                name: "Wetter",
                entries: &[
                    "Klarer Himmel",
                    "Nieselregen",
                    "Dichter Nebel",
                    "Gewitter zieht auf",
                    "Schneidender Wind",
                    "Drückende Schwüle",
                    "Erster Frost",
                    "Wolkenbruch",
                ],
            },
            VorlagenTabelle {
                name: "Tavernennamen",
                entries: &[
                    "Zum Tanzenden Keiler",
                    "Der Einäugige Rabe",
                    "Goldener Krug",
                    "Zur Letzten Laterne",
                    "Der Durstige Zwerg",
                    "Silberne Harfe",
                    "Zum Schiefen Turm",
                    "Die Rostige Klinge",
                ],
            },
            VorlagenTabelle {
                name: "Gerüchte",
                entries: &[
                    "Im alten Steinbruch sollen nachts Lichter tanzen.",
                    "Der Bürgermeister trifft sich heimlich mit Fremden.",
                    "Eine Karawane ist spurlos verschwunden.",
                    "Im Brunnen am Markt hört man Stimmen.",
                    "Ein Drache wurde über den Bergen gesehen.",
                    "Die Kräuterfrau verkauft mehr als nur Tee.",
                    "Die Stadtwache nimmt Bestechung.",
                    "Unter dem Tempel gibt es einen vergessenen Keller.",
                ],
            },
            VorlagenTabelle {
                name: "Beute",
                entries: &[
                    "1W10 Silbermünzen",
                    "Ein angelaufener Siegelring",
                    "Heiltrank (trüb)",
                    "Eine Karte mit einem Kreuz darauf",
                    "Ein Dolch mit Runen",
                    "Ein versiegelter Brief",
                    "Kräuterbündel",
                    "Ein Beutel Edelsteinsplitter",
                ],
            },
        ],
    },
    KampagnenVorlage {
        name: "modern",
        kalender: false,
        ausgeschlossen: &["magie", "fantasy", "sci-fi"],
        tabellen: &[
            VorlagenTabelle {
                name: "Wetter",
                entries: &[
                    "Sonnig",
                    "Nieselregen",
                    "Nebel",
                    "Starkregen",
                    "Schwül und drückend",
                    "Glatteis",
                    "Sturmwarnung",
                    "Bewölkt",
                ],
            },
            VorlagenTabelle {
                name: "Kneipen",
                entries: &[
                    "Zum Goldenen Anker",
                    "Bar Neon",
                    "Eckkneipe Bei Rudi",
                    "Sky Lounge",
                    "Die Bahnhofsklause",
                    "Café Lindner",
                    "Club Kellerloch",
                    "Irish Pub O’Malley",
                ],
            },
            VorlagenTabelle {
                name: "Gerüchte",
                entries: &[
                    "Die Firma am Hafen entlässt heimlich Leute.",
                    "Ein Polizist lässt sich schmieren.",
                    "Im leerstehenden Kaufhaus brennt nachts Licht.",
                    "Eine Journalistin ist seit Tagen verschwunden.",
                    "Der Bürgermeister hat Spielschulden.",
                    "Auf dem Schwarzmarkt tauchen Waffen aus Armeebeständen auf.",
                    "Jemand verfolgt die Nachtschwester.",
                    "Im Stadtpark wurde etwas vergraben.",
                ],
            },
            VorlagenTabelle {
                name: "Beute",
                entries: &[
                    "1W100 Euro in bar",
                    "Ein Handy mit gesperrtem Bildschirm",
                    "Ein Schlüsselbund mit Anhänger einer Spedition",
                    "Eine Pistole ohne Seriennummer",
                    "Ein USB-Stick",
                    "Ein Notizbuch mit Telefonnummern",
                    "Eine Zugangskarte",
                    "Ein Pfandschein",
                ],
            },
        ],
    },
    KampagnenVorlage {
        name: "endzeit",
        kalender: true,
        ausgeschlossen: &["magie", "fantasy"],
        tabellen: &[
            VorlagenTabelle {
                name: "Wetter",
                entries: &[
                    "Staubsturm",
                    "Säureregen",
                    "Glühende Hitze",
                    "Aschefall",
                    "Kalte, klare Nacht",
                    "Strahlungswolke zieht vorbei",
                    "Trübe Dämmerung",
                    "Gewitter ohne Regen",
                ],
            },
            VorlagenTabelle {
                name: "Siedlungen",
                entries: &[
                    "Schrottburg",
                    "Die Tankstelle",
                    "Neu-Hoffnung",
                    "Rattenbau",
                    "Der Damm",
                    "Kraterstadt",
                    "Letzter Halt",
                    "Rostkirche",
                ],
            },
            VorlagenTabelle {
                name: "Gerüchte",
                entries: &[
                    "Im Norden gibt es sauberes Wasser.",
                    "Ein Bunker voller Vorräte wurde gefunden.",
                    "Die Raider sammeln sich zum Angriff.",
                    "Ein Arzt zieht durch die Ödnis.",
                    "Im alten Krankenhaus leben Mutanten.",
                    "Jemand kauft Kinder.",
                    "Ein Konvoi fährt noch nach Süden.",
                    "Die Funkstation sendet wieder.",
                ],
            },
            VorlagenTabelle {
                name: "Beute",
                entries: &[
                    "1W10 Kronkorken",
                    "Eine Dose Bohnen",
                    "Rostiges Werkzeug",
                    "Eine halbe Batterie",
                    "Munition (1W10 Schuss)",
                    "Ein sauberer Wasserfilter",
                    "Eine Gasmaske",
                    "Medikamente, abgelaufen",
                ],
            },
        ],
    },
];

pub fn finde_vorlage(name: &str) -> Option<&'static KampagnenVorlage> {
    VORLAGEN.iter().find(|v| v.name == name)
}
