// How a message is cut into sound clips, shared by the web, the Android app and the server.

/** Change it when the voice or the way text is read changes: clips are cached for a year. */
const VOICE_VERSION = 4

/** The longest text the server reads in one clip. */
export const MAX_CLIP_CHARS = 200
/** Longer sentences are cut at a comma, so that the first words are heard sooner. */
const COMFORTABLE_CHARS = 110

/** Cuts a message into sentences, each read as one clip. */
export function toClips(text: string): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/.+?(?:[.!?…](?=\s|$)|$)/g) ?? []
  const clips: string[] = []
  for (const sentence of sentences) {
    let rest = sentence.trim()
    while (rest.length > COMFORTABLE_CHARS) {
      const comma = Math.max(rest.lastIndexOf(', ', COMFORTABLE_CHARS), rest.lastIndexOf(': ', COMFORTABLE_CHARS))
      if (comma > 20) {
        clips.push(rest.slice(0, comma + 1))
        rest = rest.slice(comma + 2)
        continue
      }
      if (rest.length <= MAX_CLIP_CHARS) break
      const space = rest.lastIndexOf(' ', MAX_CLIP_CHARS)
      const cut = space > 0 ? space : MAX_CLIP_CHARS
      clips.push(rest.slice(0, cut))
      rest = rest.slice(cut).trim()
    }
    // "TP." and the like are not a sentence of their own.
    if (clips.length > 0 && /(^|\s)(TP|Tp|P|Q|Đ|H|X)\.$/.test(clips[clips.length - 1])) clips[clips.length - 1] += ` ${rest}`
    else if (/[\p{L}\d]/u.test(rest)) clips.push(rest)
  }
  return clips
}

/** Where the server gives a clip as MP3. */
export const clipPath = (clip: string) => `/api/tts?v=${VOICE_VERSION}&text=${encodeURIComponent(clip)}`

/** Asks the server to get the voice ready: that takes seconds after a quiet while. */
export const WARM_PATH = '/api/tts?warm=1'
/** How often it is asked again while it may be needed, before the server goes back to sleep. */
export const WARM_MS = 4 * 60_000
