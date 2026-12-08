import { expect, test } from 'claude-code/testing'

const FILE = [
  JSON.stringify({ type: 'user', uuid: 'u-1', timestamp: '2026-12-03T08:05:17.815Z', sentAtMs: Date.parse('2026-12-03T08:05:17.000Z'), message: { role: 'user', content: 'mod改善' } }),
  JSON.stringify({ type: 'mode', mode: 'auto' }),
  JSON.stringify({ type: 'assistant', uuid: 'a-1', timestamp: '2026-12-07T15:30:00.000Z', message: { id: 'msg_1', role: 'assistant', content: [] } }),
  '',
].join('\n')

const USER = { plugin: 'message-timestamps', component: 'UserMessage', props: { text: 'mod改善', origin: { kind: 'composer' }, isExpanded: true } } as const
const REPLY = { plugin: 'message-timestamps', component: 'AssistantMessage' } as const

test('a message is dated from the transcript file, in the zone asked for', async ($, on) => {
  on('session.info', () => ({ value: { transcriptPath: '/t.jsonl' } }))
  on('fs.stat', () => ({ value: { kind: 'file', size: new TextEncoder().encode(FILE).length, mtimeMs: 0, isLink: false } }))
  on('fs.read', () => ({ value: FILE }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine row</Text>
  })

  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    const user = await $.ui.mount({ ...USER, surface, requestId: 'u-1' })

    // 08:05 UTC is 17:05 in Tokyo, the default zone.
    expect((await user.find({ type: 'Text', text: /2026/ }))?.text).toBe('2026/12/03(木) 17:05')
    expect((await user.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine row')
    await user.unmount()

    // 15:30 UTC on the 7th is 00:30 on the 8th in Tokyo. A reply is found by its row id, its message id, or that id with the block's place.
    for (const requestId of ['a-1', 'msg_1', 'msg_1-t0']) {
      const reply = await $.ui.mount({ ...REPLY, surface, requestId, props: { text: 'hi', isFirstOfReply: true } })

      expect((await reply.find({ type: 'Text', text: /2026/ }))?.text).toBe('2026/12/08(火) 00:30')
      await reply.unmount()
    }

    const later = await $.ui.mount({ ...REPLY, surface, requestId: 'a-1', props: { text: 'more', isFirstOfReply: false } })

    expect(await later.find({ type: 'Text', text: /2026/ })).toBe(undefined)
    await later.unmount()

    const unknown = await $.ui.mount({ ...USER, surface, requestId: 'nobody' })

    expect(await unknown.find({ type: 'Text', text: /2026/ })).toBe(undefined)
    expect((await unknown.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine row')
    await unknown.unmount()
  }
})
