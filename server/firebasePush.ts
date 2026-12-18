import fs from 'fs';
import path from 'path';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { saveDb, type ServerDatabase } from './store.ts';

const PUSH_APP_NAME = 'vtkg-fcm-push';

export interface PushDeliveryResult {
  status: 'sent' | 'partial' | 'no_credentials' | 'no_tokens' | 'failed';
  targetedUsers: number;
  targetedTokens: number;
  sentCount: number;
  failureCount: number;
  reason?: string;
}

export interface FirebasePushDiagnostics {
  configured: boolean;
  initialized: boolean;
  initError: string | null;
  credentialMode: 'service_account' | 'adc' | 'none';
  appletProjectId: string | null;
  serviceAccountProjectId: string | null;
  projectMismatch: boolean;
  registeredParentDevices: number;
  registeredParentUsers: number;
}

let serviceAccountProjectIdCache: string | null = null;
let credentialModeCache: 'service_account' | 'adc' | 'none' = 'none';

function readAppletProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
    return parsed.projectId && parsed.projectId !== 'remixed-project-id' ? parsed.projectId : null;
  } catch {
    return null;
  }
}

function parseServiceAccountRaw(rawText: string): ServiceAccount {
  let candidate = rawText.trim();
  if (
    (candidate.startsWith('"') && candidate.endsWith('"')) ||
    (candidate.startsWith("'") && candidate.endsWith("'"))
  ) {
    candidate = candidate.slice(1, -1).trim();
  }
  if (!candidate.startsWith('{')) {
    candidate = Buffer.from(candidate, 'base64').toString('utf-8').trim();
  }
  const parsed = JSON.parse(candidate) as ServiceAccount & {
    private_key?: string;
    project_id?: string;
  };
  if (typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  if (typeof parsed.privateKey === 'string') {
    parsed.privateKey = parsed.privateKey.replace(/\\n/g, '\n');
  }
  return parsed;
}

function loadServiceAccountFromEnvOrFile(): ServiceAccount | null {
  const rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawEnv) {
    return parseServiceAccountRaw(rawEnv);
  }
  const keyPath = path.resolve(process.cwd(), 'firebase-service-account.json');
  if (fs.existsSync(keyPath)) {
    return parseServiceAccountRaw(fs.readFileSync(keyPath, 'utf-8'));
  }
  return null;
}

function getPushApp(): App | null {
  return getApps().find((a) => a.name === PUSH_APP_NAME) || null;
}

function ensureFirebaseAdmin(): { ok: boolean; app?: App; reason?: string } {
  const existing = getPushApp();
  if (existing) {
    return { ok: true, app: existing };
  }

  try {
    const serviceAccount = loadServiceAccountFromEnvOrFile();
    if (serviceAccount) {
      const saProjectId =
        serviceAccount.projectId ||
        (serviceAccount as unknown as { project_id?: string }).project_id ||
        null;
      serviceAccountProjectIdCache = saProjectId;
      credentialModeCache = 'service_account';

      const app = initializeApp(
        {
          credential: cert(serviceAccount),
          ...(saProjectId ? { projectId: saProjectId } : {}),
        },
        PUSH_APP_NAME
      );

      console.log(`[FirebasePush] Initialized via service account for project: ${saProjectId || 'default'}`);
      return { ok: true, app };
    }

    const pushProjectId = process.env.FIREBASE_PUSH_PROJECT_ID?.trim();
    if (pushProjectId) {
      serviceAccountProjectIdCache = pushProjectId;
      credentialModeCache = 'adc';
      const app = initializeApp(
        {
          credential: applicationDefault(),
          projectId: pushProjectId,
        },
        PUSH_APP_NAME
      );
      console.log(`[FirebasePush] Initialized via IAM ADC for project: ${pushProjectId}`);
      return { ok: true, app };
    }

    return {
      ok: false,
      reason:
        'Firebase push credentials are not configured on this server (set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PUSH_PROJECT_ID in Secrets).',
    };
  } catch (err) {
    const message = (err as Error).message || 'Failed to initialize Firebase Admin.';
    console.warn('[FirebasePush] Initialization error:', message);
    return { ok: false, reason: message };
  }
}

