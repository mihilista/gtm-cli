import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import { google } from 'googleapis';
import { OAuth2Client, type AuthClient } from 'google-auth-library';
import {
  CONFIG_DIR,
  TOKEN_PATH_WRITE,
  credPathForRead,
  tokenPathForRead,
} from './config.js';
import { fail } from './errors.js';

// edit.containers covers container create + workspace entities + version create.
// readonly is added so accounts.list works regardless of method scope quirks.
const SCOPES = [
  'https://www.googleapis.com/auth/tagmanager.edit.containers',
  'https://www.googleapis.com/auth/tagmanager.readonly',
];

interface OAuthClientFile {
  installed?: { client_id: string; client_secret: string };
  web?: { client_id: string; client_secret: string };
}

async function loadSavedCredentials(): Promise<AuthClient | null> {
  try {
    const content = await fs.readFile(tokenPathForRead(), 'utf8');
    return google.auth.fromJSON(JSON.parse(content)) as AuthClient;
  } catch {
    return null;
  }
}

async function readOAuthClientFile(): Promise<{
  client_id: string;
  client_secret: string;
}> {
  const keys = JSON.parse(
    await fs.readFile(credPathForRead(), 'utf8'),
  ) as OAuthClientFile;
  const key = keys.installed ?? keys.web;
  if (!key) {
    fail(
      `OAuth client file at ${credPathForRead()} has neither an "installed" nor a "web" block.`,
    );
  }
  return key;
}

async function saveCredentials(client: OAuth2Client): Promise<void> {
  const key = await readOAuthClientFile();
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  await fs.writeFile(
    TOKEN_PATH_WRITE,
    JSON.stringify({
      type: 'authorized_user',
      client_id: key.client_id,
      client_secret: key.client_secret,
      refresh_token: client.credentials.refresh_token,
    }),
  );
}

/**
 * Loopback OAuth flow that PRINTS the consent URL instead of auto-opening a
 * browser, so the user can authorize in whichever browser they like. Starts a
 * local server on a random port; Desktop-type clients accept
 * http://localhost:<port>. The authorizing browser must be on this machine.
 */
function authenticateNoBrowser(scopes: string[]): Promise<OAuth2Client> {
  return new Promise((resolve, reject) => {
    void readOAuthClientFile().then((key) => {
      const server = http.createServer();
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (!address || typeof address === 'string') {
          reject(new Error('Could not determine loopback server port.'));
          return;
        }
        const redirectUri = `http://localhost:${address.port}`;
        const oauth2 = new OAuth2Client({
          clientId: key.client_id,
          clientSecret: key.client_secret,
          redirectUri,
        });
        const authUrl = oauth2.generateAuthUrl({
          access_type: 'offline',
          prompt: 'consent',
          scope: scopes,
        });
        console.error(
          '\nAuthorize access by opening this URL in any browser:\n\n' +
            authUrl +
            '\n\nWaiting for the redirect back to ' +
            redirectUri +
            ' ...\n',
        );

        server.on('request', (req, res) => {
          const url = new URL(req.url ?? '/', redirectUri);
          const code = url.searchParams.get('code');
          const err = url.searchParams.get('error');
          if (!code && !err) {
            res.statusCode = 204;
            res.end();
            return;
          }
          res.end(
            err
              ? `Authorization failed: ${err}. You can close this tab.`
              : 'Authorization complete. You can close this tab and return to the terminal.',
          );
          server.close();
          if (err) {
            reject(new Error(`OAuth consent denied: ${err}`));
            return;
          }
          oauth2
            .getToken(code as string)
            .then(({ tokens }) => {
              oauth2.setCredentials(tokens);
              resolve(oauth2);
            })
            .catch(reject);
        });
      });
    }, reject);
  });
}

function ensureOAuthClientFile(): void {
  try {
    fsSync.accessSync(credPathForRead());
  } catch {
    fail(
      `No OAuth client found at ${credPathForRead()}.\n` +
        `Create one in Google Cloud (enable "Tag Manager API", make an OAuth ` +
        `client of type "Desktop app"), download it, and save it to that path.`,
    );
  }
}

/** Resolve an auth client: cached token if present, otherwise run consent. */
export async function getAuthClient(): Promise<AuthClient> {
  const saved = await loadSavedCredentials();
  if (saved) return saved;

  ensureOAuthClientFile();
  const client = await authenticateNoBrowser(SCOPES);
  if (client.credentials?.refresh_token) await saveCredentials(client);
  return client;
}

/**
 * Force a fresh consent flow even if a token is already cached (e.g. to switch
 * Google accounts or re-grant scopes), then persist the new refresh token.
 */
export async function forceConsent(): Promise<void> {
  ensureOAuthClientFile();
  const client = await authenticateNoBrowser(SCOPES);
  if (!client.credentials?.refresh_token) {
    fail(
      'Consent completed but Google returned no refresh token. ' +
        'Revoke prior access at https://myaccount.google.com/permissions and retry.',
    );
  }
  await saveCredentials(client);
}
