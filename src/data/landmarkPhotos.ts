import { haversineMeters } from '../utils/geo.ts';

export interface FacadePhotoItem {
  id: string;
  title: string;
  caption: string;
  thumbUrl: string;
  pageUrl: string;
  author: string;
  license: string;
  captureDate?: string;
  source: 'curated' | 'commons-nearby';
  distanceM?: number;
}

export interface LandmarkPhotoSpot {
  landmarkId: string;
  district: 'joo-chiat' | 'chinatown';
  name: string;
  shortLabel: string;
  street: string;
  pinLat: number;
  pinLng: number;
  pinHeightM: number;
  viewLat: number;
  viewLng: number;
  headingDeg: number;
  pitchDeg: number;
  focalLengthMm: number;
  photos: FacadePhotoItem[];
}

export const LANDMARK_PHOTO_SPOTS: LandmarkPhotoSpot[] = [
  // Joo Chiat & Katong Heritage Spots
  {
    landmarkId: 'lm-koon-seng-row',
    district: 'joo-chiat',
    name: 'Koon Seng Rd Peranakan Row',
    shortLabel: 'Koon Seng Row',
    street: 'Koon Seng Road',
    pinLat: 1.31037,
    pinLng: 103.90275,
    pinHeightM: 8.8,
    viewLat: 1.31009,
    viewLng: 103.90227,
    headingDeg: 54,
    pitchDeg: 4,
    focalLengthMm: 35,
    photos: [
      {
        id: 'ks-1',
        title: 'Colorful shophouses in Koon Seng Road, Singapore',
        caption: 'Pastel 1920s two-storey Peranakan terrace facades with timber shutters and dado tile panels.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c6/Colorful_shophouses_in_Koon_Seng_Road%2C_Singapore.jpg/960px-Colorful_shophouses_in_Koon_Seng_Road%2C_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Colorful_shophouses_in_Koon_Seng_Road,_Singapore.jpg',
        author: 'Basile Morin',
        license: 'CC BY-SA 4.0',
        captureDate: '2018',
        source: 'curated',
      },
      {
        id: 'ks-2',
        title: 'Colorful shophouses and tree in Koon Seng Road',
        caption: 'Wide street elevation showing ornamented plaster pilasters and pitched terracotta roofs.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Colorful_shophouses_and_tree_in_Koon_Seng_Road_Singapore.jpg/960px-Colorful_shophouses_and_tree_in_Koon_Seng_Road_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Colorful_shophouses_and_tree_in_Koon_Seng_Road_Singapore.jpg',
        author: 'Basile Morin',
        license: 'CC BY-SA 4.0',
        captureDate: '2018',
        source: 'curated',
      },
      {
        id: 'ks-3',
        title: 'Colourful shophouses along Koon Seng Road',
        caption: 'Oblique street-level perspective showing five-foot-way gates and relief motifs.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/KAM_-_Colourful_shophouses_along_Koon_Seng_Road%2C_Singapore%2C_2019.jpg/960px-KAM_-_Colourful_shophouses_along_Koon_Seng_Road%2C_Singapore%2C_2019.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:KAM_-_Colourful_shophouses_along_Koon_Seng_Road,_Singapore,_2019.jpg',
        author: 'Josep M. Gracia',
        license: 'CC BY-SA 4.0',
        captureDate: '2019',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-koon-seng-tembeling',
    district: 'joo-chiat',
    name: 'Koon Seng × Tembeling Corner',
    shortLabel: 'Koon Seng × Tembeling',
    street: 'Koon Seng Rd / Tembeling Rd',
    pinLat: 1.31076,
    pinLng: 103.90318,
    pinHeightM: 6.2,
    viewLat: 1.31089,
    viewLng: 103.90336,
    headingDeg: 235,
    pitchDeg: 4,
    focalLengthMm: 50,
    photos: [
      {
        id: 'kst-1',
        title: 'The iconic colorful shophouses in Joo Chiat',
        caption: 'Panoramic terrace sweep along the Koon Seng & Tembeling heritage block.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/The_iconic_colorful_shophouses_in_Joo_Chiat.jpg/960px-The_iconic_colorful_shophouses_in_Joo_Chiat.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:The_iconic_colorful_shophouses_in_Joo_Chiat.jpg',
        author: 'Tabledreamer',
        license: 'CC BY-SA 4.0',
        captureDate: '2021',
        source: 'curated',
      },
      {
        id: 'kst-2',
        title: 'An iconic Peranakan shophouse in Joo Chiat',
        caption: 'Detail study of teal shutters, stucco garlands, and swinging saloon-style pintu pagar doors.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/An_iconic_Peranakan_shophouse_in_Joo_Chiat.jpg/960px-An_iconic_Peranakan_shophouse_in_Joo_Chiat.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:An_iconic_Peranakan_shophouse_in_Joo_Chiat.jpg',
        author: 'Tabledreamer',
        license: 'CC BY-SA 4.0',
        captureDate: '2021',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-straits-enclave',
    district: 'joo-chiat',
    name: 'Straits Enclave & Joo Chiat Rd',
    shortLabel: 'Joo Chiat Shophouses',
    street: 'Joo Chiat Road',
    pinLat: 1.30938,
    pinLng: 103.9024,
    pinHeightM: 6.5,
    viewLat: 1.30952,
    viewLng: 103.90231,
    headingDeg: 144,
    pitchDeg: 4,
    focalLengthMm: 28,
    photos: [
      {
        id: 'se-1',
        title: 'Beautiful Joo Chiat road in Singapore',
        caption: 'Conserved shophouse streetscape with projecting eaves and continuous five-foot-way.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Beautiful_Joo_Chiat_road_in_Singapore.jpg/960px-Beautiful_Joo_Chiat_road_in_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Beautiful_Joo_Chiat_road_in_Singapore.jpg',
        author: 'Kate Branch',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'se-2',
        title: 'Joo Chiat Road heritage strip',
        caption: 'Historic commercial shophouse row facing across Joo Chiat Road.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Joo_Chiat_Road_4.JPG/960px-Joo_Chiat_Road_4.JPG',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Joo_Chiat_Road_4.JPG',
        author: 'Terence Ong',
        license: 'CC BY 2.5',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-healing-mural',
    district: 'joo-chiat',
    name: 'The Story of Healing Mural',
    shortLabel: 'Joo Chiat Heritage Row',
    street: 'Joo Chiat Road',
    pinLat: 1.30863,
    pinLng: 103.90302,
    pinHeightM: 6.0,
    viewLat: 1.30855,
    viewLng: 103.90302,
    headingDeg: 48,
    pitchDeg: 3,
    focalLengthMm: 35,
    photos: [
      {
        id: 'hm-1',
        title: '352 Joo Chiat Rd Heritage Shophouse (View 1)',
        caption: 'Corner heritage conservation block along the 352 Joo Chiat Road mural junction.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/352_Joo_Chiat_Rd%2C_Singapore_%282025%29_-_img_01.jpg/960px-352_Joo_Chiat_Rd%2C_Singapore_%282025%29_-_img_01.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:352_Joo_Chiat_Rd,_Singapore_(2025)_-_img_01.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2025',
        source: 'curated',
      },
      {
        id: 'hm-2',
        title: '352 Joo Chiat Rd Heritage Shophouse (View 2)',
        caption: 'Upper-storey French windows, cornice reliefs, and side alley gable along Joo Chiat Rd.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/352_Joo_Chiat_Rd%2C_Singapore_%282025%29_-_img_03.jpg/960px-352_Joo_Chiat_Rd%2C_Singapore_%282025%29_-_img_03.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:352_Joo_Chiat_Rd,_Singapore_(2025)_-_img_03.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2025',
        source: 'curated',
      },
      {
        id: 'hm-3',
        title: 'Joo Chiat Road Conserved Shopfront Row',
        caption: 'Street-level colonnade rhythm and signage along mid-Joo Chiat Road.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/At_Singapore_2023_005.jpg/960px-At_Singapore_2023_005.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:At_Singapore_2023_005.jpg',
        author: 'Mike Peel',
        license: 'CC BY-SA 4.0',
        captureDate: '2023',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-everitt-corner',
    district: 'joo-chiat',
    name: 'Everitt Rd Art Deco Corner',
    shortLabel: 'Everitt Corner',
    street: 'Everitt Road',
    pinLat: 1.31034,
    pinLng: 103.90441,
    pinHeightM: 6.2,
    viewLat: 1.31022,
    viewLng: 103.90451,
    headingDeg: 323,
    pitchDeg: 5,
    focalLengthMm: 35,
    photos: [
      {
        id: 'ev-1',
        title: 'Everitt & Joo Chiat Heritage Residential Junction',
        caption: 'Pre-war residential terraces and Art Deco parapet gables catching morning light.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ae/At_Singapore_2023_007.jpg/960px-At_Singapore_2023_007.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:At_Singapore_2023_007.jpg',
        author: 'Mike Peel',
        license: 'CC BY-SA 4.0',
        captureDate: '2023',
        source: 'curated',
      },
      {
        id: 'ev-2',
        title: 'Old Shophouses at Katong, Singapore',
        caption: 'Quiet Joo Chiat heritage street corner with traditional shophouse shutters.',
        thumbUrl:
          'https://upload.wikimedia.org/wikipedia/commons/d/de/Old_Shophouses_at_Katong%2C_Singapore_%283953130577%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Old_Shophouses_at_Katong,_Singapore_(3953130577).jpg',
        author: 'William Cho',
        license: 'CC BY-SA 2.0',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-red-house',
    district: 'joo-chiat',
    name: 'The Red House & 328 Katong',
    shortLabel: 'The Red House',
    street: 'East Coast Road',
    pinLat: 1.30527,
    pinLng: 103.90381,
    pinHeightM: 6.8,
    viewLat: 1.30519,
    viewLng: 103.90369,
    headingDeg: 56,
    pitchDeg: 4,
    focalLengthMm: 28,
    photos: [
      {
        id: 'rh-1',
        title: 'The Red House in Katong, Singapore',
        caption: '1925 terracotta crimson corner bakery facade at 63 East Coast Road.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/The_Red_House_in_Katong%2C_Singapore%2C_20230715.jpg/960px-The_Red_House_in_Katong%2C_Singapore%2C_20230715.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:The_Red_House_in_Katong,_Singapore,_20230715.jpg',
        author: 'Robert Sim',
        license: 'CC BY-SA 4.0',
        captureDate: '2023',
        source: 'curated',
      },
      {
        id: 'rh-2',
        title: 'Joo Chiat Rd & East Coast Rd Intersection',
        caption: 'Katong heritage junction framing East Coast Road corner shophouses.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/%28SGP-Singapore%29_Joo_Chiat_Road_%26_East_Coast_Road_Intersection_2026-11-17.jpg/960px-%28SGP-Singapore%29_Joo_Chiat_Road_%26_East_Coast_Road_Intersection_2026-11-17.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:(SGP-Singapore)_Joo_Chiat_Road_%26_East_Coast_Road_Intersection_2026-11-17.jpg',
        author: 'S5A-0043',
        license: 'CC BY 4.0',
        captureDate: '2026',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-sri-senpaga',
    district: 'joo-chiat',
    name: 'Sri Senpaga Vinayagar Temple',
    shortLabel: 'Sri Senpaga Temple',
    street: 'Ceylon Road',
    pinLat: 1.30578,
    pinLng: 103.90262,
    pinHeightM: 8.5,
    viewLat: 1.30565,
    viewLng: 103.90274,
    headingDeg: 318,
    pitchDeg: 10,
    focalLengthMm: 24,
    photos: [
      {
        id: 'ssv-1',
        title: 'Sri Senpaga Vinayagar Temple Gopuram',
        caption: 'Chola-style tiered gopuram tower rising along Ceylon Road in Katong.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Sri_Senpaga_Vinayagar_Temple_Gopuram.jpg/960px-Sri_Senpaga_Vinayagar_Temple_Gopuram.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Sri_Senpaga_Vinayagar_Temple_Gopuram.jpg',
        author: 'ScribblingGeek',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'ssv-2',
        title: 'Sri Senpaga Vinayagar Temple Front Approach',
        caption: 'Entrance gateway and warm granite facade sculpture detail.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/Sri_Senpaga_Vinayagar_Temple%2C_Singapore_%282025%29_-_img_01.jpg/960px-Sri_Senpaga_Vinayagar_Temple%2C_Singapore_%282025%29_-_img_01.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Sri_Senpaga_Vinayagar_Temple,_Singapore_(2025)_-_img_01.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2025',
        source: 'curated',
      },
      {
        id: 'ssv-3',
        title: 'Sri Senpaga Vinayagar Temple Courtyard',
        caption: 'Architectural relief sculptures catching directional Ceylon Rd sunlight.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/Sri_Senpaga_Vinayagar_Temple%2C_Singapore_%282025%29_-_img_03.jpg/960px-Sri_Senpaga_Vinayagar_Temple%2C_Singapore_%282025%29_-_img_03.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Sri_Senpaga_Vinayagar_Temple,_Singapore_(2025)_-_img_03.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2025',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-katong-square',
    district: 'joo-chiat',
    name: 'Katong Square Heritage Precinct',
    shortLabel: 'Katong Square',
    street: 'East Coast Rd / Joo Chiat Rd',
    pinLat: 1.30541,
    pinLng: 103.90516,
    pinHeightM: 7.0,
    viewLat: 1.30553,
    viewLng: 103.90526,
    headingDeg: 215,
    pitchDeg: 4,
    focalLengthMm: 28,
    photos: [
      {
        id: 'ksq-1',
        title: '86 East Coast Rd (Katong Square) Heritage Building',
        caption: 'Conserved former Joo Chiat Police Station building anchor at Katong Square.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/86_East_Coast_Rd_%28Katong_Square%29%2C_Singapore_%282025%29_-_img_01.jpg/960px-86_East_Coast_Rd_%28Katong_Square%29%2C_Singapore_%282025%29_-_img_01.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:86_East_Coast_Rd_(Katong_Square),_Singapore_(2025)_-_img_01.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2025',
        source: 'curated',
      },
      {
        id: 'ksq-2',
        title: 'Katong Square Colonnade & Wing',
        caption: 'Second angle showing the arched veranda and courtyard facade rhythm.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/86_East_Coast_Rd_%28Katong_Square%29%2C_Singapore_%282025%29_-_img_02.jpg/960px-86_East_Coast_Rd_%28Katong_Square%29%2C_Singapore_%282025%29_-_img_02.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:86_East_Coast_Rd_(Katong_Square),_Singapore_(2025)_-_img_02.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2025',
        source: 'curated',
      },
    ],
  },

  // Chinatown Heritage Spots
  {
    landmarkId: 'lm-ct-peoples-park',
    district: 'chinatown',
    name: "People's Park Complex",
    shortLabel: "People's Park",
    street: 'Eu Tong Sen Street',
    pinLat: 1.28412,
    pinLng: 103.84255,
    pinHeightM: 12.0,
    viewLat: 1.28422,
    viewLng: 103.84323,
    headingDeg: 255,
    pitchDeg: 12,
    focalLengthMm: 24,
    photos: [
      {
        id: 'pp-1',
        title: "People's Park Complex, Chinatown",
        caption: 'Yellow-and-sage brutalist residential slab rising above the Chinatown streetscape.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/87/People%27s_Park_Complex%2C_Chinatown.jpg/960px-People%27s_Park_Complex%2C_Chinatown.jpg',
        pageUrl:
          "https://commons.wikimedia.org/wiki/File:People's_Park_Complex,_Chinatown.jpg",
        author: 'Tony Ng',
        license: 'CC BY-SA 4.0',
        captureDate: '2020',
        source: 'curated',
      },
      {
        id: 'pp-2',
        title: "Chinatown People's Park Complex Grid",
        caption: 'Looking sharply up the iconic repeating balcony bay facade from Eu Tong Sen St.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dc/Chinatown_People%27s_Park_Complex.jpg/960px-Chinatown_People%27s_Park_Complex.jpg',
        pageUrl:
          "https://commons.wikimedia.org/wiki/File:Chinatown_People's_Park_Complex.jpg",
        author: 'Pencil12345678',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'pp-3',
        title: 'Chinatown Street Foreground & People’s Park Slab',
        caption: 'Wide perspective pairing street-level shophouse traffic with the tower backdrop.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/29/Chinatown%2C_Singapore_%28P1100974%29.jpg/960px-Chinatown%2C_Singapore_%28P1100974%29.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Chinatown,_Singapore_(P1100974).jpg',
        author: 'Matti Blume',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-pagoda',
    district: 'chinatown',
    name: 'Pagoda Street Lantern Arcade',
    shortLabel: 'Pagoda Street',
    street: 'Pagoda Street',
    pinLat: 1.28343,
    pinLng: 103.84431,
    pinHeightM: 6.2,
    viewLat: 1.28352,
    viewLng: 103.84415,
    headingDeg: 119,
    pitchDeg: 4,
    focalLengthMm: 35,
    photos: [
      {
        id: 'pg-1',
        title: 'Pagoda Street Chinatown Singapore',
        caption: 'Pedestrian spine lined with three-storey shophouses and Chinatown Heritage Centre.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Pagoda_Street_Chinatown_Singapore.jpg/960px-Pagoda_Street_Chinatown_Singapore.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Pagoda_Street_Chinatown_Singapore.jpg',
        author: 'kallerna',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'pg-2',
        title: 'Pagoda Street View toward South Bridge Road',
        caption: 'Restored colourful shophouse bays and Sri Mariamman temple silhouette ahead.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/Singapore_%28SG%29%2C_China_Town%2C_Pagoda_Street_--_2019_--_4504.jpg/960px-Singapore_%28SG%29%2C_China_Town%2C_Pagoda_Street_--_2019_--_4504.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Singapore_(SG),_China_Town,_Pagoda_Street_--_2019_--_4504.jpg',
        author: 'Dietmar Rabich',
        license: 'CC BY-SA 4.0',
        captureDate: '2019',
        source: 'curated',
      },
      {
        id: 'pg-3',
        title: 'Pagoda Street Architectural Elevation',
        caption: 'Close architectural study of timber louver windows and plaster pilasters.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Singapore_%28SG%29%2C_China_Town%2C_Pagoda_Street_--_2019_--_4505.jpg/960px-Singapore_%28SG%29%2C_China_Town%2C_Pagoda_Street_--_2019_--_4505.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Singapore_(SG),_China_Town,_Pagoda_Street_--_2019_--_4505.jpg',
        author: 'Dietmar Rabich',
        license: 'CC BY-SA 4.0',
        captureDate: '2019',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-masjid-jamae',
    district: 'chinatown',
    name: 'Masjid Jamae (Chulia)',
    shortLabel: 'Masjid Jamae',
    street: 'South Bridge Road',
    pinLat: 1.28342,
    pinLng: 103.84576,
    pinHeightM: 8.5,
    viewLat: 1.28332,
    viewLng: 103.84591,
    headingDeg: 305,
    pitchDeg: 9,
    focalLengthMm: 28,
    photos: [
      {
        id: 'mj-1',
        title: 'Masjid Jamae Octagonal Minarets',
        caption: '1826 South Indian Chulia mosque with distinctive pale-green twin minarets.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/2016_Singapur%2C_Chinatown%2C_Meczet_Jamae_%2802%29.jpg/960px-2016_Singapur%2C_Chinatown%2C_Meczet_Jamae_%2802%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:2016_Singapur,_Chinatown,_Meczet_Jamae_(02).jpg',
        author: 'Marcin Konsek',
        license: 'CC BY-SA 4.0',
        captureDate: '2016',
        source: 'curated',
      },
      {
        id: 'mj-2',
        title: 'Masjid Jamae South Bridge Road Facade',
        caption: 'Full South Bridge Road frontage flanked by heritage Chinatown shophouses.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/57/2016_Singapur%2C_Chinatown%2C_Meczet_Jamae_%2804%29.jpg/960px-2016_Singapur%2C_Chinatown%2C_Meczet_Jamae_%2804%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:2016_Singapur,_Chinatown,_Meczet_Jamae_(04).jpg',
        author: 'Marcin Konsek',
        license: 'CC BY-SA 4.0',
        captureDate: '2016',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-sri-mariamman',
    district: 'chinatown',
    name: 'Sri Mariamman Temple Gopuram',
    shortLabel: 'Sri Mariamman',
    street: 'South Bridge Road',
    pinLat: 1.28269,
    pinLng: 103.8451,
    pinHeightM: 9.0,
    viewLat: 1.28247,
    viewLng: 103.84544,
    headingDeg: 300,
    pitchDeg: 11,
    focalLengthMm: 24,
    photos: [
      {
        id: 'sm-1',
        title: 'Sri Mariamman Temple Ornate Gopuram',
        caption: 'Six-tiered Dravidian entrance tower facing east across South Bridge Road.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/Gopuram_monumental_ornate_tower_at_the_entrance_of_Sri_Mariamman_Temple_with_sculptures_of_Hindu_deities_Chinatown_Singapore.jpg/960px-Gopuram_monumental_ornate_tower_at_the_entrance_of_Sri_Mariamman_Temple_with_sculptures_of_Hindu_deities_Chinatown_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Gopuram_monumental_ornate_tower_at_the_entrance_of_Sri_Mariamman_Temple_with_sculptures_of_Hindu_deities_Chinatown_Singapore.jpg',
        author: 'Basile Morin',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'sm-2',
        title: 'Sri Mariamman Temple & Boundary Wall',
        caption: 'Wide angle framing the temple compound wall framed against Chinatown shophouses.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/62/2016_Singapur%2C_Chinatown%2C_%C5%9Awi%C4%85tynia_Sri_Mariamman_%2808%29.jpg/960px-2016_Singapur%2C_Chinatown%2C_%C5%9Awi%C4%85tynia_Sri_Mariamman_%2808%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:2016_Singapur,_Chinatown,_%C5%9Awi%C4%85tynia_Sri_Mariamman_(08).jpg',
        author: 'Marcin Konsek',
        license: 'CC BY-SA 4.0',
        captureDate: '2016',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-mohamed-ali',
    district: 'chinatown',
    name: 'Mohamed Ali Lane Murals',
    shortLabel: 'Murals & Smith St',
    street: 'Mohamed Ali Lane',
    pinLat: 1.2827,
    pinLng: 103.84624,
    pinHeightM: 5.8,
    viewLat: 1.28268,
    viewLng: 103.8461,
    headingDeg: 81,
    pitchDeg: 3,
    focalLengthMm: 35,
    photos: [
      {
        id: 'ma-1',
        title: 'Chinatown Heritage Mural Wall',
        caption: 'Yip Yew Chong narrative heritage mural depicted on Chinatown shophouse walls.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2c/Chinatown_Complex_Market_and_Food_Centre%2C_mural.jpg/960px-Chinatown_Complex_Market_and_Food_Centre%2C_mural.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Chinatown_Complex_Market_and_Food_Centre,_mural.jpg',
        author: 'Kbseah',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'ma-2',
        title: 'Smith Street Chinatown Shophouses',
        caption: 'Adjacent shophouse backs, lanes, and signboards around Smith Street & South Bridge Rd.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/Singapore_%28SG%29%2C_China_Town%2C_Smith_Street_--_2019_--_4521.jpg/960px-Singapore_%28SG%29%2C_China_Town%2C_Smith_Street_--_2019_--_4521.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Singapore_(SG),_China_Town,_Smith_Street_--_2019_--_4521.jpg',
        author: 'Dietmar Rabich',
        license: 'CC BY-SA 4.0',
        captureDate: '2019',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-btrt',
    district: 'chinatown',
    name: 'Buddha Tooth Relic Temple',
    shortLabel: 'Buddha Tooth Relic',
    street: 'Sago Street',
    pinLat: 1.28138,
    pinLng: 103.84452,
    pinHeightM: 9.5,
    viewLat: 1.28145,
    viewLng: 103.84472,
    headingDeg: 250,
    pitchDeg: 8,
    focalLengthMm: 24,
    photos: [
      {
        id: 'bt-1',
        title: 'Buddha Tooth Relic Temple, Morning Elevation',
        caption: 'Tang-dynasty vermillion timber bracketed eaves along Sago Street & South Bridge Rd.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Buddha_Tooth_Relic_Temple%2C_Singapore%2C_20240122_0810_2924_01.jpg/960px-Buddha_Tooth_Relic_Temple%2C_Singapore%2C_20240122_0810_2924_01.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Buddha_Tooth_Relic_Temple,_Singapore,_20240122_0810_2924_01.jpg',
        author: 'Chainwit.',
        license: 'CC BY 4.0',
        captureDate: '2024',
        source: 'curated',
      },
      {
        id: 'bt-2',
        title: 'Buddha Tooth Relic Temple in Chinatown',
        caption: 'Corner perspective framed past Chinatown lanterns and Sago Lane Plaza.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/54/Buddha_Tooth_Relic_Temple_in_Singapore.jpg/960px-Buddha_Tooth_Relic_Temple_in_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Buddha_Tooth_Relic_Temple_in_Singapore.jpg',
        author: 'Wikimedia Commons Contributor',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'bt-3',
        title: 'Buddha Tooth Relic Temple Dusk Overview',
        caption: 'Warm illuminated tiers and tiled hip-and-gable roof profiles at twilight.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Buddha_Tooth_Relic_Temple_and_Museum%2C_Singapore.jpg/960px-Buddha_Tooth_Relic_Temple_and_Museum%2C_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Buddha_Tooth_Relic_Temple_and_Museum,_Singapore.jpg',
        author: 'othree',
        license: 'CC BY 2.0',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-club-st',
    district: 'chinatown',
    name: 'Club Street Heritage Facades',
    shortLabel: 'Club Street',
    street: 'Club Street',
    pinLat: 1.2817,
    pinLng: 103.84599,
    pinHeightM: 6.5,
    viewLat: 1.28183,
    viewLng: 103.84588,
    headingDeg: 140,
    pitchDeg: 4,
    focalLengthMm: 35,
    photos: [
      {
        id: 'cs-1',
        title: 'Club Street Heritage Clan-House Row',
        caption: 'Stepping three-storey shophouse facades with louvered shutters climbing toward Ann Siang.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1e/2016_Singapur%2C_Chinatown%2C_Ulica_Klubowa%2C_Domy-sklepy_%2801%29.jpg/960px-2016_Singapur%2C_Chinatown%2C_Ulica_Klubowa%2C_Domy-sklepy_%2801%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:2016_Singapur,_Chinatown,_Ulica_Klubowa,_Domy-sklepy_(01).jpg',
        author: 'Marcin Konsek',
        license: 'CC BY-SA 4.0',
        captureDate: '2016',
        source: 'curated',
      },
      {
        id: 'cs-2',
        title: 'Club Street Street-Level Elevation',
        caption: 'Close architectural study of ornate Club Street cornice and balcony balustrades.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/49/Singapore_-_Club_Street_IMG_9641.jpg/960px-Singapore_-_Club_Street_IMG_9641.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Singapore_-_Club_Street_IMG_9641.jpg',
        author: 'Wikimedia Commons Contributor',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-ann-siang',
    district: 'chinatown',
    name: 'Ann Siang Hill Terraces',
    shortLabel: 'Ann Siang Hill',
    street: 'Ann Siang Road',
    pinLat: 1.28049,
    pinLng: 103.84615,
    pinHeightM: 6.2,
    viewLat: 1.28061,
    viewLng: 103.84607,
    headingDeg: 146,
    pitchDeg: 4,
    focalLengthMm: 50,
    photos: [
      {
        id: 'as-1',
        title: 'Ann Siang Hill & Club Street Junction',
        caption: 'Conserved hilltop junction shophouses where Club St meets Ann Siang Rd.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/2016_Singapur%2C_Chinatown%2C_Skrzy%C5%BCowanie_dw%C3%B3ch_ulic_Ann_Siang_Hill_i_Club_Street_%2802%29.jpg/960px-2016_Singapur%2C_Chinatown%2C_Skrzy%C5%BCowanie_dw%C3%B3ch_ulic_Ann_Siang_Hill_i_Club_Street_%2802%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:2016_Singapur,_Chinatown,_Skrzy%C5%BCowanie_dw%C3%B3ch_ulic_Ann_Siang_Hill_i_Club_Street_(02).jpg',
        author: 'Marcin Konsek',
        license: 'CC BY-SA 4.0',
        captureDate: '2016',
        source: 'curated',
      },
      {
        id: 'as-2',
        title: 'Ann Siang Hill Park & Rear Terraces',
        caption: 'Leafy slope and heritage rear brickwork backing onto Ann Siang Road.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Ann_Siang_Hill_Park%2C_Singapore_%28P1100992%29.jpg/960px-Ann_Siang_Hill_Park%2C_Singapore_%28P1100992%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Ann_Siang_Hill_Park,_Singapore_(P1100992).jpg',
        author: 'Matti Blume',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-thian-hock-keng',
    district: 'chinatown',
    name: 'Thian Hock Keng Temple',
    shortLabel: 'Thian Hock Keng',
    street: 'Telok Ayer Street',
    pinLat: 1.2803,
    pinLng: 103.84726,
    pinHeightM: 7.5,
    viewLat: 1.28089,
    viewLng: 103.84764,
    headingDeg: 210,
    pitchDeg: 6,
    focalLengthMm: 28,
    photos: [
      {
        id: 'thk-1',
        title: 'Thian Hock Keng Temple Front Elevation',
        caption: '1842 Hokkien temple facade framed directly against modern Telok Ayer towers.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8b/Singapore_%28SG%29%2C_China_Town%2C_Thian_Hock_Keng_--_2019_--_4532.jpg/960px-Singapore_%28SG%29%2C_China_Town%2C_Thian_Hock_Keng_--_2019_--_4532.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Singapore_(SG),_China_Town,_Thian_Hock_Keng_--_2019_--_4532.jpg',
        author: 'Dietmar Rabich',
        license: 'CC BY-SA 4.0',
        captureDate: '2019',
        source: 'curated',
      },
      {
        id: 'thk-2',
        title: 'Thian Hock Keng Temple Roof Ridges',
        caption: 'Curved swallowtail ridge dragons and glazed ceramic roof ornaments along Telok Ayer.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/Singapore_%28SG%29%2C_China_Town%2C_Thian_Hock_Keng_--_2019_--_4528.jpg/960px-Singapore_%28SG%29%2C_China_Town%2C_Thian_Hock_Keng_--_2019_--_4528.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Singapore_(SG),_China_Town,_Thian_Hock_Keng_--_2019_--_4528.jpg',
        author: 'Dietmar Rabich',
        license: 'CC BY-SA 4.0',
        captureDate: '2019',
        source: 'curated',
      },
      {
        id: 'thk-3',
        title: 'Thian Hock Keng Painted Entrance Doors',
        caption: 'Traditional crimson temple portal doors along Telok Ayer Street.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/2016_Singapur%2C_Chinatown%2C_Ulica_Telok_Ayer%2C_Thian_Hock_Keng_%2808%29.jpg/960px-2016_Singapur%2C_Chinatown%2C_Ulica_Telok_Ayer%2C_Thian_Hock_Keng_%2808%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:2016_Singapur,_Chinatown,_Ulica_Telok_Ayer,_Thian_Hock_Keng_(08).jpg',
        author: 'Marcin Konsek',
        license: 'CC BY-SA 4.0',
        captureDate: '2016',
        source: 'curated',
      },
    ],
  },
  {
    landmarkId: 'lm-ct-temple-st',
    district: 'chinatown',
    name: 'Temple Street Heritage Strip',
    shortLabel: 'Temple Street',
    street: 'Temple Street',
    pinLat: 1.28284,
    pinLng: 103.84428,
    pinHeightM: 6.2,
    viewLat: 1.28289,
    viewLng: 103.84412,
    headingDeg: 108,
    pitchDeg: 4,
    focalLengthMm: 35,
    photos: [
      {
        id: 'ts-1',
        title: 'Temple Street Conserved Shophouses',
        caption: 'Three-storey Late-style Chinatown shophouse facades between Trengganu and South Bridge.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Byggnader_p%C3%A5_Temple_Street%2C_Chinatown%2C_Singapore.jpg/960px-Byggnader_p%C3%A5_Temple_Street%2C_Chinatown%2C_Singapore.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Byggnader_p%C3%A5_Temple_Street,_Chinatown,_Singapore.jpg',
        author: 'Wikimedia Commons Contributor',
        license: 'CC BY-SA 4.0',
        source: 'curated',
      },
      {
        id: 'ts-2',
        title: 'Shophouses in Temple Street, Chinatown',
        caption: 'Ornate painted stucco relief facades along Temple Street.',
        thumbUrl:
          'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6d/Shophouses_in_Temple_Street%2C_Chinatown%2C_Singapore_%2815046353490%29.jpg/960px-Shophouses_in_Temple_Street%2C_Chinatown%2C_Singapore_%2815046353490%29.jpg',
        pageUrl:
          'https://commons.wikimedia.org/wiki/File:Shophouses_in_Temple_Street,_Chinatown,_Singapore_(15046353490).jpg',
        author: 'Wikimedia Commons Contributor',
        license: 'CC BY-SA 2.0',
        source: 'curated',
      },
    ],
  },
];

export function findNearestLandmarkPhotoSpot(
  lat: number,
  lng: number,
  maxDistanceM = 55,
): { spot: LandmarkPhotoSpot; distanceM: number } | null {
  let best: { spot: LandmarkPhotoSpot; distanceM: number } | null = null;
  for (const spot of LANDMARK_PHOTO_SPOTS) {
    const dPin = haversineMeters(lat, lng, spot.pinLat, spot.pinLng);
    const dView = haversineMeters(lat, lng, spot.viewLat, spot.viewLng);
    const d = Math.min(dPin, dView);
    if (d <= maxDistanceM && (!best || d < best.distanceM)) {
      best = { spot, distanceM: d };
    }
  }
  return best;
}
