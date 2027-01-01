import { browserPlatform } from './browser'
import type { Platform } from './types'

// A desktop version would choose its own platform here.
export const platform: Platform = browserPlatform
