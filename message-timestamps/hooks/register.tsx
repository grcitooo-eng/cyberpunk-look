import type { EngineInterface, Register } from 'claude-code'

// When each message was sent, in milliseconds since the epoch, by the ids a message row may be drawn under: the
// transcript row's own id, and for a reply the model's message id.
const sentAt = new Map<string, number>()

// How far into the transcript file the table has read, in bytes, and a last line still being written.
let readTo = 0
let partial = ''
let reading: Promise<void> | undefined

const CHUNK = 4 * 1024 * 1024

type Row = { type?: unknown; uuid?: unknown; timestamp?: unknown; sentAtMs?: unknown; message?: { id?: unknown } | null }

const note = (line: string): void => {
  // Only a message's own row tells when it was said. The file's other rows are skipped unparsed.
  if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"')) {
    return
  }

  let row: Row

  try {
    row = JSON.parse(line) as Row
  } catch {
    return
  }

  if (row.type !== 'user' && row.type !== 'assistant') {
    return
  }

  const at = typeof row.sentAtMs === 'number' ? row.sentAtMs : typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : Number.NaN

  if (!Number.isFinite(at)) {
    return
  }

  if (typeof row.uuid === 'string') {
    sentAt.set(row.uuid, at)
  }

  const id = row.message?.id

  // A reply is stored as several rows under one message id: keep the first, when the reply began.
  if (typeof id === 'string' && !sentAt.has(id)) {
    sentAt.set(id, at)
  }
}

// Reads what the transcript file has gained since the last read. The file is the one record that says when the
// messages of an earlier day were sent, so a resumed conversation is dated too.
const catchUp = ($: EngineInterface): Promise<void> => {
  reading ??= (async () => {
    try {
      const { transcriptPath } = await $.session.info()
      const { size } = await $.fs.stat(transcriptPath)

      if (size < readTo) {
        readTo = 0
        partial = ''
      }

      while (readTo < size) {
        const length = Math.min(CHUNK, size - readTo)
        const text = partial + (await $.fs.read(transcriptPath, { offset: readTo, length }))
        const lines = text.split('\n')

        partial = lines.pop() ?? ''
        readTo += length

        for (const line of lines) {
          note(line)
        }
      }
    } catch {
      // No file yet, or one that cannot be read: the messages go undated.
    } finally {
      reading = undefined
    }
  })()

  return reading
}

// Rows drawn before any record dated them, with how often each was looked for again. The app draws a message the
// moment it is sent, a beat before the session stores it, so the newest row is asked about once more a little later.
const undated = new Map<string, number>()
const TRIES = 4
let isWaiting = false

const lookAgain = ($: EngineInterface): void => {
  if (isWaiting) {
    return
  }
  isWaiting = true
  $.clock.after(1200, async () => {
    isWaiting = false
    await catchUp($)

    let isFound = false

    for (const [id, tries] of undated) {
      if (sentAt.has(id)) {
        undated.delete(id)
        isFound = true
      } else {
        undated.set(id, tries + 1)
      }
    }

    if (isFound) {
      $.ui.invalidate('ui.render')
    }

    if ([...undated.values()].some(tries => tries < TRIES)) {
      lookAgain($)
    }
  })
}

// When the message drawn under an id was sent, or undefined where no record says.
const when = async ($: EngineInterface, drawnAs: string): Promise<number | undefined> => {
  // A block of a reply is drawn under its message's id and the block's place in it, as `msg_...-t0`.
  const id = drawnAs.replace(/-[a-z]\d+$/, '')

  if (!sentAt.has(id) && (undated.get(id) ?? 0) < TRIES) {
    await catchUp($)

    if (!sentAt.has(id)) {
      undated.set(id, undated.get(id) ?? 0)
      lookAgain($)
    }
  }

  return sentAt.get(id)
}

const formatter = (timeZone: string): Intl.DateTimeFormat => {
  const base = { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const

  try {
    return new Intl.DateTimeFormat('ja-JP', timeZone === '' ? base : { ...base, timeZone })
  } catch {
    // A zone name the runtime does not know: the machine's own.
    return new Intl.DateTimeFormat('ja-JP', base)
  }
}

export const register: Register = (on, options) => {
  const zone = typeof options.timeZone === 'string' ? options.timeZone.trim() : ''
  const format = formatter(zone)

  const stamp = (at: number): string => {
    const part = Object.fromEntries(format.formatToParts(new Date(at)).map(({ type, value }) => [type, value]))

    return `${part.year}/${part.month}/${part.day}(${part.weekday}) ${part.hour}:${part.minute}`
  }

  on('session.start', async ($, e, next) => {
    const result = await next(e)

    await catchUp($)

    return result
  })

  // A new row is dated as it is stored, so its time shows before the file has it.
  on('session.append', async ($, e, next) => {
    if ((e.message.type === 'user' || e.message.type === 'assistant') && e.agentId === undefined && !sentAt.has(e.uuid)) {
      try {
        sentAt.set(e.uuid, await $.clock.now())
      } catch {
        // Never hold a row back for its date.
      }
    }

    return next(e)
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const at = await when($, e.requestId)

    if (at === undefined) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    // The apps set the person's bubble against the right edge, so its time sits there too, over the bubble.
    const isRight = e.surface === 'desktop' || e.surface === 'mobile'

    return (
      <Box flexDirection="column">
        <Box justifyContent={isRight ? 'flex-end' : 'flex-start'}>
          <Text dimColor size="caption">
            {stamp(at)}
          </Text>
        </Box>
        {await next(e)}
      </Box>
    )
  })

  // A reply is drawn block by block: the time goes on the block that opens it.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (!e.props.isFirstOfReply) {
      return next(e)
    }

    const at = await when($, e.requestId)

    if (at === undefined) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Text dimColor size="caption">
          {stamp(at)}
        </Text>
        {await next(e)}
      </Box>
    )
  })
}
