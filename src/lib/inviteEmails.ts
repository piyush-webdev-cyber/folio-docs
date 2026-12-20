import { emailSchema } from './documents'

export function parseInviteEmails(input: string) {
  const emails = [...new Set(input.split(/[\s,;]+/u).map(value => value.trim().toLowerCase()).filter(Boolean))]
  return {
    emails,
    invalid: emails.filter(email => !emailSchema.safeParse(email).success),
  }
}
