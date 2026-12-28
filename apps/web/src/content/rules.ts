export interface RulesItem { label?: string; text: string }
export interface RulesSection { heading: string; paragraphs?: string[]; items?: RulesItem[] }
export interface RulesDoc { title: string; intro: string; sections: RulesSection[]; credit: string }

export const RULES: Record<'nl' | 'en', RulesDoc> = {
  nl: {
    title: "Spelregels Hexxen",
    intro: "Hexxen: een lokale, gezellige doch gevaarlijke variant op het welbekende spel 'Mexicaantje/Mexxen'.",
    sections: [
      {
        heading: "Voorbereiding",
        paragraphs: [
          "Hexxen wordt gespeeld met minimaal 2 en idealiter 4-6 spelers (inloop van nieuwe spelers kan te allen tijde, uitloop kan per ronde), 2 stevige dobbelstenen en voor ieder een gevuld glas drank (bij voorkeur bier, aanrader is Weihenstephaner 0.5L).",
        ],
      },
      {
        heading: "Speelwijze",
        paragraphs: [
          "Het doel van het spel is om in je beurt een zo hoog mogelijke score te behalen met de dobbelstenen.",
          "In de eerste ronde begint een willekeurige speler, in elke andere ronde begint de speler die het laatst aan de beurt was in de voorgaande ronde. 1 spel = 1 ronde.",
          "Een speler mag in zijn beurt 3x beide dobbelstenen werpen. De twee stenen vormen een score; het hoogste aantal ogen van de twee is het tiental, de laagste is de eenheid (bijvoorbeeld: 6+2 = 62, 3+5 = 53, 3+3 = 33).",
          "De speler moet minimaal 2x zijn stenen werpen, tenzij de eerste worp 21 is (zie magische worpen). Na deze worp mag de speler ervoor kiezen om te stoppen en zijn gegooide score te accepteren, of ervoor kiezen om nog eens te gooien in de hoop op een hogere score. Per beurt mag de speler 1 keer 1 dobbelsteen laten liggen, en de andere steen opnieuw werpen.",
          "De speler (bij gelijkspel: spelers) die aan het einde van 1 ronde de laagste score heeft, neemt 1 slok.",
        ],
      },
      {
        heading: "Magische worpen",
        paragraphs: ["Sommige worpen hebben een bijzondere eigenschap:"],
        items: [
          { label: "21", text: "Hoogst haalbare score van het spel (boven 66). Speler mag in de eerste worp stoppen op dit getal." },
          { label: "31", text: "Iedere speler behalve de werper drinkt 1 slok." },
          { label: "32", text: "1 gratis extra worp voor de speler." },
          { label: "11: Heks", text: "De speler wordt benoemd tot Heks: alle actieve spelers toosten (1 slok) op de benoeming van de nieuwe heks. Vanaf dit moment drinkt de Heks 1 slok bij elke geworpen dubbel, ongeacht welke speler deze geworpen heeft. Een nieuwe heks wordt pas benoemd bij de volgende geworpen 11, ook als de ronde eindigt." },
        ],
      },
      {
        heading: "Bijzondere regels",
        items: [
          { text: "Als een speler na zijn eerste worp alsnog besluit te stoppen op een getal anders dan 21, moet deze een slok nemen uit lafheid. Indien dit de laagste score blijkt, drinkt de speler alsnog 1 extra slok." },
          { text: "Een speler die een of beide dobbelstenen van tafel (of in een glas) werpt, dient 1 slok te nemen uit incapabelheid en gooit opnieuw. Ligt een steen schuin op tafel, dan kost dat 0 slokken en wordt alleen de schuine steen gratis opnieuw geworpen." },
          { text: "Tijdens het spel wordt fair play als norm gehanteerd. Het is niet de bedoeling dat een Heks de tafel tactisch verlaat kort na benoeming, of andere soortgelijke trucjes. De acceptabele norm voor het minimaal aantal spelrondes voor een nieuw benoemde Heks is 3." },
          { text: "Als de Heks voor de start van een ronde tussentijds (of permanent) afwezig raakt van het spel, zijn geworpen dubbels niet voor rekening van deze Heks. Er kan in de tussentijd wel een nieuwe Heks benoemd worden door de actieve spelers bij een 11-worp." },
          { text: "Er is geen limiet op geworpen 32's in 1 beurt. De '1x 1 steen vasthouden' regel reset niet." },
          { text: "Indien een actieve Heks opnieuw 11 gooit, wordt er alsnog getoost en drinkt de heks 1x." },
        ],
      },
    ],
    credit: "Hexxen en haar spelregels zijn opgesteld door Bjorn H. en uitbundig getest in samenwerking met Sam d.M. en Tobias K.",
  },
  en: {
    title: "Hexxen Rules",
    intro: "Hexxen: a local, cosy yet dangerous take on the well-known game 'Mexicaantje/Mexxen'.",
    sections: [
      {
        heading: "Preparation",
        paragraphs: [
          "Hexxen is played with at least 2 and ideally 4-6 players (new players can join at any time, players can leave between rounds), 2 sturdy dice and a full glass of your favourite drink each (preferably beer, we recommend Weihenstephaner 0.5L).",
        ],
      },
      {
        heading: "How to play",
        paragraphs: [
          "The goal of the game is to score as high as possible with the dice on your turn.",
          "In the first round a random player starts; in every other round the player who went last in the previous round starts. 1 game = 1 round.",
          "On your turn you may throw both dice up to 3 times. The two dice form a score: the higher number of pips is the tens digit, the lower is the units digit (for example: 6+2 = 62, 3+5 = 53, 3+3 = 33).",
          "You must throw at least twice, unless your first throw is 21 (see magic throws). After a throw you may choose to stop and accept your score, or throw again in the hope of a higher one. Once per turn you may leave 1 die on the table and re-throw the other one.",
          "The player (in case of a tie: players) with the lowest score at the end of a round takes 1 sip.",
        ],
      },
      {
        heading: "Magic throws",
        paragraphs: ["Some throws have a special power:"],
        items: [
          { label: "21", text: "The highest possible score in the game (higher than 66). You may stop on this number with your first throw." },
          { label: "31", text: "Every player except the thrower drinks 1 sip." },
          { label: "32", text: "1 free extra throw for the player." },
          { label: "11: Witch", text: "The player is appointed Witch: all active players toast (1 sip) to the appointment of the new Witch. From this moment on, the Witch drinks 1 sip for every double thrown, no matter who threw it. A new Witch is only appointed on the next 11 thrown, even if the round ends." },
        ],
      },
      {
        heading: "Special rules",
        items: [
          { text: "If a player decides to stop after their first throw on anything other than 21, they must take a sip for chickening out. If it turns out to be the lowest score, they drink 1 extra sip on top." },
          { text: "A player who throws one or both dice off the table (or into a glass) must take 1 sip for incompetence and throws again. If a die lands crooked on the table, it costs 0 sips and only the crooked die is re-thrown for free." },
          { text: "Fair play is the norm. A Witch is not supposed to tactically leave the table shortly after being appointed, or pull similar tricks. The accepted minimum for a newly appointed Witch is 3 rounds." },
          { text: "If the Witch becomes absent before the start of a round (temporarily or permanently), doubles thrown are not on this Witch. In the meantime, the active players can still appoint a new Witch on an 11." },
          { text: "There is no limit on 32s thrown in one turn. The 'hold 1 die once' rule does not reset." },
          { text: "If an active Witch throws 11 again, everyone still toasts and the Witch drinks once." },
        ],
      },
    ],
    credit: "Hexxen and its rules were created by Bjorn H. and extensively tested together with Sam d.M. and Tobias K.",
  },
};
