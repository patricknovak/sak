// The open links of the pool this tab is in, and cancelling every one of them (the Host page, §9.133 and §9.134).
import { rpc, supabase } from './supabase';

export interface OpenLink { code: string; uses: number; max_uses: number; expires_at: string }

export async function openLinks(): Promise<OpenLink[]> {
  const { data, error } = await supabase.from('league_invites').select('code,uses,max_uses,expires_at')
    .is('team_id', null).is('invitee', null).eq('role', 'gm').eq('revoked', false).order('expires_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as OpenLink[];
}
// read again first, so a link made since the page opened is cancelled with the rest
export async function cancelOpenLinks() {
  for (const l of await openLinks()) await rpc('revoke_invite', { p_code: l.code });
}
