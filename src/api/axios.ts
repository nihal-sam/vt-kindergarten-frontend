import axios from 'axios';
import { toast } from 'sonner';
import { ApiValidationError } from '../utils/parseApiError';
import type { LaravelValidationErrorResponse } from '../types/school';

const TOKEN_STORAGE_KEY = 'vt_kg_auth_token';
const USER_STORAGE_KEY = 'vt_kg_auth_user';

export const BUILTIN_API_BASE_URL = '/api/v1';

export function validateApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Please enter an API URL (for example, /api/v1 or http://localhost:8000/api/v1).');
  }
  if (trimmed === BUILTIN_API_BASE_URL || (trimmed.startsWith('/api') && !trimmed.startsWith('//'))) {
    return trimmed.replace(/\/+$/, '');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter /api/v1 or a valid URL starting with http:// or https://.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http://, https://, or /api/v1 endpoints are permitted.');
  }
  return trimmed.replace(/\/+$/, '');
}

const ENV_API_BASE_URL = (() => {
  const raw = import.meta.env.VITE_API_BASE_URL || '';
  if (!raw.trim()) return '';
  try {
    return validateApiBaseUrl(raw);
  } catch {
    return '';
  }
})();

const DEFAULT_API_BASE_URL = ENV_API_BASE_URL || BUILTIN_API_BASE_URL;
let runtimeApiBaseUrl = DEFAULT_API_BASE_URL;

export const API_BASE_URL = DEFAULT_API_BASE_URL;

export function getActiveApiBaseUrl(): string {
  return runtimeApiBaseUrl;
}

export function isBuiltInApiActive(): boolean {
  return runtimeApiBaseUrl === BUILTIN_API_BASE_URL;
}

export function setRuntimeApiBaseUrl(url: string): string {
  const validated = validateApiBaseUrl(url);
  runtimeApiBaseUrl = validated;
  apiClient.defaults.baseURL = validated;
  return validated;
}

export function resetRuntimeApiBaseUrl(): string {
  runtimeApiBaseUrl = DEFAULT_API_BASE_URL;
  apiClient.defaults.baseURL = DEFAULT_API_BASE_URL;
  return DEFAULT_API_BASE_URL;
}

export function resolveAttachmentUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Permit local server uploads path
  if (trimmed.startsWith('/uploads/') && !trimmed.startsWith('//')) {
    const activeBase = getActiveApiBaseUrl();
    if (activeBase.startsWith('http://') || activeBase.startsWith('https://')) {
      try {
        return `${new URL(activeBase).origin}${trimmed}`;
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

// Persist Bearer token and user payload across browser refreshes until explicit sign-out
let inMemoryToken: string | null = null;
let inMemoryUserJson: string | null = null;

function readStorage(key: string): string | null {
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal) return fromLocal;
  } catch {
    // ignore storage access errors in restricted frames
  }
  try {
    const fromSession = window.sessionStorage.getItem(key);
    if (fromSession) return fromSession;
  } catch {
    // ignore storage access errors in restricted frames
  }
  return null;
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage access errors in restricted frames
  }
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage access errors in restricted frames
  }
}

function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage access errors
  }
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage access errors
  }
}

inMemoryToken = readStorage(TOKEN_STORAGE_KEY);
inMemoryUserJson = readStorage(USER_STORAGE_KEY);

export function getStoredToken(): string | null {
  if (!inMemoryToken) {
    inMemoryToken = readStorage(TOKEN_STORAGE_KEY);
  }
  return inMemoryToken;
}

export function setStoredSession(token: string, userJson: string, _remember = true): void {
  inMemoryToken = token;
  inMemoryUserJson = userJson;
  writeStorage(TOKEN_STORAGE_KEY, token);
  writeStorage(USER_STORAGE_KEY, userJson);
}

export function getStoredUserJson(): string | null {
  if (!inMemoryUserJson) {
    inMemoryUserJson = readStorage(USER_STORAGE_KEY);
  }
  return inMemoryUserJson;
}

export function updateStoredUserJson(userJson: string): void {
  if (getStoredToken()) {
    inMemoryUserJson = userJson;
    writeStorage(USER_STORAGE_KEY, userJson);
  }
}

export function clearStoredSession(): void {
  inMemoryToken = null;
  inMemoryUserJson = null;
  removeStorage(TOKEN_STORAGE_KEY);
  removeStorage(USER_STORAGE_KEY);
}

let unauthorizedHandler: (() => void) | null = null;
let forbiddenHandler: (() => void) | null = null;

export function registerAuthHandlers(handlers: {
  onUnauthorized: () => void;
  onForbidden: () => void;
}): void {
  unauthorizedHandler = handlers.onUnauthorized;
  forbiddenHandler = handlers.onForbidden;
}

export const apiClient = axios.create({
  baseURL: DEFAULT_API_BASE_URL,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const activeBase = getActiveApiBaseUrl() || BUILTIN_API_BASE_URL;
  config.baseURL = activeBase;

  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers.Accept = 'application/json';

  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status as number | undefined;
    const requestUrl = String(error?.config?.url || '');

    if (status === 401) {
      clearStoredSession();
      if (!requestUrl.includes('/auth/login')) {
        unauthorizedHandler?.();
      }
    } else if (status === 403) {
      toast.error("You don't have permission to access this resource.");
      forbiddenHandler?.();
    } else if (status === 422) {
      const data = error.response?.data as LaravelValidationErrorResponse | undefined;
      return Promise.reject(
        new ApiValidationError(
          data?.message || 'Please check the highlighted form fields.',
          data?.errors || {},
          422
        )
      );
    }

    return Promise.reject(error);
  }
);
