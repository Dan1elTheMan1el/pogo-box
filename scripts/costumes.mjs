// What costumes are called. The game only has codes ("Spring 2026 A"), so these come from looking at each picture.
// One the list doesn't have yet falls back to its code.

/** By the game's costume number. [name, {species: another name}] where one number is worn as different things. */
const WORN = {
  1: "Santa hat", 2: "Party hat", 3: "Ash's cap", 4: "Witch hat", 5: ["Summer hat", { 7: "Squirtle Squad", 8: "Squirtle Squad", 9: "Squirtle Squad" }], 6: "Fragment cap",
  7: "Flower crown", 8: ["Beanie", { 234: "Holiday outfit" }], 9: "Detective hat", 10: "Straw hat", 11: ["Red party hat", { 20: "Green party hat", 202: "Green party hat", 265: "Green party hat" }],
  12: ["Flower crown", { 25: "Flower hat" }], 13: "Safari Zone hat", 14: "Pikachu visor", 16: "Fashion outfit", 22: "Charizard hat", 23: "Umbreon hat", 24: "Rayquaza hat", 25: "Lucario hat",
  27: "World cap", 28: "New Year's hat", 47: "Meloetta hat", 48: "Fashion outfit", 49: "Halloween Mischief", 50: "Lucas's hat", 51: "Dawn's hat", 52: "Holiday outfit", 53: "TCG cap", 54: "New Year's outfit",
  55: ["Gracidea flower", { 143: "Cowboy hat" }], 56: "Cake hat", 57: ["Spooky Festival", { 50: "Fashion outfit", 51: "Fashion outfit" }],
  58: ["Cempasúchil crown", { 94: "Spooky Festival", 359: "Fashion outfit" }], 59: "Holiday hat", 60: "Party top hat", 61: "May's bow", 62: "Brendan's hat", 63: "Cherry blossoms",
  64: "Blanche accessory", 65: "Candela accessory", 66: "Spark accessory", 67: "Nightcap", 68: "Explorer hat", 69: "Detective hat 2023", 70: ["Fashion outfit", { 104: "Cempasúchil crown", 105: "Cempasúchil crown" }],
  71: "Tricks & Treats", 72: "Detective hat", 73: "Holiday outfit", 74: "Ribbon", 75: "Flower crown", 77: "Visor", 78: "Red party hat", 79: "Halloween outfit", 80: "Holiday outfit", 81: "Fashion outfit",
  82: "Liko's hat", 83: "Crown", 84: "Indonesia jersey", 85: ["Witch hat", { 714: "Headband", 715: "Headband" }],
};