export function getFirebasePushDiagnostics(db: ServerDatabase): FirebasePushDiagnostics {
  const init = ensureFirebaseAdmin();
  const saProjectId = serviceAccountProjectIdCache;
  const credentialMode = credentialModeCache;
  const configured = init.ok;

  const appletProjectId = readAppletProjectId();
  const parentIds = new Set(
    db.users.filter((u) => u.role === 'parent' && u.is_active).map((u) => u.id)
  );
  const parentTokens = (db.device_tokens || []).filter(
    (dt) => parentIds.has(dt.user_id) && Boolean(dt.fcm_token)
  );
  const registeredParentUsers = new Set(parentTokens.map((dt) => dt.user_id)).size;

  return {
    configured,
    initialized: init.ok,
    initError: init.ok ? null : init.reason || null,
    credentialMode,
    appletProjectId,
    serviceAccountProjectId: saProjectId,
    projectMismatch: Boolean(appletProjectId && saProjectId && appletProjectId !== saProjectId),
    registeredParentDevices: parentTokens.length,
    registeredParentUsers,
  };
}

export async function sendPushToUsers(
  db: ServerDatabase,
  userIds: number[],
  title: string,
  body: string,
  data: Record<string, string> = {}
): Promise<PushDeliveryResult> {
  const uniqueUserIds = Array.from(new Set(userIds));
  const targetSet = new Set(uniqueUserIds);
  const tokens = Array.from(
    new Set(
      (db.device_tokens || [])
        .filter((dt) => targetSet.has(dt.user_id) && dt.fcm_token)
        .map((dt) => dt.fcm_token)
    )
  );

  if (tokens.length === 0) {
    return {
      status: 'no_tokens',
      targetedUsers: uniqueUserIds.length,
      targetedTokens: 0,
      sentCount: 0,
      failureCount: 0,
      reason: 'No parent mobile devices have registered an FCM push token yet.',
    };
  }

  const init = ensureFirebaseAdmin();
  if (!init.ok || !init.app) {
    return {
      status: 'no_credentials',
      targetedUsers: uniqueUserIds.length,
      targetedTokens: tokens.length,
      sentCount: 0,
      failureCount: tokens.length,
      reason: init.reason,
    };
  }

  const safeTitle = title.trim() || 'VT Kindergarten School';
  const safeBody = body.trim() || 'New school update available.';
  const stringData: Record<string, string> = {
    click_action: 'FLUTTER_NOTIFICATION_CLICK',
    title: safeTitle,
    body: safeBody,
    ...data,
  };

  try {
    const result = await getMessaging(init.app).sendEachForMulticast({
      tokens,
      notification: { title: safeTitle, body: safeBody },
      android: {
        priority: 'high',
        notification: {
          channelId: 'vtkg_parent_messages',
          sound: 'default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
            contentAvailable: true,
          },
        },
      },
      data: stringData,
    });

    const errorMessages: string[] = [];
    if (result.failureCount > 0) {
      const invalidTokens = new Set<string>();
      result.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const code = resp.error?.code || '';
          if (resp.error?.message) {
            errorMessages.push(`${code || 'error'}: ${resp.error.message}`);
          }
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            invalidTokens.add(tokens[idx]);
          }
        }
      });
      if (invalidTokens.size > 0 && Array.isArray(db.device_tokens)) {
        db.device_tokens = db.device_tokens.filter((dt) => !invalidTokens.has(dt.fcm_token));
        saveDb(db);
      }
      console.warn('[FirebasePush] Partial/failed delivery:', errorMessages.join(' | '));
    }

    const status =
      result.successCount > 0 && result.failureCount === 0
        ? 'sent'
        : result.successCount > 0
          ? 'partial'
          : 'failed';

    return {
      status,
      targetedUsers: uniqueUserIds.length,
      targetedTokens: tokens.length,
      sentCount: result.successCount,
      failureCount: result.failureCount,
      reason: errorMessages[0],
    };
  } catch (err) {
    const message = (err as Error).message || 'FCM multicast failed.';
    console.warn('[FirebasePush] Send failed:', message);
    return {
      status: 'failed',
      targetedUsers: uniqueUserIds.length,
      targetedTokens: tokens.length,
      sentCount: 0,
      failureCount: tokens.length,
      reason: message,
    };
  }
}
