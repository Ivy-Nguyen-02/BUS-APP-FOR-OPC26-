/** Length of the pieces that are laid over each other, and how far each may move to fit the one before it, in seconds. */
const PIECE = 0.03
const SEEK = 0.01

/**
 * The same speech, `rate` times as fast, without changing how high the voice is. An <audio> element does that by itself;
 * Web Audio does not. (WSOLA: pieces of the sound are overlapped where they match best.)
 */
export function stretch(input: Float32Array, sampleRate: number, rate: number): Float32Array {
  const size = Math.round(PIECE * sampleRate) * 2
  const hop = size / 2
  if (rate === 1 || input.length < size * 3) return input
  const seek = Math.round(SEEK * sampleRate)
  const output = new Float32Array(Math.ceil(input.length / rate) + size)
  const fade = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))

  // The first half piece has nothing before it to fade over.
  output.set(input.subarray(0, hop))
  let from = 0
  let written = 0
  for (let at = 0; at + size <= output.length; at += hop) {
    if (at > 0) {
      const ideal = Math.round(at * rate)
      const next = from + hop
      if (ideal + seek + size > input.length || next + hop > input.length) break
      let best = -Infinity
      for (let shift = -seek; shift <= seek; shift += 2) {
        const start = ideal + shift
        if (start < 0) continue
        let match = 0
        for (let i = 0; i < hop; i += 4) match += input[start + i] * input[next + i]
        if (match > best) {
          best = match
          from = start
        }
      }
    }
    for (let i = at === 0 ? hop : 0; i < size; i++) output[at + i] += input[from + i] * fade[i]
    written = at + hop
  }
  // The last half piece has faded out; go on with the sound itself.
  const rest = input.subarray(from + hop, Math.min(input.length, from + hop + (output.length - written)))
  output.set(rest, written)
  return output.subarray(0, written + rest.length)
}
