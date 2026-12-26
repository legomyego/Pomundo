import type { PrivacyText } from "./types";

export const lv: PrivacyText = {
  unknown: "kontaktinformācija vēl nav norādīta",
  sections: [
    {
      title: "Kas atbild par datiem",
      lines: ["{operator}. Šeit var vērsties ar jebkuru jautājumu vai lūgumu par saviem datiem."],
    },
    {
      title: "Kas tiek glabāts",
      lines: [
        "Konts: e-pasts un vārds no Google. Google paroli lietotne neredz. Google nodod arī saiti uz profila attēlu, lietotne to neizmanto.",
        "Dienasgrāmata un ķermenis: ēdiens un ūdens pa dienām, svars, mērījumi, dzimums, dzimšanas datums, augums, aktivitāte, mērķis un dienas norma.",
        "Mājas: receptes, krājumi, pirkumu saraksts, pirkumu cenas, plāni.",
        "Sarakste: ziņas ģimenei, trenerim un klientiem, foto un ēdiena piedāvājumi tajās un atzīme, ka piedāvājums noderēja.",
        "Tehniskie dati: ielūgums, ar kuru reģistrējāties, jūsu piekrišanas laiks, atgādinājumu iestatījumi, mākslīgā intelekta un meklēšanas pieprasījumu skaits dienā, lietotnes kļūdas bez ēdiena un svara.",
      ],
    },
    {
      title: "Kāpēc un uz kāda pamata",
      lines: [
        "Dati vajadzīgi tikai lietotnes darbībai: vest dienasgrāmatu, aprēķināt normu, piemeklēt ēdienu, sūtīt jūsu ieslēgtos atgādinājumus.",
        "Svars, mērījumi un uzturs var tikt uzskatīti par veselības datiem. Tos apstrādā ar jūsu nepārprotamu piekrišanu (VDAR 9. panta 2. punkta a) apakšpunkts), pārējais vajadzīgs paša pakalpojuma sniegšanai (6. panta 1. punkta b) apakšpunkts). Kļūdu žurnāls un dienas limiti aizsargā pakalpojuma darbību (6. panta 1. punkta f) apakšpunkts).",
        "Reklāmas nav, dati netiek pārdoti. Automātiski lēmumi par jums netiek pieņemti: normas un padomi ir tikai ieteikums, nevis medicīniska rekomendācija.",
      ],
    },
    {
      title: "Kas vēl redz datus",
      lines: [
        "Jūsu ģimenes locekļi lietotnē redz kopīgos krājumus, pirkumu sarakstu, krājumu vēsturi, jūsu vārdu un to, ko atlikāt ēdienam: ēdiena nosaukumu un dienu. Dienasgrāmatu, svaru un normas viņi neredz.",
        "Treneris, ja esat ievadījuši viņa kodu, redz vārdu, normas, ēdienreižu nosaukumus un dienu kopsummas. Atsevišķus ierakstus, svaru un krājumus viņš neredz.",
        "Ziņas, foto un piedāvājumus redz tikai sarunas dalībnieki: ģimenei ir kopīga saruna, trenerim un klientam sava. Jauns cilvēks ģimenē neredz to, kas rakstīts pirms viņa. Mākslīgais intelekts saraksti nesaņem.",
        "Lietotnes administrators pārvalda datubāzi un tehniski var atvērt tajā esošos datus. Viņš to dara tikai, lai novērstu kļūmi vai izpildītu jūsu lūgumu.",
      ],
    },
    {
      title: "Kādi pakalpojumi ir iesaistīti",
      lines: [
        "Supabase glabā datubāzi, sarakstes foto un kontus. Vercel nodrošina lietotnes darbību tīmeklī. Google apstiprina ieeju.",
        "Cloudflare Workers AI atbild, kad izmantojat mākslīgo intelektu: tam tiek nosūtīts jūsu jautājums, etiķetes foto, atbildei vajadzīgie dienasgrāmatas ieraksti, normas, receptes un krājumi. Vārds, e-pasts un svars netiek sūtīti, ja vien neierakstāt tos jautājumā. Ja esat pieslēguši savu mākslīgo intelektu (OpenRouter, OpenAI vai Claude), jautājumi tiek sūtīti tam.",
        "Open Food Facts un USDA saņem svītrkodu vai produkta nosaukumu, bet neuzzina, kas jautāja. Receptes vietne redz mūsu servera, nevis jūsu pieprasījumu.",
        "Paziņojumus piegādā jūsu pārlūka vai tālruņa pakalpojums (Apple, Google vai Mozilla). Paziņojumā par ziņu ir tikai sūtītāja vārds, bez teksta un ēdieniem.",
        "Daļa šo uzņēmumu atrodas ASV. Dati turp tiek nodoti pēc ES noteikumiem: ar līguma standartklauzulām vai EU-US Data Privacy Framework.",
      ],
    },
    {
      title: "Cik ilgi dati tiek glabāti",
      lines: [
        "Kamēr jums ir konts. Kad to izdzēšat, dati uzreiz tiek dzēsti no datubāzes un tos nevar atgūt. Pakalpojumu tehniskajās kopijās tie var palikt vēl īsu laiku.",
        "Ziņu var izdzēst visiem sarunas dalībniekiem. Sarakste ar treneri tiek dzēsta, kad pārtraucat darbu, bet ģimenes sarunu jūs vairs neredzat pēc iziešanas no tās. Jūsu ziņas ģimenei glabājas, kamēr pastāv ģimene un jūsu konts.",
        "Foto sarakstē glabājas 7 dienas, pēc tam fails tiek dzēsts. Ja ziņu, sarunu vai kontu izdzēš agrāk, foto uzreiz vairs nevar atvērt, bet fails tiek dzēsts divu stundu laikā. Uzņemšanas vietu un laiku lietotne izņem no foto pirms sūtīšanas.",
        "Kopīgie krājumi un pirkumu saraksts paliek jūsu ģimenei. Jūsu pievienots produkts, ko ģimene izmanto, paliek tai bez saiknes ar jums.",
        "Kļūdu žurnāls tiek dzēsts pēc 30 dienām, neizmantoti ielūgumi zaudē spēku pēc 14 dienām.",
      ],
    },
    {
      title: "Kas atrodas jūsu ierīcē",
      lines: [
        "Dienasgrāmatas kopija, lai lietotne darbotos bez interneta, melnraksti, sarakste ar mākslīgo intelektu un iestatījumi, kā arī sīkdatnes ieejai un valodai. Izsekošanas sīkdatņu un analītikas nav.",
        "Izejot no konta, dienasgrāmata pazūd no ekrāna. Svešā ierīcē pēc iziešanas izdzēsiet arī vietnes datus pārlūkā.",
      ],
    },
    {
      title: "Jūsu tiesības",
      lines: [
        "Sadaļā “Profils un norma” var lejupielādēt visus savus datus un dzēst kontu, tātad arī atsaukt piekrišanu. Viss, kas darīts līdz atsaukšanai, paliek likumīgs.",
        "Datus var labot pašā lietotnē. Lai ierobežotu apstrādi, iebilstu pret to vai uzdotu jautājumu, rakstiet uz iepriekš norādīto adresi.",
        "Ja uzskatāt, ka ar datiem rīkojas nepareizi, varat iesniegt sūdzību uzraudzības iestādē. Latvijā tā ir Datu valsts inspekcija, dvi.gov.lv.",
      ],
    },
    {
      title: "Vecums un izmaiņas",
      lines: [
        "Lietotne ir paredzēta cilvēkiem no 18 gadu vecuma.",
        "Ja politika mainīsies pēc būtības, lietotne lūgs piekrišanu vēlreiz.",
      ],
    },
  ],
};
