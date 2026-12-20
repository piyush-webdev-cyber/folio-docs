import { describe, expect, it } from 'vitest'
import { parseInviteEmails } from '../src/lib/inviteEmails'

describe('invitation addresses', () => {
  it('accepts three recipients and deduplicates addresses', () => {
    expect(parseInviteEmails('alex@example.com, sam@example.com\nlee@example.com; ALEX@example.com')).toEqual({
      emails: ['alex@example.com', 'sam@example.com', 'lee@example.com'],
      invalid: [],
    })
  })

  it('identifies invalid addresses before sharing', () => {
    expect(parseInviteEmails('alex@example.com, invalid').invalid).toEqual(['invalid'])
  })
})
