import { google, type tagmanager_v2 } from 'googleapis';
import { getAuthClient } from './auth.js';

export type TagManager = tagmanager_v2.Tagmanager;

/** Build an authenticated Tag Manager API v2 client. */
export async function getTagManager(): Promise<TagManager> {
  const auth = await getAuthClient();
  // The googleapis option type is broad; our AuthClient satisfies it at runtime.
  return google.tagmanager({ version: 'v2', auth: auth as never });
}