/** By the form's code, for costumes the game counts as forms. */
const FORMS = {
  BULBASAUR_FALL_2019: "Shedinja costume", CHARMANDER_FALL_2019: "Cubone costume", SQUIRTLE_FALL_2019: "Yamask costume", PIKACHU_FALL_2019: "Mimikyu costume",
  PIKACHU_VS_2019: "Pikachu Libre", PIKACHU_COSTUME_2020: "Flying", PIKACHU_ADVENTURE_HAT_2020: "Explorer", PIKACHU_WINTER_2020: "Winter Carnival", PIKACHU_KARIYUSHI: "Kariyushi shirt",
  PIKACHU_POP_STAR: "Pop Star", PIKACHU_ROCK_STAR: "Rock Star", PIKACHU_FLYING_5TH_ANNIV: "Flying, 5 balloon", PIKACHU_FLYING_OKINAWA: "Flying Okinawa", PIKACHU_GOFEST_2022: "Shaymin scarf",
  PIKACHU_TSHIRT_01: "Green T-shirt", PIKACHU_TSHIRT_02: "Purple T-shirt", PIKACHU_TSHIRT_03: "Batik shirt", PIKACHU_JEJU: "Blue T-shirt",
  PIKACHU_FLYING_01: "Flying, green", PIKACHU_FLYING_02: "Flying, purple", PIKACHU_FLYING_03: "Flying, orange", PIKACHU_FLYING_04: "Flying, red",
  PIKACHU_GOTOUR_2024_A: "Lucas's hat", PIKACHU_GOTOUR_2024_A_02: "Dawn's hat", PIKACHU_GOTOUR_2024_B: "Rei's cap", PIKACHU_GOTOUR_2024_B_02: "Akari's kerchief",
  PIKACHU_GOTOUR_2025_A: "Hilbert's hat", PIKACHU_GOTOUR_2025_A_02: "Hilda's hat", PIKACHU_GOTOUR_2025_B: "Nate's visor", PIKACHU_GOTOUR_2025_B_02: "Rosa's visor",
  PIKACHU_GOTOUR_2026_A: "Red's hat", PIKACHU_GOTOUR_2026_A_02: "Leaf's hat", PIKACHU_GOTOUR_2026_B: "Ethan's hat", PIKACHU_GOTOUR_2026_B_02: "Lyra's hat", PIKACHU_GOTOUR_2026_C: "Calem's hat", PIKACHU_GOTOUR_2026_C_02: "Serena's hat",
  PIKACHU_HORIZONS: "Captain", PIKACHU_GOFEST_2024_STIARA: "Sun crown", PIKACHU_GOFEST_2024_MTIARA: "Moon crown", PIKACHU_DIWALI_2024: "Saree", PIKACHU_KURTA: "Kurta",
  PIKACHU_GOFEST_2025_GOGGLES_RED: "Dapper, red", PIKACHU_GOFEST_2025_GOGGLES_BLUE: "Dapper, blue", PIKACHU_GOFEST_2025_GOGGLES_YELLOW: "Dapper, yellow",
  PIKACHU_GOFEST_2025_MONOCLE_RED: "Formal, red", PIKACHU_GOFEST_2025_MONOCLE_BLUE: "Formal, blue", PIKACHU_GOFEST_2025_MONOCLE_YELLOW: "Formal, yellow",
  PIKACHU_SUMMER_2023_A: "Green gem crown", PIKACHU_SUMMER_2023_B: "Aqua gem crown", PIKACHU_SUMMER_2023_C: "Pink gem crown", PIKACHU_SUMMER_2023_D: "Yellow gem crown", PIKACHU_SUMMER_2023_E: "Purple gem crown",
  PIKACHU_DOCTOR: "PhD", PIKACHU_WCS_2022: "Worlds 2022", PIKACHU_WCS_2023: "Worlds 2023", PIKACHU_WCS_2024: "Worlds 2024 snorkel", PIKACHU_WCS_2025: "Worlds 2025 jacket", PIKACHU_WCS_2026: "Worlds 2026",
  PIKACHU_BB_2026: "Baseball shirt", PIKACHU_VISOR_2026: "Marathon visor", PIKACHU_FOSSIL_2026: "Excavator", PIKACHU_GOFEST_2026_CAP_BLUE: "Mystic cap", PIKACHU_GOFEST_2026_CAP_RED: "Valor cap", PIKACHU_GOFEST_2026_CAP_YELLOW: "Instinct cap",
  PIKACHU_ANNIVERSARY_2026: "Willow's assistant", PIKACHU_PXP_2026: "Cosmog spacesuit", PIKACHU_GLASS_HELMET_2026: "Astronaut", PIKACHU_K_2026_A_01: "Hanbok", PIKACHU_HALLOWEEN_2026: "Hat and capelet",
  PIKACHU_ANNIVERSARY_2026_MALAYSIA_01: "PokéXciting! Malaysia", PIKACHU_ANNIVERSARY_2026_SINGAPORE_01: "PokéXciting! Singapore", PIKACHU_ANNIVERSARY_2026_TAIWAN_01: "PokéXciting! Taiwan",
  PIKACHU_ANNIVERSARY_2026_PHILIPPINE_01: "PokéXciting! Philippines", PIKACHU_ANNIVERSARY_2026_THAILAND_01: "PokéXciting! Thailand",
  CHARMANDER_GOGGLES_2026: "Friede's goggles", CHARMELEON_GOGGLES_2026: "Friede's goggles", CHARIZARD_GOGGLES_2026: "Friede's goggles", CATERPIE_GOFEST_2026: "Poké Ball hat",
  ZUBAT_HALLOWEEN_2026_01: "Top hat", GOLBAT_HALLOWEEN_2026_01: "Top hat", CROBAT_HALLOWEEN_2026_01: "Top hat", PSYDUCK_SWIM_2025: "Swim ring", MACHAMP_WILDAREA_2026_01: "Modern jacket",
  SLOWPOKE_2020: "2020 glasses", SLOWBRO_2021: "2021 glasses", SLOWKING_2022: "2022 glasses", GENGAR_COSTUME_2020: "Banette costume", SABLEYE_COSTUME_2020: "Litwick costume", LAPRAS_COSTUME_2020: "Scarf",
  DITTO_SPRING_2026_A: "Pokopia cap", DITTO_SPRING_2026_B: "Pokopia hat", EEVEE_GOFEST_2024_STIARA: "Sun crown", EEVEE_GOFEST_2024_MTIARA: "Moon crown", ESPEON_GOFEST_2024_SSCARF: "Sun scarf", UMBREON_GOFEST_2024_MSCARF: "Moon scarf",
  AERODACTYL_SUMMER_2023: "Satchel", SNORLAX_WILDAREA_2024: "Studded jacket", BEWEAR_WILDAREA_2025: "Wilderness cape", CORSOLA_SPRING_2026: "Pink sunglasses",
  DELIBIRD_WINTER_2020: "Holiday ribbon", CUBCHOO_WINTER_2020: "Holiday ribbon", BEARTIC_WINTER_2020: "Holiday ribbon", SUDOWOODO_WINTER_2025: "Holiday outfit", CHARJABUG_WINTER_2025: "Holiday outfit", VIKAVOLT_WINTER_2025: "Holiday outfit",
  TANGELA_WINTER_2026_01: "Holiday outfit", TANGROWTH_WINTER_2026_01: "Holiday outfit", WOOPER_PALDEA_WINTER_2026_01: "Paldean holiday outfit", CLODSIRE_WINTER_2026_01: "Holiday outfit",
  SINISTEA_P_HALLOWEEN_2026_01: "Bow, Phony", SINISTEA_A_HALLOWEEN_2026_01: "Bow, Antique", POLTEAGEIST_P_HALLOWEEN_2026_01: "Bow, Phony", POLTEAGEIST_A_HALLOWEEN_2026_01: "Bow, Antique",
  FALINKS_GOFEST_2025_TRAIN_CONDUCTOR: "Train conductor", GIMMIGHOUL_COIN_A1: "9th anniversary coin", GIMMIGHOUL_COIN_A2_2026: "10th anniversary coin",
};

/** Pictures the game has of costumes that never came out: "species_costume". */
export const NEVER_OUT = new Set(["150_3", "249_3", "172_6"]);

const WORDS = [[/ Noevolve\b/, ""], [/\bGofest\b/, "GO Fest"], [/\bGotour\b/, "GO Tour"], [/\bWildarea\b/, "Wild Area"], [/\bTcg\b/, "TCG"], [/\bWcs\b/, "Worlds"],
  [/\bTshirt\b/, "T-shirt"], [/\bAnniv\b/, "Anniversary"], [/^Copy 2019$/, "Clone"], [/ 0(\d)$/, " $1"], [/ 1$/, ""]];
/** "Gofest 2027 A" -> "GO Fest 2027 A" */
export const plainLabel = (name) => (name === "A" ? "Armored" : WORDS.reduce((s, [a, b]) => s.replace(a, b), name));

export function wornLabel(id, dex, name) {
  const w = WORN[id];
  return Array.isArray(w) ? w[1][dex] ?? w[0] : w ?? plainLabel(name ?? `Costume ${id}`);
}
export const eventLabel = (proto, name) => FORMS[proto] ?? plainLabel(name);
export const NAMED_FORMS = Object.keys(FORMS);
