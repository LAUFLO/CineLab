export interface StoryCharacter {
  id: string
  name: string
  description: string
  arc?: string
}

export interface StoryDialogue {
  id: string
  characterId?: string
  characterName: string
  text: string
  /** `（OS）`、`（低声）` 等括号提示 */
  parenthetical?: string
}

export interface StoryScene {
  id: string
  heading: string
  location: string
  timeOfDay: string
  summary: string
  beats: string[]
  transitions: string[]
  characterIds: string[]
  dialogue: StoryDialogue[]
}

export interface StoryDoc {
  version: 1
  title: string
  format: 'ultrashort' | 'short' | 'feature' | 'series'
  logline?: string
  characters: StoryCharacter[]
  scenes: StoryScene[]
  /** Markdown 真相源 */
  markdown: string
  updatedAt: string
}
