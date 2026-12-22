/**
 * The films in the demo's row and on the credits page. Each licence was read on the page in
 * `source` on 2026-12-22 (art/CREDITS.md has the frames and what was changed). `story` is ours.
 */
type Licence = 'CC BY 3.0' | 'CC BY 4.0'

export interface Film {
  id: string
  name: string
  year: number
  minutes: number
  /** What it is, in the facts line after the length. */
  kind: string
  story: string
  makers: string
  /** The full title, where the row has a shorter one. */
  title?: string
  /** The words the makers ask to be credited with, where the file's page gives them: kept as they are. */
  attribution?: string
  licence: Licence
  /** The makers' own page for it. */
  page: string
  /** Where the frame is from and the licence is stated. */
  source: string
  /** Where the subject stands, for the narrow crops. */
  focus: string
  /** How far the picture is moved to the right on a wide screen, clear of the words. */
  shift?: string
}

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`
const studio = (project: string) => `https://studio.blender.org/projects/${project}/`

export const licences = {
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
}

export const films: Film[] = [
  {
    id: 'spring',
    name: 'Spring',
    year: 2019,
    minutes: 8,
    kind: 'Fantasy',
    story: 'High in the mountains, a shepherd girl and her dog go into the winter woods to face the spirits that keep the seasons turning.',
    makers: 'Andy Goralczyk / Blender Foundation',
    attribution: '© Blender Foundation | cloud.blender.org/spring',
    licence: 'CC BY 4.0',
    page: studio('spring'),
    source: commons('Spring_-_Blender_Open_Movie.webm'),
    focus: '52% 40%',
    shift: '15%',
  },
  {
    id: 'sprite-fright',
    name: 'Sprite Fright',
    year: 2021,
    minutes: 10,
    kind: 'Horror comedy',
    story: 'Five teenagers go camping in a very quiet forest. The small mushroom people who live there are kind, polite, and keeping count of the litter.',
    makers: 'Blender Studio',
    licence: 'CC BY 4.0',
    page: studio('sprite-fright'),
    source: commons('Sprite_Fright_-_Blender_Open_Movie-full_movie.webm'),
    focus: '60% 40%',
    shift: '9%',
  },
  {
    id: 'charge',
    name: 'Charge',
    year: 2022,
    minutes: 4,
    kind: 'Science fiction',
    story: 'Energy is scarce and winter is long. An old man breaks into a battery factory, and finds out what guards it.',
    makers: 'Blender Studio',
    licence: 'CC BY 4.0',
    page: studio('charge'),
    source: commons('Charge_-_Blender_Open_Movie-full_movie.webm'),
    focus: '42% 40%',
    shift: '13%',
  },
  {
    id: 'sintel',
    name: 'Sintel',
    year: 2010,
    minutes: 15,
    kind: 'Fantasy',
    story: 'A girl finds a wounded baby dragon on a rooftop and nurses it back to health. When it is taken from her, she sets out to find it, however long that takes.',
    makers: 'Blender Foundation, Durian Open Movie project',
    attribution: '© copyright Blender Foundation | www.sintel.org',
    licence: 'CC BY 3.0',
    page: studio('sintel'),
    source: commons('Sintel_movie_4K.webm'),
    focus: '66% 40%',
  },
  {
    id: 'wing-it',
    name: 'Wing It!',
    year: 2023,
    minutes: 4,
    kind: 'Comedy',
    story: 'A careful engineer has a checklist. Her visitor has enthusiasm. The spaceship takes off either way.',
    makers: 'Blender Studio',
    licence: 'CC BY 4.0',
    page: studio('wing-it'),
    source: commons('WING_IT!_-_Blender_Open_Movie-full_movie.webm'),
    focus: '62% 40%',
  },
  {
    id: 'big-buck-bunny',
    name: 'Big Buck Bunny',
    year: 2008,
    minutes: 10,
    kind: 'Comedy',
    story: 'A very large, very gentle rabbit is enjoying his morning until three small bullies ruin it. He takes his time, and he makes a plan.',
    makers: 'Blender Foundation',
    attribution: '(c) copyright Blender Foundation | www.bigbuckbunny.org',
    licence: 'CC BY 3.0',
    page: studio('big-buck-bunny'),
    source: commons('Big_Buck_Bunny_4K.webm'),
    focus: '52% 40%',
    shift: '9%',
  },
  {
    id: 'coffee-run',
    name: 'Coffee Run',
    year: 2020,
    minutes: 3,
    kind: 'Romance',
    story: 'One coffee, one long run, and every room of a love story on the way through it.',
    makers: 'Blender Foundation',
    licence: 'CC BY 4.0',
    page: studio('coffee-run'),
    source: commons('Coffee_Run_-_Blender_Open_Movie-full_movie.webm'),
    focus: '55% 50%',
  },
  {
    id: 'llamigos',
    name: 'Llamigos',
    year: 2016,
    minutes: 3,
    kind: 'Comedy',
    story: 'Patagonia, deep winter, one red berry. Koro the llama wants it, and so does a penguin.',
    makers: 'Blender Foundation',
    title: 'Caminandes 3: Llamigos',
    attribution: 'Blender: Caminandes 3: Llamigos',
    licence: 'CC BY 3.0',
    page: studio('caminandes-3'),
    source: commons('Caminandes_3_-_Llamigos_-_Blender_Animated_Short.webm'),
    focus: '56% 45%',
    shift: '8%',
  },
  {
    id: 'tears-of-steel',
    name: 'Tears of Steel',
    year: 2012,
    minutes: 12,
    kind: 'Science fiction',
    story: 'Amsterdam, years after one careless goodbye. A crew gathers in an old church to replay that moment, with the robots at the door.',
    makers: 'Blender Foundation',
    licence: 'CC BY 3.0',
    page: studio('tears-of-steel'),
    source: commons('Tears_of_Steel_in_4k_-_Official_Blender_Foundation_release.webm'),
    focus: '50% 40%',
    shift: '10%',
  },
]

/** Seen only in the captures of the app: a frame from Caminandes' second episode. */
export const alsoSeen = [
  {
    title: 'Caminandes 2: Gran Dillama',
    year: 2013,
    makers: 'Francesco Siddi, Pablo Vazquez',
    licence: 'CC BY 3.0' as Licence,
    page: 'http://caminandes.com',
    source: commons('Caminandes_gran_dillama.png'),
  },
]
