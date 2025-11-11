const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  _isRetry?: boolean; // Internal flag to prevent infinite retry loops
}

// Callback to notify the app when tokens are invalid (for auto-logout)
let onAuthError: (() => void) | null = null;

export function setAuthErrorHandler(handler: () => void) {
  onAuthError = handler;
}

// Track if a refresh is already in progress to avoid multiple concurrent refreshes
let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  // If a refresh is already in progress, wait for it
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });

      if (response.ok) {
        console.log("✅ Access token refreshed successfully");
        return true;
      }

      // Silent fail - refresh token expired is expected behavior
      return false;
    } catch {
      // Silent fail - network errors are rare and will be caught elsewhere
      return false;
    } finally {
      // Clear the promise after completion
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const { body, _isRetry, ...restOptions } = options;

  const config: RequestInit = {
    ...restOptions,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };

  if (body) {
    config.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_URL}${endpoint}`, config);

  // Handle 401 Unauthorized - try to refresh token
  // Exclude /auth/refresh, /auth/logout, and /auth/me from auto-refresh
  // /auth/me is excluded because 401 is expected when not authenticated
  const shouldAttemptRefresh =
    response.status === 401 &&
    !_isRetry &&
    endpoint !== "/auth/refresh" &&
    endpoint !== "/auth/logout" &&
    endpoint !== "/auth/me";

  if (shouldAttemptRefresh) {
    console.log("🔄 Access token expired, attempting refresh...");

    const refreshed = await refreshAccessToken();

    if (refreshed) {
      // Retry the original request with the new access token
      console.log("🔄 Retrying original request with new token...");
      return request<T>(endpoint, { ...options, _isRetry: true });
    }

    // Refresh failed - notify the app to logout (will clean cookies)
    console.log("🚪 Refresh failed, triggering logout...");
    if (onAuthError) {
      onAuthError();
    }
    throw new Error("Session expired. Please log in again.");
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || 'Request failed');
  }

  return response.json();
}

// Auth API
export const authAPI = {
  signup: (email: string, password: string) =>
    request('/auth/signup', {
      method: 'POST',
      body: { email, password },
    }),

  login: (email: string, password: string) =>
    request('/auth/login', {
      method: 'POST',
      body: { email, password },
    }),

  logout: () =>
    request('/auth/logout', {
      method: 'POST',
    }),

  me: () => request('/auth/me'),

  refresh: () =>
    request('/auth/refresh', {
      method: 'POST',
    }),
};

// Watchlist API
export interface WatchlistItem {
  tmdbId: string;
  title: string;
  posterUrl: string;
  type: 'movie' | 'tv';
  platformList: string[];
}

export interface Watchlist {
  _id: string;
  ownerId: string;
  name: string;
  description?: string;
  isPublic: boolean;
  collaborators: string[];
  items: WatchlistItem[];
  createdAt: string;
  updatedAt: string;
}

export const watchlistAPI = {
  getMine: (): Promise<{ watchlists: Watchlist[] }> =>
    request('/watchlists/mine'),

  create: (data: {
    name: string;
    description?: string;
    isPublic?: boolean;
    items?: WatchlistItem[];
    fromLocalStorage?: boolean;
  }): Promise<{ watchlist: Watchlist }> =>
    request('/watchlists', {
      method: 'POST',
      body: data,
    }),

  update: (
    id: string,
    data: {
      name?: string;
      description?: string;
      isPublic?: boolean;
      items?: WatchlistItem[];
    }
  ): Promise<{ watchlist: Watchlist }> =>
    request(`/watchlists/${id}`, {
      method: 'PUT',
      body: data,
    }),

  delete: (id: string): Promise<{ message: string }> =>
    request(`/watchlists/${id}`, {
      method: 'DELETE',
    }),

  createShareLink: (id: string): Promise<{ shareUrl: string; expiresAt: string }> =>
    request(`/watchlists/${id}/share`, {
      method: 'POST',
    }),

  addCollaborator: (id: string, email: string): Promise<{ message: string }> =>
    request(`/watchlists/${id}/collaborators`, {
      method: 'POST',
      body: { email },
    }),

  getPublic: (id: string): Promise<{ watchlist: Watchlist }> =>
    request(`/watchlists/public/${id}`),
};

// TMDB API
const TMDB_API_KEY = import.meta.env.VITE_TMDB_API_KEY;
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

export const tmdbAPI = {
  getTrending: async (timeWindow: 'day' | 'week' = 'day') => {
    const response = await fetch(
      `${TMDB_BASE_URL}/trending/all/${timeWindow}`,
      {
        headers: {
          Authorization: `Bearer ${TMDB_API_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      throw new Error('Failed to fetch trending');
    }

    return response.json();
  },
};
