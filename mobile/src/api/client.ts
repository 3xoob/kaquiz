import * as SecureStore from 'expo-secure-store';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:8080/api';

export type AuthResponse = { access_token: string };
export type LoginPayload = { email: string; password: string };
export type SignupPayload = { name: string; email: string; password: string };
export type GoogleAuthPayload = { id_token: string; name?: string };
export type SearchUserResponse = { id: number; name: string; avatar: string; email: string };
export type InviteParty = { id: number; name: string; avatar: string };
export type InviteItem = {
  id: number;
  sender?: InviteParty;
  recipient?: InviteParty;
  created_at: string;
};
export type InviteListResponse = { incoming: InviteItem[]; outgoing: InviteItem[] };
export type FriendItem = {
  id: number;
  name: string;
  avatar: string;
  email?: string;
  location: { latitude: number; longitude: number; timestamp: string; accuracy: number } | null;
};

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync('access_token');
}

export async function setToken(token: string): Promise<void> {
  await SecureStore.setItemAsync('access_token', token);
}

export async function clearToken(): Promise<void> {
  await SecureStore.deleteItemAsync('access_token');
}

function toFriendlyMessage(status: number, text: string): string {
  const raw = (text || '').trim();
  const lower = raw.toLowerCase();
  if (status === 401) return 'Your session expired. Please log in again.';
  if (status === 403) return 'You do not have permission to do this action.';
  if (status === 404) return 'We could not find what you are looking for.';
  if (status === 409) return 'This action was already completed.';
  if (status === 429) return 'Too many requests. Please wait a few seconds and try again.';
  if (status >= 500) return 'Server is busy right now. Please try again in a moment.';
  if (lower.includes('invalid body')) return 'Some information is missing or invalid.';
  if (lower.includes('invalid credentials')) return 'Email or password is incorrect.';
  if (lower.includes('email already exists')) return 'This email is already registered. Please log in.';
  if (lower.includes('not found')) return 'We could not find that account.';
  if (lower.includes('unauthorized')) return 'Please log in to continue.';
  return raw || 'Something went wrong. Please try again.';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  } as Record<string, string>;

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('Cannot reach server. Check your internet or local network connection.');
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(toFriendlyMessage(res.status, text));
  }

  return (await res.json()) as T;
}

export const api = {
  auth: (payload: LoginPayload & { name?: string }) => request<AuthResponse>('/auth', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: LoginPayload | GoogleAuthPayload) => request<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  signup: (payload: SignupPayload | GoogleAuthPayload) => request<AuthResponse>('/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (payload: { name?: string; avatar?: string }) => request('/users', { method: 'PUT', body: JSON.stringify(payload) }),
  searchUser: (email: string) => request<SearchUserResponse>(`/users/search?email=${encodeURIComponent(email)}`),
  sendInvite: (userId: number) => request(`/invites/${userId}`, { method: 'POST' }),
  listInvites: (userId: number) => request<InviteListResponse>(`/invites/${userId}`),
  acceptInvite: (userId: number) => request(`/invites/${userId}/accept`, { method: 'POST' }),
  declineInvite: (userId: number) => request(`/invites/${userId}/decline`, { method: 'POST' }),
  deleteFriend: (userId: number) => request(`/friends/${userId}`, { method: 'DELETE' }),
  listFriends: () => request<FriendItem[]>('/friends'),
  submitLocation: (payload: { latitude: number; longitude: number; accuracy?: number }) =>
    request('/locations', { method: 'POST', body: JSON.stringify(payload) }),
};
