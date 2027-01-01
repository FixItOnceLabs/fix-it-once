import { makeName, type NameBook } from './names'

export interface Topic {
  label: string
  /** Shown as examples where names are typed. */
  examples: readonly string[]
  /** The name to fix in the first file, and how its captions get it wrong. */
  right: string
  wrong: string
  /** Names the sample starts with. One of them is misheard in the second file. */
  starter: readonly string[]
  files: readonly [name: string, lines: readonly string[]][]
}

/** All people and brands are made up. */
export const TOPICS = {
  videos: {
    label: 'Videos', examples: ['Woolloomooloo', 'Priyanka', 'Glowberry'], right: 'Woolloomooloo', wrong: 'wooloomooloo',
    starter: ['Barangaroo', 'Priyanka'],
    files: [
      ['harbour-walk-1.srt', ["Today we're driving to wooloomooloo.", 'The wooloomooloo wharf is lovely.', 'We parked near the old pier.', 'You can smell the pies from here.', 'wooloomooloo has the best ones.', 'I had two.', 'Next week, the Blue Mountains.']],
      ['harbour-walk-2.srt', ['Welcome back to the harbour.', 'Last time we ate pies in wooloomooloo.', 'This time we start at Barangaru.', 'The view is worth the climb.', 'Then we walk home past wooloomooloo.']],
    ],
  },
  business: {
    label: 'Business or brand videos', examples: ['Glowberry', 'Dewdrop Serum', 'Parramatta'], right: 'Glowberry', wrong: 'glow berry',
    starter: ['Velmora Balm', 'Parramatta'],
    files: [
      ['glowberry-launch.srt', ['Hi, and welcome to glow berry.', 'We make skincare in small batches.', 'Everything at glow berry is made by hand.', 'Our first product is the Velmora Balm.', 'Come and see us in Parramatta.']],
      ['glowberry-reel.srt', ['New this week at glow berry.', 'The Velmora Balm now comes in two sizes.', 'Pick one up at our Paramata shop.', 'Or order online and we will post it.', 'Thanks for choosing glow berry.']],
    ],
  },
  classes: {
    label: 'Classes or courses', examples: ['Pythagoras', 'Dr Okonkwo', 'Photosynthesis'], right: 'Pythagoras', wrong: 'pie thagoras',
    starter: ['Hypatia', 'Eratosthenes'],
    files: [
      ['lesson-1.srt', ['Welcome to the first lesson.', 'Today we meet pie thagoras.', 'He is known for a rule about triangles.', 'Take a square with sides of three.', 'We will use the rule of pie thagoras again next week.']],
      ['lesson-2.srt', ['Welcome back to class.', 'Last week we used the rule of pie thagoras.', 'Now we measure the Earth with Eratosthenis.', 'He needed only a stick and a shadow.', 'For homework, draw a triangle.']],
    ],
  },
  podcasts: {
    label: 'Podcasts', examples: ['Siobhan Kealy', 'Thorindu', 'The Long Table'], right: 'Siobhan', wrong: 'shivorn',
    starter: ['Kealy', 'Marrickville'],
    files: [
      ['episode-1.srt', ['Welcome to the show.', 'My guest today is shivorn.', 'shivorn runs a bakery on the coast.', 'So how did it start?', 'With one oven and a lot of flour.']],
      ['episode-2.srt', ['Welcome back to the show.', 'Many of you wrote in about shivorn.', 'Today we are at a cafe in Marickvil.', 'The bread here is very good too.', 'Thanks again to shivorn for the tip.']],
    ],
  },
  community: {
    label: 'Community or family', examples: ['Nanna Jess', 'Cabramatta', 'Lakshmi'], right: 'Lakshmi', wrong: 'lux me',
    starter: ['Cabramatta', 'Thiruvalluvar'],
    files: [
      ['family-day-1.srt', ['This is our family day.', 'lux me cooked for everyone.', 'We had more than forty people.', 'The children played until dark.', 'Thank you to lux me and her sisters.']],
      ['family-day-2.srt', ['We are back for another year.', 'lux me brought her famous rice.', 'This time we met in Cabramata.', 'It rained, but nobody left.', 'See you all next summer.']],
    ],
  },
  team: {
    label: 'Team work', examples: ['Project Kumora', 'Tendai', 'Northgate'], right: 'Kumora', wrong: 'cue mora',
    starter: ['Tendai', 'Wollongong'],
    files: [
      ['monday-update.srt', ['Here is the update for this week.', 'The cue mora project is on time.', 'We finished the first round of tests.', 'Two small jobs are left.', 'The cue mora demo is on Friday.']],
      ['friday-demo.srt', ['Welcome to the cue mora demo.', 'The Wulongong office is joining us too.', 'We start with the new search page.', 'Please keep your questions for the end.', 'That was cue mora, thanks everyone.']],
    ],
  },
  private: {
    label: 'Private recordings', examples: ['Dr Anouk Visser', 'Metoprolol', 'Katoomba'], right: 'Anouk', wrong: 'a nook',
    starter: ['Katoomba', 'Visser'],
    files: [
      ['voice-note-1.srt', ['A note to myself.', 'I spoke to a nook this morning.', 'The next meeting is on the ninth.', 'I need to bring the blue folder.', 'Call a nook if anything changes.']],
      ['voice-note-2.srt', ['Another note to myself.', 'The meeting with a nook went well.', 'We will meet in Catoomba next time.', 'The train leaves at ten.', 'Send a nook the photos.']],
    ],
  },
} satisfies Record<string, Topic>

export type TopicId = keyof typeof TOPICS
export const isTopic = (value: unknown): value is TopicId => typeof value === 'string' && Object.hasOwn(TOPICS, value)

const two = (n: number) => String(n).padStart(2, '0')
/** One line every four seconds. */
export const sampleSrt = (topic: TopicId, part: 0 | 1): string =>
  TOPICS[topic].files[part]![1].map((line, i) => `${i + 1}\n00:00:${two(i * 4 + 1)},000 --> 00:00:${two(i * 4 + 4)},500\n${line}\n`).join('\n')

export const starterNames = (topic: TopicId): NameBook => new Map(TOPICS[topic].starter.map((name) => [name, makeName(name)]))
