import type { SupabaseClient } from '@supabase/supabase-js';
import type { Family } from '../types';
import { normFamily } from './supabase';

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** Email one-time code (also contains a magic link). Works the same on web and in native apps. */
export async function sendLoginCode(sb: SupabaseClient, email: string, redirectTo?: string): Promise<void> {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: redirectTo } });
  if (error) throw new Error(error.message);
}

export async function verifyLoginCode(sb: SupabaseClient, email: string, token: string): Promise<void> {
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw new Error(error.message);
}

export async function listMyFamilies(sb: SupabaseClient): Promise<Family[]> {
  const data = must(await sb.from('families').select('*').order('created_at'));
  return (data ?? []).map(normFamily);
}

export async function createFamily(sb: SupabaseClient, name: string, displayName: string): Promise<Family> {
  return normFamily(must(await sb.rpc('create_family', { p_name: name, p_display_name: displayName })));
}

export async function joinFamily(sb: SupabaseClient, code: string, displayName: string): Promise<Family> {
  return normFamily(must(await sb.rpc('join_family', { p_code: code.trim().toUpperCase(), p_display_name: displayName })));
}

export async function leaveFamily(sb: SupabaseClient, familyId: string, userId: string): Promise<void> {
  must(await sb.from('family_members').delete().eq('family_id', familyId).eq('user_id', userId));
}

/** Only for whoever has the role "owner". The invitation code changes with it: the removed member knows the old one. */
export async function removeMember(sb: SupabaseClient, familyId: string, userId: string): Promise<void> {
  must(await sb.rpc('remove_member', { p_family: familyId, p_user: userId }));
}

export async function setDisplayName(sb: SupabaseClient, familyId: string, userId: string, name: string): Promise<void> {
  must(await sb.from('family_members').update({ display_name: name }).eq('family_id', familyId).eq('user_id', userId));
}

export async function rotateInviteCode(sb: SupabaseClient, familyId: string): Promise<string> {
  return must(await sb.rpc('rotate_invite_code', { p_family: familyId })) as string;
}
