import { LogOut, Moon, Sun, ChevronDown } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { Avatar, Dropdown, useToast } from './ui'
import { userName } from '../lib/auth'
import { errorMessage, getSupabase } from '../lib/supabase'

export function AccountMenu({ session, dark, toggleDark }: { session: Session; dark: boolean; toggleDark: () => void }) {
  const notify = useToast()
  async function logout() {
    const { error } = await getSupabase().auth.signOut()
    if (error) notify(errorMessage(error), true)
  }
  return <Dropdown.Root><Dropdown.Trigger className="account-trigger"><Avatar name={userName(session)} /><ChevronDown size={15} /></Dropdown.Trigger>
    <Dropdown.Portal><Dropdown.Content className="dropdown" align="end" sideOffset={8}>
      <div className="dropdown-account"><strong>{userName(session)}</strong><span>{session.user.email}</span></div>
      <Dropdown.Separator className="separator" />
      <Dropdown.Item className="dropdown-item" onSelect={toggleDark}>{dark ? <Sun size={16} /> : <Moon size={16} />}{dark ? 'Light mode' : 'Dark mode'}</Dropdown.Item>
      <Dropdown.Item className="dropdown-item" onSelect={() => void logout()}><LogOut size={16} /> Sign out</Dropdown.Item>
    </Dropdown.Content></Dropdown.Portal></Dropdown.Root>
}
