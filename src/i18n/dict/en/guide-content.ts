// DRAFT — machine translation, needs human review (Phase 3)
/**
 * The pilgrim guide's words in English: a faithful translation of ../ar/guide-content.ts (no rulings added or
 * removed), with the meaning of every dua. To be reviewed by the campaign's sheikh before it is called final.
 * Fiqh terms keep their usual English forms: Ihram, Miqat, Talbiyah, Tawaf, Sa'i, Umrah, rak'ah.
 */
import type { TranslatedGuideContent } from '@/lib/guide'

export const guideContent = {
  surah: 'Al-Baqarah',
  steps: {
    ihram: {
      title: 'Ihram at the Miqat',
      body: [
        'Before Ihram the pilgrim takes a full bath (ghusl) and puts perfume on the body. A man wears two white sheets, a lower wrap (izar) and an upper sheet (rida\'); a woman wears her usual modest clothing.',
        'On reaching the Miqat he makes the intention in his heart to enter Umrah, and says: "Labbayka \'Umrah" (Here I am for Umrah). The supervisor will alert everyone well before the Miqat.',
      ],
    },
    talbiyah: {
      title: 'The Talbiyah on the way',
      body: ['The pilgrim says the Talbiyah often, from Ihram until Tawaf begins; a man says it aloud, and a woman says it quietly.'],
    },
    tawaf: {
      title: 'Tawaf: seven laps around the Ka\'bah',
      body: [
        'Each lap starts and ends at the Black Stone, with the Ka\'bah on the pilgrim\'s left. He touches the Stone or points to it and says "Allahu akbar", without pushing through the crowd.',
        'In this Tawaf it is Sunnah for a man to do idtiba\' (uncovering the right shoulder), and raml (walking briskly with short steps) in the first three laps.',
        'He supplicates and remembers Allah as he wishes; no lap has a set supplication of its own. It is Sunnah to say the following verse between the Yemeni Corner and the Black Stone.',
      ],
    },
    rakatain: {
      title: 'Two rak\'ahs behind Maqam Ibrahim',
      body: [
        'After Tawaf a man covers his shoulder and prays two rak\'ahs behind the Maqam if he can, otherwise anywhere in the mosque.',
        'It is Sunnah to recite Surah al-Kafirun after al-Fatihah in the first rak\'ah, and Surah al-Ikhlas in the second.',
      ],
    },
    zamzam: {
      title: 'Drinking Zamzam',
      body: ['The pilgrim drinks Zamzam water and supplicates as he wishes, for it is blessed water.'],
    },
    sai: {
      title: 'Sa\'i between Safa and Marwah: seven laps',
      body: [
        'He climbs Safa and recites the beginning of the verse, then faces the Qiblah, says "Allahu akbar", remembers Allah and supplicates.',
        'Going from Safa to Marwah is one lap and coming back is another, so he begins at Safa and finishes at Marwah. A man walks quickly between the two green markers.',
      ],
    },
    halq: {
      title: 'Shaving or shortening the hair',
      body: [
        'A man shaves his head or shortens hair from all over it, and shaving is better. A woman cuts a fingertip\'s length from the ends of her hair.',
        'With this the Umrah is complete, praise be to Allah, and everything forbidden by Ihram becomes permitted again.',
      ],
    },
  },
  duas: {
    talbiyah: {
      when: 'The Talbiyah: from Ihram until Tawaf begins',
      source: 'Reported by al-Bukhari (1549) and Muslim (1184)',
      meaning: 'Here I am, O Allah, here I am. Here I am, You have no partner, here I am. All praise and blessing are Yours, and the dominion. You have no partner.',
    },
    enter: { when: 'On entering the mosque', source: 'Reported by Muslim (713)', meaning: 'O Allah, open for me the gates of Your mercy.' },
    exit: { when: 'On leaving the mosque', source: 'Reported by Muslim (713)', meaning: 'O Allah, I ask You of Your bounty.' },
    stone: { when: 'At the Black Stone on every lap', source: 'Reported by al-Bukhari (1613)', meaning: 'Allah is the Greatest.' },
    'safa-start': {
      when: 'At Safa before the first lap of Sa\'i, after reciting the verse',
      source: 'Reported by Muslim (1218)',
      meaning: 'I begin with what Allah began with.',
    },
    safa: {
      when: 'On Safa and Marwah, facing the Qiblah',
      source: 'Reported by Muslim (1218); after it, supplicate as you wish',
      meaning: 'There is no god but Allah alone, with no partner. His is the dominion and His is the praise, and He has power over all things. There is no god but Allah alone; He fulfilled His promise, gave victory to His servant, and alone defeated the confederates.',
    },
  },
  forbidden: [
    'Removing any hair or nails.',
    'Using perfume on the body or clothes after entering Ihram.',
    'For men: wearing sewn, fitted clothing such as a shirt or trousers, and covering the head.',
    'For women: wearing a niqab or gloves; she covers her face from men who are not her mahram by other means.',
    'Contracting a marriage, and intercourse and what leads to it.',
    'Killing land game.',
  ],
  mistakes: [
    'Saying the intention aloud in long formulas; the intention is in the heart, and saying "Labbayka \'Umrah" is enough.',
    'Pushing and hurting people at the Black Stone; pointing to it from a distance is enough.',
    'Keeping the right shoulder uncovered (idtiba\') for the whole of Ihram; the Sunnah is to do it in Tawaf only, and to cover the shoulder before the two rak\'ahs of Tawaf.',
    'Holding to a set supplication for each lap from a booklet; the right way is to supplicate as you wish, in words you understand.',
    'Starting Sa\'i at Marwah; Sa\'i begins at Safa.',
    'Cutting a few hairs from one side only; shortening covers the whole head.',
  ],
  checklist: {
    groups: { papers: 'Papers and apps', clothes: 'Clothing', health: 'Health and comfort' },
    items: {
      passport: 'Passport valid for at least six months',
      qid: 'Qatar ID card',
      visa: 'Visa saved on your phone and printed',
      nusuk: 'Nusuk app installed, with the visa linked to your account',
      contact: 'Supervisor\'s and campaign\'s numbers saved on your phone',
      ihram: 'Ihram clothing (two pieces for men), ideally with a spare set',
      sandals: 'Comfortable sandals that leave the ankles uncovered',
      belt: 'Ihram belt with a pocket for papers and money',
      clothes: 'Enough clothes for the trip, and a light cover for the cold on the bus at night',
      meds: 'Your own medicines for the whole trip, with the prescription',
      umbrella: 'Umbrella and a water bottle for the heat',
      unscented: 'Unscented soap and tissues for the days in Ihram',
      charger: 'Power bank for your phone',
      bag: 'Small backpack for the Haram',
    },
  },
  apps: {
    nusuk: { name: 'Nusuk', what: 'The official app of the Ministry of Hajj and Umrah: free permits for Umrah and for praying in the Rawdah, maps of the Two Holy Mosques, and Haramain Train booking.' },
    tawakkalna: { name: 'Tawakkalna', what: 'The Kingdom\'s national app for government services; it offers some services, including booking the Rawdah.' },
    train: { name: 'Haramain Train', what: 'Book the high-speed train between Makkah, Madinah and Jeddah.' },
    mutawwif: { name: 'Al-Mutawwif', what: 'A simple explanation of the rites of Umrah and Hajj with maps and drawings, useful for going over the steps.' },
    asefny: { name: 'Asefny', what: 'Call an ambulance from the Saudi Red Crescent Authority, with your location sent automatically.' },
  },
  numbers: {
    emergency: 'Unified emergency number in the Kingdom',
    ambulance: 'Saudi Red Crescent (ambulance)',
    police: 'Police',
    civilDefence: 'Civil Defence',
    health: 'Ministry of Health',
    highway: 'Highway Security',
    traffic: 'Traffic accidents',
    nusukIn: 'Nusuk support inside the Kingdom',
    nusukOut: 'Nusuk support from outside the Kingdom',
  },
  companion: {
    start: {
      title: 'Umrah companion',
      lead: 'Open this screen at the Miqat and it will walk with you step by step until you leave Ihram: it counts your laps of Tawaf and Sa\'i, and reminds you of each remembrance in its place.',
      notes: ['Your progress stays saved if you close your phone, so you come back to the same lap.', 'The screen stays on during Tawaf and Sa\'i.'],
      action: 'Start',
    },
    ihram: {
      title: 'Ihram at the Miqat',
      notes: ['Take a bath and put perfume on your body before Ihram.', 'Men: a white lower wrap and upper sheet. Women: their usual modest clothing.', 'Make the intention in your heart to enter Umrah, and say: "Labbayka \'Umrah".'],
      action: 'I am in Ihram',
    },
    talbiyah: {
      title: 'The Talbiyah until Tawaf begins',
      notes: ['Say it often on the way; men say it aloud.', 'When you reach al-Masjid al-Haram, say the supplication for entering the mosque.'],
      action: 'I have arrived: start Tawaf',
    },
    tawaf: {
      title: 'Tawaf',
      atStone: 'At the Black Stone at the start of each lap: touch it or point to it and say "Allahu akbar", without pushing.',
      betweenCorners: 'Between the Yemeni Corner and the Black Stone',
      menFirst: 'For men in the first three laps: raml, walking briskly with short steps.',
      idtiba: 'For men: idtiba\' throughout Tawaf, uncovering the right shoulder.',
      free: 'For the rest of the lap, supplicate as you wish; it has no set supplication.',
      action: 'I have finished Tawaf',
    },
    rakatain: {
      title: 'The two rak\'ahs of Tawaf',
      notes: ['Cover your shoulder and pray two rak\'ahs behind the Maqam if you can, otherwise anywhere in the mosque.', 'In the first, after al-Fatihah, recite al-Kafirun; in the second, al-Ikhlas.'],
      action: 'I have prayed the two rak\'ahs',
    },
    zamzam: {
      title: 'Zamzam water',
      notes: ['Drink Zamzam water and supplicate as you wish, then head to Safa.'],
      action: 'On to Sa\'i',
    },
    sai: {
      title: 'Sa\'i between Safa and Marwah',
      first: 'On Safa before the first lap: recite the verse, then say: "I begin with what Allah began with".',
      onHill: 'On Safa and Marwah: face the Qiblah, say "Allahu akbar" and the remembrance, then supplicate as you wish.',
      green: 'For men: walk quickly between the two green markers.',
      action: 'I have finished Sa\'i',
    },
    halq: {
      title: 'Shaving or shortening',
      notes: ['Men: shave the head, or shorten hair from all over it; shaving is better.', 'Women: cut a fingertip\'s length from the ends of the hair.'],
      action: 'I have completed Umrah',
    },
    done: {
      title: 'May Allah accept it from you',
      lead: 'Your Umrah is complete, praise be to Allah, and everything Ihram forbade you is now permitted.',
      action: 'A new Umrah',
    },
  },
} satisfies TranslatedGuideContent
